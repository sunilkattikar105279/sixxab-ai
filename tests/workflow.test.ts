// The workflow engine: no step is skipped, nothing closes without proof, locked services stay locked, and budgets and stop switches hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENTS, runnableAgents } from '../core/agents.js';
import { buildBriefing } from '../core/briefing.js';
import { PACK_AGENTS, isPackAgent } from '../core/pack-agents.js';
import { PACKS, STEPS, stepGoal } from '../core/packs.js';
import { createTask, runTask } from '../core/runtime.js';
import { MemoryStore } from '../core/store.js';
import type { ModelClient, ModelRequest } from '../core/types.js';
import { actFlow, addMonths, computeFlow, isLate, loadFlow, viewFlow } from '../core/workflow.js';
import { computeStaff, viewStaff } from '../core/staff.js';
import { SMB_KINDS, smbId } from '../core/smb-packs.js';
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

/** Two small businesses and SIXXAB on the same store, each calling as themselves. */
function pilot(live = true) {
  const x = setup(), model: ModelClient = { async complete() { return { content: [{ type: 'text', text: 'Draft' }], stopReason: 'end_turn' }; } };
  const as = (org: string, open = live) => (b: Record<string, unknown>) => postFlow({ store: x.store, home, label: `${org}@example.com`, org, live: open, runtime: async () => ({ store: x.store, model, integrations: {} as never }) }, b);
  return { ...x, as };
}
test('a small business works only in its own workspace, and only after SIXXAB lets it in', async () => {
  const x = pilot(), a = x.as('aaaaaaaa-1'), b = x.as('bbbbbbbb-2'); await fails(a({ action: 'start', item: 'i1' }), 409, /kind of business first/);
  await a({ action: 'join', pack: 'own-salon', area: 'Wakad' }); await b({ action: 'join', pack: 'own-workshop', area: 'Bhosari and Chakan' }); await fails(a({ action: 'start', item: 'i1' }), 409, /not switched on/);
  await fails(a({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true }), 403, /cannot/); await fails(a({ action: 'budget', pack: 'own-salon', usd: 100 }), 403, /SIXXAB sets/); await fails(a({ action: 'switch', scope: 'water', on: false }), 400, /Pick/); await fails(x.post({ action: 'join', pack: 'own-salon', area: 'Wakad' }), 400, /SIXXAB workspace/);
  await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true }); const { state } = await a({ action: 'start', item: 'i1', qty: 2 }); assert.equal(state.cases[0].lines[0].name, 'Haircut'); assert.deepEqual(state.packs.map((p) => p.id), ['own-salon']);
  await fails(b({ action: 'approve', id: state.cases[0].id, step: 'enquiry', how: 'self' }), 404, /not found/); await fails(x.post({ action: 'stop', id: state.cases[0].id }), 404, /not found/);
  const seen = (await x.post({ action: 'switch', scope: 'water', on: true })).state; assert.equal(seen.cases.length, 0); assert.deepEqual(seen.members.map((m) => [m.code, m.on]), [['BBBBBBBB', false], ['AAAAAAAA', true]]);
  assert.doesNotMatch(JSON.stringify(x.store.auditLog.filter((e) => e.orgId === home)), /aaaaaaaa-1@|Haircut/, 'SIXXAB\'s own log holds no email or price list of a business');
  await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: false }); await fails(a({ action: 'prepare', id: state.cases[0].id, step: 'enquiry' }), 409, /not switched on/);
});
test('a small business quotes from its own list, and its payment needs the owner\'s tick', async () => {
  const x = pilot(), a = x.as('aaaaaaaa-1'); await a({ action: 'join', pack: 'own-clinic', area: 'Wakad' }); await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true });
  for (const bad of [[], [{ name: 'x', price: 1 }], [{ name: 'Visit', price: -1 }], [{ name: 'Visit', price: 1.5 }], Array(31).fill({ name: 'Visit', price: 1 })]) await fails(a({ action: 'items', items: bad }), 400, /./);
  await a({ action: 'items', items: [{ name: ' Check  up ', price: 400 }, { name: 'Dressing', price: null }] }); await fails(a({ action: 'start', item: 'i9' }), 400, /price list/);
  const { state } = await a({ action: 'start', item: 'i1' }), id = state.cases[0].id; assert.deepEqual(state.cases[0].lines, [{ id: 'i1', name: 'Check up', price: 400, qty: 1 }]);
  for (const step of ['enquiry', 'visit', 'quote']) await a({ action: 'approve', id, step, how: 'self' }); await fails(a({ action: 'approve', id, step: 'pay', how: 'self' }), 400, /payment has arrived/);
  assert.equal((await a({ action: 'approve', id, step: 'pay', how: 'self', proof: ['money'] })).state.cases[0].step, 'deliver');
});
test('before the launch checks a small business can only practise', async () => {
  const x = pilot(false), a = x.as('aaaaaaaa-1'); await a({ action: 'join', pack: 'own-shop', area: 'Wakad' }); await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true });
  await fails(a({ action: 'start', item: 'i1' }), 409, /launch checks/); assert.equal((await a({ action: 'start', item: 'i1', sample: true })).state.cases[0].sample, true);
});
test('a burst of requests reaches the model once for a case, and twice at most for a workspace', async () => {
  const x = pilot(); let calls = 0; const model: ModelClient = { async complete() { calls++; await new Promise((r) => setTimeout(r, 20)); return { content: [{ type: 'text', text: 'Draft' }], stopReason: 'end_turn' }; } };
  const a = (b: Record<string, unknown>) => postFlow({ store: x.store, home, label: 'a', org: 'aaaaaaaa-1', live: true, settleMs: 5, runtime: async () => ({ store: x.store, model, integrations: {} as never }) }, b);
  await a({ action: 'join', pack: 'own-salon', area: 'Wakad' }); await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true }); for (let i = 0; i < 4; i++) await a({ action: 'start', item: 'i1' });
  const ids = (await loadFlow(x.store, 'aaaaaaaa-1')).cases.map((c) => c.id);
  await Promise.allSettled(Array.from({ length: 30 }, () => a({ action: 'prepare', id: ids[0], step: 'enquiry' }))); assert.equal(calls, 1);
  calls = 0; await Promise.allSettled(ids.slice(1).flatMap((id) => Array.from({ length: 5 }, () => a({ action: 'prepare', id, step: 'enquiry' })))); assert.equal(calls, 2);
  assert.ok((await loadFlow(x.store, 'aaaaaaaa-1')).cases.every((c) => c.fails === 0), 'losing a race is not a failure');
});
test('changing the kind of business does not give a second budget, and joining again and again is stopped', async () => {
  const x = pilot(), a = x.as('aaaaaaaa-1'); await a({ action: 'join', pack: 'own-salon', area: 'Wakad' }); await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true });
  const at = new Date().toISOString(), log = (action: string, taskId: string | null, detail: object) => x.store.audit({ id: 'z', orgId: 'aaaaaaaa-1', at, actor: 'x', action, taskId, detail: detail as Record<string, unknown> });
  await log('flow.run', 't1', { id: 'gone', step: 'enquiry', pack: 'own-salon', taskId: 't1' }); await log('model.usage', 't1', { costUsd: 2 });
  await a({ action: 'join', pack: 'own-shop', area: 'Wakad' }); const { state } = await a({ action: 'start', item: 'i1' }); await fails(a({ action: 'prepare', id: state.cases[0].id, step: 'enquiry' }), 409, /AI budget/);
  await a({ action: 'stop', id: state.cases[0].id }); const homeJoins = () => x.store.auditLog.filter((e) => e.orgId === home && e.action === 'flow.join').length, before = homeJoins();
  for (const area of ['Ravet', 'Wakad', 'Ravet']) await a({ action: 'join', pack: 'own-shop', area }); assert.equal(homeJoins(), before, 'a new area stays in its own log'); await fails(a({ action: 'join', pack: 'own-shop', area: 'Wakad' }), 429, /tomorrow/);
  for (let i = 0; i < 300; i++) await log('flow.switch', null, { scope: 'none', on: true }); await fails(a({ action: 'start', item: 'i1' }), 429, /limit/);
});
test('item names cannot carry a phone number or an email, and the case agents cannot be called from outside a case', async () => {
  const x = pilot(), a = x.as('aaaaaaaa-1'); await a({ action: 'join', pack: 'own-salon', area: 'Wakad' });
  for (const name of ['Joshi 98220 12345', 'asha@example.com trim']) await fails(a({ action: 'items', items: [{ name, price: 1 }] }), 400, /phone numbers and emails/);
  assert.ok(PACK_AGENTS.every((p) => isPackAgent(p.id) && !runnableAgents().some((r) => r.id === p.id)));
});

const joined = async (pack: string) => { const x = pilot(), a = x.as('aaaaaaaa-1'); await a({ action: 'join', pack, area: 'Wakad' }); await x.post({ action: 'pilot', orgId: 'aaaaaaaa-1', on: true }); return { ...x, a, flow: async () => loadFlow(x.store, 'aaaaaaaa-1') }; };
test('all eleven kinds of business join, get a price list and finish a case by their own steps', async () => {
  assert.equal(SMB_KINDS.length, 11);
  for (const k of SMB_KINDS) { const x = await joined(smbId(k.id)), p = PACKS.find((v) => v.id === smbId(k.id))!; let c = (await x.a({ action: 'start', item: 'i1' })).state.cases[0]; for (const step of p.flow) { assert.equal(c.step, step, k.id); c = (await x.a({ action: 'approve', id: c.id, step, how: 'self', proof: step === 'pay' ? ['money'] : p.proof.map((v) => v.id) })).state.cases[0]; } assert.equal((await x.flow()).cases[0].step, 'closed', k.id); assert.ok(k.name.every(Boolean)); }
});
test('one order holds several items, each once', async () => {
  const x = await joined('own-food'), { state } = await x.a({ action: 'start', lines: [{ item: 'i1', qty: 2 }, { item: 'i2', qty: 3 }] }); assert.deepEqual(state.cases[0].lines.map((l) => [l.name, l.qty]), [['Veg thali', 2], ['Masala dosa', 3]]); assert.deepEqual(state.cases[0].flow, ['enquiry', 'pay', 'deliver', 'review']);
  await fails(x.a({ action: 'start', lines: [{ item: 'i1', qty: 1 }, { item: 'i1', qty: 1 }] }), 400, /once/); await fails(x.a({ action: 'start', lines: [] }), 400, /items/); await fails(x.a({ action: 'start', lines: [{ item: 'i1', qty: 0 }] }), 400, /how many/); await fails(x.a({ action: 'start', lines: [null] }), 400, /price list/);
});
test('a fixed day sets when the work is due, and a wrong day is refused', async () => {
  const x = await joined('own-events'), today = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10), on = addMonths(today, 1); for (const bad of ['2020-01-01', '2027-02-31x', 'soon', addMonths(today, 30)]) await fails(x.a({ action: 'start', on: bad }), 400, /day/);
  const c = (await x.a({ action: 'start', on })).state.cases[0]; for (const s of ['enquiry', 'visit', 'quote', 'pay']) await x.a({ action: 'approve', id: c.id, step: s, how: 'self', proof: ['money'] }); const now = (await x.flow()).cases[0]; assert.equal(isLate(now, Date.parse(`${on}T20:00:00+05:30`)), false); assert.equal(isLate(now, Date.parse(`${on}T23:59:59+05:30`) + 1000), true);
});
test('a membership comes due a week before it ends, and renewing opens the next one', async () => {
  const x = await joined('own-gym'), c = (await x.a({ action: 'start', item: 'i1' })).state.cases[0], proof = PACKS.find((p) => p.id === 'own-gym')!.proof.map((v) => v.id); await fails(x.a({ action: 'renew', id: c.id, step: 'enquiry' }), 409, /membership/);
  for (const s of ['enquiry', 'visit', 'quote', 'pay', 'deliver', 'review']) await x.a({ action: 'approve', id: c.id, step: s, how: 'self', proof: s === 'pay' ? ['money'] : proof }); const v = await viewFlow(x.store, 'aaaaaaaa-1', { jobs: [] } as never, new Date(), { on: true, live: true, code: 'A' }), ends = v.cases[0].renews!; assert.equal(ends, addMonths(new Date(Date.now() + 19_800_000).toISOString().slice(0, 10), 1)); const due = Date.parse(`${ends}T23:59:59+05:30`) - 7 * 86_400_000; assert.equal(isLate(v.cases[0], due - 1000), false); assert.equal(isLate(v.cases[0], due + 1000), true);
  const { state } = await x.a({ action: 'renew', id: c.id, step: 'repeat' }); assert.equal(state.cases.length, 1); assert.equal(state.cases[0].step, 'enquiry'); assert.equal(state.cases[0].months, 1); assert.equal(state.finished.length, 1);
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28'); assert.equal(addMonths('2027-12-15', 1), '2028-01-15');
});
test('attendance holds numbers only, can be fixed for a week, and stays inside one business', async () => {
  const x = await joined('own-shop'), a = x.a, today = viewStaff(computeStaff([])).today; await fails(a({ action: 'staff_add', work: 'Asha' }), 400, /kind of work/); await a({ action: 'staff_add', work: 'sales', name: 'Asha Patil' }); await a({ action: 'staff_add', work: 'driver' });
  const s = (await a({ action: 'staff_day', day: today, marks: { 1: 'present', 2: 'leave' } })).state.staff!; assert.deepEqual(s.people.map((p) => [p.no, p.count.present, p.count.leave]), [[1, 1, 0], [2, 0, 1]]); assert.equal((await a({ action: 'staff_day', day: today, marks: { 2: 'half' } })).state.staff!.people[1].count.half, 1, 'the last mark counts');
  for (const day of ['2020-01-01', '2999-01-01', 'x']) await fails(a({ action: 'staff_day', day, marks: { 1: 'present' } }), 400, /last 6 days/); await fails(a({ action: 'staff_day', day: today, marks: { 1: 'ill' } }), 400, /Pick present/); await fails(a({ action: 'staff_day', day: today, marks: { 9: 'present' } }), 404, /not found/); await fails(a({ action: 'staff_day', day: today, marks: ['present'] }), 400, /at least one/);
  const c = (await a({ action: 'start', item: 'i1' })).state.cases[0]; assert.equal((await a({ action: 'staff_assign', id: c.id, no: 1 })).state.staff!.jobs[c.id], 1); await a({ action: 'staff_off', no: 1, on: false }); await fails(a({ action: 'staff_assign', id: c.id, no: 1 }), 409, /left/); await fails(x.post({ action: 'staff_add', work: 'sales' }), 409, /own workspace/); assert.doesNotMatch(JSON.stringify(x.store.auditLog), /Asha/);
});

test('a renewal happens once, keeps only what runs for a term, and is not lost when the business is paused', async () => {
  const x = await joined('own-food'), org = 'aaaaaaaa-1', who = (on: boolean) => ({ label: 'o', admin: false, business: { on, live: true, code: 'A' } }) as never;
  await x.a({ action: 'items', items: [{ name: 'Tiffin', price: 3000, months: 1 }, { name: 'Sweet box', price: 200 }, { name: 'Year plan', price: 30000, months: 12 }] });
  await fails(x.a({ action: 'start', lines: [{ item: 'i1', qty: 1 }, { item: 'i3', qty: 1 }] }), 400, /a case each/);
  const c = (await x.a({ action: 'start', lines: [{ item: 'i1', qty: 1 }, { item: 'i2', qty: 2 }] })).state.cases[0], proof = PACKS.find((p) => p.id === 'own-food')!.proof.map((v) => v.id);
  for (const s of ['enquiry', 'pay', 'deliver', 'review']) await x.a({ action: 'approve', id: c.id, step: s, how: 'self', proof: s === 'pay' ? ['money'] : proof });
  assert.equal((await loadFlow(x.store, org)).cases[0].step, 'repeat');
  const renew = (on: boolean) => actFlow(x.store, org, who(on), { action: 'renew', id: c.id, step: 'repeat' }, { jobs: [] } as never);
  await assert.rejects(renew(false)); assert.equal((await loadFlow(x.store, org)).cases[0].step, 'repeat', 'nothing was lost');
  const done = await Promise.allSettled([renew(true), renew(true)]); assert.ok(done.some((d) => d.status === 'fulfilled'));
  const s = await loadFlow(x.store, org); assert.equal(s.cases.length, 2); assert.equal(s.cases[0].step, 'closed'); assert.deepEqual(s.cases[1].lines.map((l) => l.name), ['Tiffin']);
});
