// The AI works ahead (docs/workflow.md): it drafts the next step after an approval and what is due each morning. A person still approves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAFT_LANGS, PACKS, stepGoal } from '../core/packs.js';
import { MemoryStore } from '../core/store.js';
import { todayRows } from '../core/today.js';
import type { ModelClient, ModelRequest } from '../core/types.js';
import { computeFlow, dueAt, loadFlow, memberCode, morningQueue, viewFlow, wantsDraft } from '../core/workflow.js';
import { runMorning } from '../server/flow-run.js';
import { postFlow } from '../server/routes/flow.js';

const HOME = 'home', A = 'aaaaaaaa-1', B = 'bbbbbbbb-1', DAY = 86_400_000;
const fails = (p: Promise<unknown>, status: number, re: RegExp) => assert.rejects(p, (e: { status: number; message: string }) => { assert.equal(e.status, status, e.message); assert.match(e.message, re); return true; });
async function world(reply: () => string = () => 'नमस्कार [NAME]') {
  const store = new MemoryStore(), seen: ModelRequest[] = [];
  const model: ModelClient = { async complete(req) { seen.push(req); return { content: [{ type: 'text', text: reply() }], stopReason: 'end_turn', model: 'claude-sonnet-5-5', usage: { inputTokens: 0, outputTokens: 50 } }; } };
  const runtime = async () => ({ store, model, integrations: {} as never }), as = (org?: string) => (b: Record<string, unknown>) => postFlow({ store, home: HOME, label: org ? 'biz@x.in' : 'owner@x.in', org, live: true, runtime }, b);
  const join = async (org: string, pack = 'own-salon') => { await as(org)({ action: 'join', pack, area: 'Wakad' }); await as()({ action: 'pilot', orgId: org, on: true }); };
  const morning = (now = Date.now, budgetMs = 60_000) => runMorning({ store, home: HOME, runtimeFor: runtime, budgetMs, now });
  return { store, seen, as, join, morning, state: (org: string) => loadFlow(store, org), view: (org: string) => viewFlow(store, org, { jobs: [] } as never, new Date(), { on: true, live: true, code: memberCode(org) }) };
}

test('after an approval the next step may be drafted by itself, and switching that off is obeyed by the server', async () => {
  const x = await world(), me = x.as(A); await x.join(A); await me({ action: 'start', item: 'i1' });
  const c = (await x.view(A)).cases[0]; assert.equal(c.auto, true);
  await me({ action: 'prepare', id: c.id, step: 'enquiry', auto: true }); let now = (await x.view(A)).cases[0]; assert.ok(now.draft); assert.equal(now.auto, false); assert.equal(now.step, 'enquiry', 'a draft never moves the case');
  await me({ action: 'approve', id: c.id, step: 'enquiry', taskId: now.draft!.taskId }); now = (await x.view(A)).cases[0]; assert.equal(now.step, 'visit'); assert.equal(now.auto, true);
  await me({ action: 'ai', auto: false, lang: 'en' }); assert.equal((await x.view(A)).cases[0].auto, false); await fails(me({ action: 'prepare', id: c.id, step: 'visit', auto: true }), 409, /by itself/);
  await me({ action: 'prepare', id: c.id, step: 'visit' }); assert.ok((await x.view(A)).cases[0].draft, 'asking by hand still works');
  await fails(me({ action: 'ai', auto: 'yes', lang: 'en' }), 400, /on or off/); await fails(me({ action: 'ai', auto: true, lang: 'fr' }), 400, /language/);
});
test('the AI does not keep trying after a failure or three rejected drafts', async () => {
  const x = await world(() => ''), me = x.as(A); await x.join(A); await me({ action: 'start', item: 'i1' }); const c = (await x.view(A)).cases[0];
  await assert.rejects(me({ action: 'prepare', id: c.id, step: 'enquiry', auto: true })); assert.equal((await x.view(A)).cases[0].auto, false); const calls = x.seen.length; await x.morning(); assert.equal(x.seen.length, calls);
  const y = await world(), you = y.as(A); await y.join(A); await you({ action: 'start', item: 'i1' });
  for (let i = 1; i <= 3; i++) { const d = (await y.view(A)).cases[0]; assert.equal(d.auto, true, `round ${i}`); await you({ action: 'prepare', id: d.id, step: 'enquiry', auto: true }); await you({ action: 'back', id: d.id, step: 'enquiry', taskId: (await y.view(A)).cases[0].draft!.taskId, reason: 'tone' }); }
  assert.equal((await y.view(A)).cases[0].auto, false);
});
test('drafts are written in the language the business chose, and say so', async () => {
  const x = await world(), me = x.as(A); await x.join(A); await me({ action: 'ai', auto: true, lang: 'mr' }); await me({ action: 'start', item: 'i1' }); const c = (await x.view(A)).cases[0];
  await me({ action: 'prepare', id: c.id, step: 'enquiry' }); assert.equal((await x.view(A)).cases[0].draft!.lang, 'mr'); assert.match(JSON.stringify(x.seen.at(-1)!.messages), /everyday Marathi, in Devanagari/);
  for (const p of PACKS) for (const l of DRAFT_LANGS) assert.match(stepGoal(p, 'quote', { area: 'Wakad', lines: [] }, [], l), l === 'en' ? /in plain English, under 180/ : /Keep item names, numbers, ₹ amounts/);
  const old = (await x.store.listAuditByActions(A, ['flow.draft']))[0]; const { lang: _, ...rest } = old.detail as Record<string, unknown>;
  assert.equal(computeFlow((await x.store.listAuditByActions(A, ['flow.start', 'flow.run', 'flow.draft'])).map((e) => (e.id === old.id ? { ...e, detail: rest } : e)) as never).cases[0].draft!.lang, 'en', 'drafts from before this change are English');
});
test('the morning run drafts only real work that is due, only for businesses let in, and never approves or sends', async () => {
  const x = await world(); await x.join(A); await x.join(B); await x.as()({ action: 'pilot', orgId: B, on: false });
  await x.as(A)({ action: 'start', item: 'i1' }); await x.as(A)({ action: 'start', item: 'i2', sample: true }); const real = (await x.state(A)).cases[0];
  const r = await x.morning(); assert.deepEqual(r, { workspaces: 2, drafted: 1, failed: 0, outOfTime: false });
  const s = await x.state(A); assert.ok(s.cases[0].draft); assert.equal(s.cases[0].step, real.step); assert.equal(s.cases[1].draft, null, 'practice cases cost nothing in the morning');
  assert.equal((await x.store.listApprovals(A)).length, 0); assert.ok((await x.store.listAuditByActions(A, ['flow.ok'])).length === 0);
  assert.equal((await x.morning()).drafted, 0, 'a second run does nothing');
});
test('the morning run stops on time, and a stopped business costs nothing', async () => {
  const x = await world(); await x.join(A); for (let i = 0; i < 12; i++) await x.as(A)({ action: 'start', item: 'i1' }); assert.equal(morningQueue(await x.state(A)).length, 10, 'ten a day for one business');
  let t = Date.now(); const r = await x.morning(() => (t += 1_000), 4_000); assert.equal(r.outOfTime, true); assert.ok(r.drafted < 10);
  const z = await world(); await z.join(A); await z.join(B); for (let i = 0; i < 5; i++) await z.as(A)({ action: 'start', item: 'i1' }); await z.as(B)({ action: 'start', item: 'i1' });
  let u = Date.now(); await z.morning(() => (u += 1_000), 7_000); assert.ok((await z.state(B)).cases[0].draft, 'a busy business does not use up the time of the next one');
  await x.as(A)({ action: 'switch', scope: 'all', on: false }); const n = x.seen.length; await x.morning(); assert.equal(x.seen.length, n);
});
test('a renewal is not drafted weeks early, and the day list shows each case once with the most pressing reason', async () => {
  const x = await world(), me = x.as(A); await x.join(A, 'own-gym'); await me({ action: 'start', item: 'i1' }); const id = (await x.state(A)).cases[0].id, proof = PACKS.find((p) => p.id === 'own-gym')!.proof.map((v) => v.id);
  for (const s of ['enquiry', 'visit', 'quote', 'pay', 'deliver', 'review']) await me({ action: 'approve', id, step: s, how: 'self', proof: s === 'pay' ? ['money'] : proof });
  const s = await x.state(A), c = s.cases[0], due = dueAt(c); assert.equal(c.step, 'repeat'); assert.equal(wantsDraft(s, c, due - 3 * DAY), false); assert.equal(wantsDraft(s, c, due - DAY / 2), true);
  const v = await x.view(A); assert.deepEqual(todayRows(v, v.today), []); assert.deepEqual(todayRows(v, c && v.cases[0].renews!).map((r) => r.kind), ['renew']);
  await me({ action: 'start', item: 'i1', on: v.today }); await me({ action: 'start', item: 'i1' }); const two = (await x.view(A)).cases.find((k) => !k.on && k.step === 'enquiry')!; await me({ action: 'prepare', id: two.id, step: 'enquiry' });
  const w = await x.view(A), rows = todayRows({ ...w, bills: { invoices: [{ id: 'inv', caseNo: 9, overdue: true, credit: null, series: 'real', dueOn: '2026-12-01' }, { id: 'pr', caseNo: 9, overdue: true, credit: null, series: 'practice', dueOn: '2026-12-01' }] } as never }, w.today);
  assert.deepEqual(rows.map((r) => r.kind), ['job', 'money', 'draft']); assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});

test('one stopped service does not hold up the other Homsaya services in the morning', async () => {
  const x = await world(), us = x.as(); for (const pack of ['press', 'water']) await us({ action: 'start', pack, area: 'Wakad' });
  for (const e of x.store.auditLog) if (e.action === 'flow.start') (e.detail.record as { sample: boolean }).sample = false; // as if they came from real jobs
  await us({ action: 'switch', scope: 'press', on: false }); const r = await x.morning(), cases = (await x.state(HOME)).cases;
  assert.equal(r.drafted, 1); assert.equal(cases.find((c) => c.pack === 'press')!.draft, null); assert.ok(cases.find((c) => c.pack === 'water')!.draft);
});
test('the schedule in vercel.json is the one the daily job checks for', async () => {
  const fs = await import('node:fs'), { crons } = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] }, code = fs.readFileSync('server/api/cron-briefing.ts', 'utf8');
  const local = crons.find((c) => c.path.includes('only=local'))!; assert.ok(code.includes(`LOCAL_SCHEDULE = '${local.schedule}'`)); assert.equal(crons.filter((c) => c.schedule === local.schedule).length, 1);
});
