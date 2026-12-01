// CxO Network resumes: only real PDF or Word files, kept privately, attached to the member even when uploaded first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { NetworkError, RESUME_BUCKET, RESUME_MAX_BYTES, checkResume, loadNetwork, recordResume, resumePath, saveMember } from '../core/network.js';
import { applicationEmail } from '../core/notify.js';
import { ObjectStore } from '../server/storage.js';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

test('a real PDF or Word file passes; anything else is refused with a plain reason', () => {
  assert.deepEqual(checkResume(PDF, 'application/pdf', 'Asha Rao CV.pdf'), { type: 'application/pdf', ext: 'pdf', name: 'Asha Rao CV.pdf' });
  assert.equal(checkResume(DOCX, '', 'cv.docx').type, DOCX_TYPE, 'falls back to the extension when the browser sends no type');
  assert.equal(checkResume(PDF, 'application/pdf', 'C:\\Users\\asha\\cv.pdf').name, 'cv.pdf', 'keeps only the file name');
  assert.throws(() => checkResume(PDF, 'image/png', 'photo.png'), /PDF or Word/);
  assert.throws(() => checkResume(new Uint8Array(), 'application/pdf', 'cv.pdf'), /empty/);
  assert.throws(() => checkResume(new Uint8Array(RESUME_MAX_BYTES + 1).fill(0x25), 'application/pdf', 'cv.pdf'), /4 MB/);
  assert.throws(() => checkResume(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), 'application/pdf', 'cv.pdf'), (e: unknown) => e instanceof NetworkError && /does not look like/.test(e.message));
});

test('each member has one resume path in their own folder', () => {
  assert.equal(resumePath('5b1c-77aa', 'pdf'), '5b1c-77aa/resume.pdf');
  assert.equal(resumePath('../other', 'pdf'), 'other/resume.pdf');
});

test('a resume uploaded just before the application lands on the member, and the alert mentions it', async () => {
  const store = new MemoryStore();
  await recordResume(store, 'net', 'u1', { path: 'u1/resume.pdf', name: 'cv.pdf', size: 1200, type: 'application/pdf' });
  const m = await saveMember(store, 'net', 'u1', 'asha@example.com', { name: 'Asha Rao', skills: ['crm'] });
  assert.equal(m.resume?.name, 'cv.pdf');
  assert.equal(m.resume?.path, 'u1/resume.pdf');
  assert.match(applicationEmail(m, ['owner@sixxab.ai'], 'https://cxo.sixxab.com/cxo?tab=admin')!.text, /Resume: cv\.pdf/);
  await recordResume(store, 'net', 'u1', { path: 'u1/resume.docx', name: 'cv-2026.docx', size: 900, type: DOCX_TYPE });
  const again = (await loadNetwork(store, 'net')).members.find((x) => x.id === 'u1')!;
  assert.equal(again.resume?.name, 'cv-2026.docx', 'the newest upload wins');
  const other = await saveMember(store, 'net', 'u2', 'b@example.com', { name: 'Bo', skills: ['crm'] });
  assert.equal(other.resume, undefined);
  assert.match(applicationEmail(other, ['owner@sixxab.ai'], 'x')!.text, /Resume: none uploaded/);
});

type Call = { url: string; init: RequestInit };
function fakeStorage(replies: Response[]) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return replies.shift() ?? new Response('{}'); }) as unknown as typeof fetch;
  return { calls, store: new ObjectStore('https://proj.supabase.co', 'service-key', f) };
}
const setup = { maxBytes: RESUME_MAX_BYTES, types: ['application/pdf'] };

test('upload goes to the private bucket with the service key, and creates the bucket the first time', async () => {
  const { calls, store } = fakeStorage([
    new Response('{"statusCode":"404","error":"Bucket not found","message":"Bucket not found"}', { status: 400 }),
    new Response('{"name":"cxo-resumes"}'),
    new Response('{"Key":"cxo-resumes/u1/resume.pdf"}'),
  ]);
  await store.put(RESUME_BUCKET, 'u1/resume.pdf', PDF, 'application/pdf', setup);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, 'https://proj.supabase.co/storage/v1/object/cxo-resumes/u1/resume.pdf');
  assert.equal((calls[0].init.headers as Record<string, string>)['x-upsert'], 'true');
  assert.equal((calls[0].init.headers as Record<string, string>).authorization, 'Bearer service-key');
  assert.equal(calls[1].url, 'https://proj.supabase.co/storage/v1/bucket');
  assert.deepEqual(JSON.parse(String(calls[1].init.body)), { id: 'cxo-resumes', name: 'cxo-resumes', public: false, file_size_limit: RESUME_MAX_BYTES, allowed_mime_types: ['application/pdf'] });
});

test('any other storage failure is an error, not a silent pass', async () => {
  const { store } = fakeStorage([new Response('{"message":"Payload too large"}', { status: 413 })]);
  await assert.rejects(store.put(RESUME_BUCKET, 'u1/resume.pdf', PDF, 'application/pdf', setup), /Could not save the file \(413\)/);
});

test('a resume opens through a short-lived signed link', async () => {
  const { calls, store } = fakeStorage([new Response(JSON.stringify({ signedURL: '/object/sign/cxo-resumes/u1/resume.pdf?token=abc' }))]);
  const url = await store.signedUrl(RESUME_BUCKET, 'u1/resume.pdf');
  assert.equal(url, 'https://proj.supabase.co/storage/v1/object/sign/cxo-resumes/u1/resume.pdf?token=abc');
  assert.equal(calls[0].url, 'https://proj.supabase.co/storage/v1/object/sign/cxo-resumes/u1/resume.pdf');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { expiresIn: 300 });
});
