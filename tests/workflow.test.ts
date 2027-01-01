// The workflow engine: no step is skipped, nothing closes without proof, locked services stay locked, and budgets and stop switches hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENTS } from '../core/agents.js';
import { buildBriefing } from '../core/briefing.js';
import { PACK_AGENTS } from '../core/pack-agents.js';
import { PACKS, STEPS, stepGoal } from '../core/packs.js';
import { createTask, runTask } from '../core/runtime.js';
import { MemoryStore } from '../core/store.js';
import type { ModelClient, ModelRequest } from '../core/types.js';
import { computeFlow, loadFlow, viewFlow } from '../core/workflow.js';
import { loadLocal, saveRequest } from '../core/local-desk.js';
import { postFlow } from '../server/routes/flow.js';

const home = 'home', owner = 'owner@example.com';
function setup(reply: string | (() => Promise<string>) = 'Hello [NAME], thank you.', outputTokens = 100) {
  const store = new MemoryStore(), seen: ModelRequest[] = [];
  const model: ModelClient = { async complete(req) { seen.push(req); const text = typeof reply === 'string' ? reply : await reply(); return { content: [{ type: 'text', text }], stopReason: 'end_turn', model: 'claude-sonnet-5-5', usage: { inputTokens: 0, outputTokens } }; } };
  const post = (b: Record<string, unknown>) => postFlow({ store, home, label: owner, runtime: async () => ({ store, model, integrations: {} as never }) }, b);
  const first = async () => (await viewFlow(store, home, await loadLocal(store, home))).cases[0];
  const practice = async (pack = 'frontdesk') => { await post({ action: 'start', pack, area: 'Wakad' }); return first(); };
  /** One honest step: the agent drafts, the owner approves the draft they saw. */
  const step = async (more: Record<string, unknown> = {}) => { let c = await first(); await post({ action: 'prepare', id: c.id, step: c.step }); c = await first(); await post({ action: 'approve', id: c.id, step: c.step, taskId: c.draft!.taskId, ...more }); };
  return { store, seen, post, first, practice, step };
}
const fails = (p: Promise<unknown>, status: number, re: RegExp) => assert.rejects(p, (e: { status: number; message: string }) => { assert.equal(e.status, status, e.message); assert.match(e.message, re); return true; });
const job = async (store: MemoryStore, biz = 'water') => { await saveRequest(store, home, { userId: 'u', label: 'u', admin: false }, 'job', { biz, area: 'Wakad', size: 1, slot: 'Morning', lines: [{ id: 'log', qty: 100, price: 25 }] } as never, 'ref-1'); return (await loadLocal(store, home)).jobs.at(-1)!; };

test('a made-up case runs from enquiry to repeat, and a person approves every one of the seven steps', async () => {
  const x = setup(), c = await x.practice(), proof = PACKS.find((p) => p.id === 'frontdesk')!.proof.map((p) => p.id);
  for (const s of STEPS) { assert.equal((await x.first()).step, s); await x.step(s === 'deliver' ? { proof } : {}); }
  const end = (await loadFlow(x.store, home)).cases.find((k) => k.id === c.id)!;
  assert.equal(end.step, 'closed'); assert.deepEqual(end.done.map((d) => d.step), [...STEPS]); assert.ok(end.done.every((d) => d.by === owner)); assert.deepEqual(end.proof, proof);
  assert.equal((await x.store.listApprovals(home)).length, 0, 'the engine asked for no outside action'); assert.ok(x.seen.every((r) => !(r.tools ?? []).some((t) => /send|publish|spend/.test(t.name))));
});
test('no step can be skipped, approved twice, or approved on a draft the owner has not seen', async () => {
  const x = setup(), c = await x.practice();
  await fails(x.post({ action: 'approve', id: c.id, step: 'deliver', how: 'self' }), 409, /moved on/);
  await fails(x.post({ action: 'approve', id: c.id, step: 'enquiry' }), 409, /draft has changed/);
  await x.post({ action: 'prepare', id: c.id, step: 'enquiry' }); await fails(x.post({ action: 'approve', id: c.id, step: 'enquiry', taskId: 'old' }), 409, /draft has changed/);
  await fails(x.post({ action: 'prepare', id: c.id, step: 'enquiry' }), 409, /already a draft/);
  const d = (await x.first()).draft!; await Promise.allSettled([1, 2].map(() => x.post({ action: 'approve', id: c.id, step: 'enquiry', taskId: d.taskId })));
  assert.equal((await x.first()).step, 'visit', 'two clicks at once move one step'); assert.equal((await x.first()).done.length, 1);
});
test('events that arrive late, twice or out of order cannot move a case', async () => {
  const x = setup(), c = await x.practice(), e = (action: string, detail: object) => ({ id: 'e', orgId: home, at: '2027-01-02T00:00:00.000Z', actor: 'x', action, taskId: null, detail: { id: c.id, ...detail } });
  const now = (more: object[]) => computeFlow([...x.store.auditLog, ...more] as never).cases[0];
  assert.equal(now([e('flow.ok', { step: 'pay', how: 'self' })]).step, 'enquiry'); assert.equal(now([e('flow.ok', { step: 'enquiry', how: 'draft', taskId: 'none' })]).step, 'enquiry');
  const go = ['enquiry', 'visit', 'quote', 'pay'].map((step) => e('flow.ok', { step, how: 'self' }));
  assert.equal(now([...go, e('flow.ok', { step: 'deliver', how: 'self', proof: ['log'] })]).step, 'deliver', 'missing proof is refused by the log itself');
});
test('work cannot close without every proof', async () => {
  const x = setup(), c = await x.practice('press'); for (const s of ['enquiry', 'visit', 'quote', 'pay']) await x.post({ action: 'approve', id: c.id, step: s, how: 'self' });
  await fails(x.post({ action: 'approve', id: c.id, step: 'deliver', how: 'self', proof: ['count-in', 'made-up'] }), 400, /every proof/);
  await x.post({ action: 'approve', id: c.id, step: 'deliver', how: 'self', proof: ['count-in', 'count-out'] }); assert.equal((await x.first()).step, 'review');
});
test('a real job makes one case, waits for its payment, and the agent is told nothing personal', async () => {
  const x = setup(), j = await job(x.store); await Promise.all([x.post({ action: 'start', jobId: j.id }), x.post({ action: 'start', jobId: j.id })]);
  const all = (await loadFlow(x.store, home)).cases; assert.equal(all.length, 1); assert.equal(all[0].sample, false);
  for (const _ of ['enquiry', 'visit', 'quote']) await x.step();
  await fails(x.step(), 409, /payment has not arrived/);
  await x.store.audit({ id: 'p', orgId: home, at: new Date().toISOString(), actor: 'razorpay', action: 'local.paid', taskId: null, detail: { id: j.id, amount: 2500, mode: 'test', ref: 'pay_1' } });
  const c = await x.first(); await x.post({ action: 'approve', id: c.id, step: 'pay', taskId: c.draft!.taskId }); assert.equal((await x.first()).step, 'deliver');
  const said = JSON.stringify(x.seen.map((r) => r.messages)); assert.match(said, /₹2500/); assert.doesNotMatch(said, /ref-1|userId|@example/);
});
test('Help and Care run only as practice cases', async () => {
  const x = setup(), j = await job(x.store, 'homsaya'); await fails(x.post({ action: 'start', jobId: j.id }), 409, /placement agency/);
  assert.equal((await x.practice('care')).sample, true); assert.deepEqual(PACKS.filter((p) => p.locked).map((p) => p.id), ['homsaya', 'care']);
});
test('a used-up budget and each stop switch hold every agent, and a person can still finish by hand', async () => {
  const x = setup('Draft', 100_000), c = await x.practice(); await x.post({ action: 'budget', pack: 'frontdesk', usd: 1 }); await x.step(); // $1.00 of output
  await fails(x.post({ action: 'prepare', id: c.id, step: 'visit' }), 409, /AI budget/);
  await x.post({ action: 'budget', pack: 'frontdesk', usd: 50 }); await x.post({ action: 'switch', scope: 'frontdesk', on: false }); await fails(x.post({ action: 'prepare', id: c.id, step: 'visit' }), 409, /stopped for Homsaya Front Desk/);
  await x.post({ action: 'switch', scope: 'frontdesk', on: true }); await x.post({ action: 'switch', scope: 'all', on: false }); await fails(x.post({ action: 'prepare', id: c.id, step: 'visit' }), 409, /All agents/);
  await x.post({ action: 'approve', id: c.id, step: 'visit', how: 'self' }); assert.equal((await x.first()).step, 'quote');
  await fails(x.post({ action: 'budget', pack: 'frontdesk', usd: 1000 }), 400, /whole number/);
});
test('the main switch also stops agents outside the workflow, even halfway through a task', async () => {
  const store = new MemoryStore(); let calls = 0; const off = () => store.audit({ id: 's', orgId: home, at: new Date().toISOString(), actor: owner, action: 'flow.switch', taskId: null, detail: { scope: 'all', on: false } });
  const model: ModelClient = { async complete() { calls++; await off(); return { content: [{ type: 'tool_use', id: 't', name: 'write_note', input: { title: 'a', text: 'b' } }], stopReason: 'tool_use' }; } };
  const t = await createTask(store, home, 'strategy-coach', 'Plan'), r = await runTask({ store, model, integrations: {} as never }, t.id); assert.equal(calls, 1); assert.equal(r.task.status, 'failed'); assert.match(r.task.output!, /All agents are stopped/);
});
test('an agent that fails three times hands the step to a person, and the reason stays out of the answer', async () => {
  const x = setup(async () => { throw new Error('secret upstream detail'); }), c = await x.practice(), log = console.error; console.error = () => {};
  try { for (let i = 0; i < 3; i++) await fails(x.post({ action: 'prepare', id: c.id, step: 'enquiry' }), 502, /^The agent could not finish/); } finally { console.error = log; }
  await fails(x.post({ action: 'prepare', id: c.id, step: 'enquiry' }), 409, /three times/); assert.equal((await x.first()).byHand, true);
});
test('a draft sent back tells the next one what to fix, in fixed words only', async () => {
  const x = setup(), c = await x.practice(); await x.post({ action: 'prepare', id: c.id, step: 'enquiry' }); const taskId = (await x.first()).draft!.taskId;
  await fails(x.post({ action: 'back', id: c.id, step: 'enquiry', taskId, reason: 'Call Asha on 98000' }), 400, /Pick what/); await x.post({ action: 'back', id: c.id, step: 'enquiry', taskId, reason: 'price' });
  await x.post({ action: 'prepare', id: c.id, step: 'enquiry' }); assert.match(JSON.stringify(x.seen.at(-1)!.messages), /A price is wrong/);
});
test('a late case is listed first and reaches the morning briefing', async () => {
  const x = setup(); await x.practice('press'); await x.practice('frontdesk'); const later = new Date(Date.now() + 3 * 3_600_000);
  const v = await viewFlow(x.store, home, await loadLocal(x.store, home), later); assert.deepEqual(v.cases.map((c) => [c.pack, c.late]), [['frontdesk', true], ['press', false]]);
  assert.ok((await buildBriefing(x.store, home, later)).needsYou.includes('Late: Homsaya Front Desk (practice case), enquiry, Wakad'));
});
test('the eight shared roles hold no tool that reaches a customer, and every pack is complete', () => {
  assert.equal(PACK_AGENTS.length, 8); for (const a of PACK_AGENTS) { assert.deepEqual(a.tools, ['recall']); assert.ok(AGENTS.includes(a)); }
  for (const p of PACKS) { assert.ok(p.proof.length >= 2, p.id); for (const s of STEPS) assert.ok(PACK_AGENTS.some((a) => a.id === p.steps[s].role) && p.steps[s].hours > 0); assert.match(stepGoal(p, 'quote', { area: 'Wakad', lines: [] }), /\[PRICE\]/); }
});
