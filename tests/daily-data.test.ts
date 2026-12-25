// The daily data: pages read the day's copy or the built one, never a mix, and a bad day at a source never reaches a page.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
// @ts-expect-error plain JavaScript shared with the pages
import { daily, day, freshness } from '../src/live-data.js';

const site = (files: Record<string, unknown>) => async (url: string) => ({ ok: url in files, json: async () => files[url] });
const BUILT = { '/tech/a.json': 'old a', '/tech/b.json': 'old b' };

test('a page uses the day’s files when all of them are there', async () => {
  assert.deepEqual(await daily('tech', ['a.json', 'b.json'], undefined, site({ ...BUILT, '/live/tech/a.json': 'new a', '/live/tech/b.json': 'new b' })), ['new a', 'new b']);
});
test('one missing file sends the page back to the built copies, never a mix', async () => {
  assert.deepEqual(await daily('tech', ['a.json', 'b.json'], undefined, site({ ...BUILT, '/live/tech/a.json': 'new a' })), ['old a', 'old b']);
  assert.equal(await freshness('tech', site({})), null);
  assert.equal(day('2026-12-26T00:07:00Z'), '26 December 2026');
});

const py = (code: string) => execFileSync('python3', ['-c', `import importlib.util,json,os,sys\ns=importlib.util.spec_from_file_location('d','scripts/daily-sync.py');d=importlib.util.module_from_spec(s);s.loader.exec_module(d)\n${code}`], { encoding: 'utf8' }).trim();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'daily-'));

test('a list that shrinks, changes shape or gains a phone number is refused', () => {
  const dir = tmp(), put = (n: string, x: unknown) => { const f = path.join(dir, n); fs.writeFileSync(f, JSON.stringify(x)); return JSON.stringify(f); };
  const rows = (n: number, extra: string[] = []) => Array.from({ length: n }, (_, i) => [`Firm ${i}`, 'Pune', ...extra]);
  const old = put('old.json', rows(100)), says = (x: unknown) => py(`print(d.problem(${put('new.json', x)},${old}))`);
  assert.equal(says(rows(95)), 'None');
  assert.match(says(rows(80)), /fell from 100 to 80/);
  assert.match(says([]), /changed shape/);
  assert.match(says(rows(100, ['x'])), /changed shape/);
  assert.match(says([...rows(99), ['Call 9812345678', 'Pune']]), /phone number or email/);
});

test('when a source breaks, yesterday’s good copy is kept and the page is told', () => {
  const dir = tmp(), before = path.join(dir, 'before');
  fs.mkdirSync(path.join(before, 'tech'), { recursive: true });
  const built = JSON.parse(fs.readFileSync('content/tech/companies.json', 'utf8'));
  fs.writeFileSync(path.join(before, 'tech', 'companies.json'), JSON.stringify([...built, built[0]]));
  fs.copyFileSync('content/tech/stats.json', path.join(before, 'tech', 'stats.json'));
  fs.writeFileSync(path.join(before, 'status.json'), JSON.stringify({ platforms: [{ id: 'tech', sourceDate: '2026-12-24', refreshed: '2026-12-24T23:40:00Z' }] }));
  const row = JSON.parse(py(`
def broken(*a): raise RuntimeError('source is down')
d.fetch=broken
print(json.dumps(d.refresh(d.JOBS[0],${JSON.stringify(path.join(dir, 'src'))},${JSON.stringify(path.join(dir, 'out'))},${JSON.stringify(before)},'2026-12-26','2026-12-25T23:40:00Z')))`));
  assert.equal(row.ok, false); assert.equal(row.refreshed, '2026-12-24T23:40:00Z'); assert.match(row.note, /source is down/);
  assert.equal(row.rows, built.length + 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'out', 'tech', 'companies.json'), 'utf8')).length, built.length + 1);
  assert.equal(JSON.parse(fs.readFileSync('content/tech/companies.json', 'utf8')).length, built.length, 'the checkout is left as it was');
});

test('the site serves daily files only for platforms that are open, and only from our own branch', () => {
  const live = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).rewrites.filter((r: { source: string }) => r.source.startsWith('/live/'));
  assert.ok(live.length > 0);
  for (const r of live) {
    assert.equal(r.destination, `https://raw.githubusercontent.com/sunilkattikar105279/sixxab-ai/live-data/${r.source.slice(6)}`);
    assert.match(r.source, /^\/live\/(status\.json|tech\/|campus\/|estates\/)/, 'Agri prices stay behind sign-in, and closed platforms stay closed');
  }
  const files = py("print(json.dumps([j['id']+'/'+f for j in d.JOBS for f in j['files']]))");
  for (const r of live) if (r.source !== '/live/status.json') assert.ok(JSON.parse(files).includes(r.source.slice(6)), `${r.source} is written by the daily job`);
});
