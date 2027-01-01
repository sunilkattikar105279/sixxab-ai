// The workflow engine (docs/workflow.md): takes one customer case through seven steps. An agent prepares a step, a person approves
// it, and only then does the next step start. It sends nothing, publishes nothing and moves no money.
// Cases are audit events, folded in order. The fold itself refuses a wrong step, so two clicks at once, a late event or a repeated
// one can never skip an approval. Events hold no name, phone, email or free text from a person.
import { AREAS } from './local.js';
import { CATALOG, priceLines } from './local-catalog.js';
import type { LocalState } from './local-desk.js';
import { BUDGET, PACKS, STEPS, pack, type BriefLine, type Pack, type PackId, type StepId } from './packs.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class FlowError extends Error { constructor(message: string, public status = 400) { super(message); } }
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new FlowError(message, status); }

export const FLOW_EVENTS = ['flow.start', 'flow.run', 'flow.draft', 'flow.fail', 'flow.ok', 'flow.back', 'flow.stop', 'flow.switch', 'flow.budget'] as const;
type Kind = (typeof FLOW_EVENTS)[number];
/** Why a draft went back. Fixed words, so nothing personal lands in a log that cannot be edited. */
export const REASONS = { fact: 'A fact is wrong', price: 'A price is wrong', tone: 'The tone is wrong', long: 'It is too long', missing: 'Something is missing' } as const;
export type Reason = keyof typeof REASONS;
export const MAX_FAILS = 3, RUN_MINUTES = 6, MAX_OPEN = 200;

export interface Draft { text: string; agentId: string; taskId: string; at: string }
export interface FlowCase {
  id: string; at: string; pack: PackId; sample: boolean; jobId: string | null; area: string; lines: BriefLine[];
  step: StepId | 'closed' | 'stopped'; stepAt: string; draft: Draft | null; back: Reason[]; fails: number; runAt: string | null; proof: string[];
  done: { step: StepId; by: string; at: string; how: 'draft' | 'self' }[];
}
export interface FlowState { cases: FlowCase[]; stopped: string[]; budgets: Partial<Record<PackId, number>>; taskPack: Record<string, PackId> }

const open = (c: FlowCase) => c.step !== 'closed' && c.step !== 'stopped';
const fresh = (step: FlowCase['step'], at: string): Partial<FlowCase> => ({ step, stepAt: at, draft: null, back: [], fails: 0, runAt: null });

/** Folds the event log, oldest first. */
export function computeFlow(events: AuditEvent[]): FlowState {
  const cases = new Map<string, FlowCase>(), jobs = new Set<string>();
  let stopped: string[] = [], budgets: FlowState['budgets'] = {}, taskPack: FlowState['taskPack'] = {};
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'flow.switch') { stopped = d.on ? stopped.filter((s) => s !== d.scope) : [...stopped.filter((s) => s !== d.scope), d.scope]; continue; }
    if (e.action === 'flow.budget') { budgets = { ...budgets, [d.pack]: d.usd }; continue; }
    if (e.action === 'flow.start') {
      if (cases.has(d.record.id) || (d.record.jobId && jobs.has(d.record.jobId))) continue; // one case for each job, however often it is asked for
      if (d.record.jobId) jobs.add(d.record.jobId);
      cases.set(d.record.id, { ...d.record, at: e.at, proof: [], done: [], ...fresh('enquiry', e.at) } as FlowCase); continue;
    }
    if (e.action === 'flow.run') taskPack = { ...taskPack, [d.taskId]: d.pack };
    const c = cases.get(d.id); if (!c || !open(c)) continue;
    if (e.action === 'flow.stop') { cases.set(c.id, { ...c, ...fresh('stopped', e.at) }); continue; }
    if (d.step !== c.step) continue; // the case has moved on
    const change = (x: Partial<FlowCase>) => cases.set(c.id, { ...c, ...x });
    if (e.action === 'flow.run') change({ runAt: e.at });
    else if (e.action === 'flow.draft') change({ draft: { text: d.text, agentId: d.agentId, taskId: d.taskId, at: e.at }, runAt: null });
    else if (e.action === 'flow.fail') change({ fails: c.fails + 1, runAt: null });
    else if (e.action === 'flow.back') { if (c.draft?.taskId === d.taskId) change({ draft: null, back: [...c.back, d.reason] }); }
    else if (e.action === 'flow.ok') {
      const p = pack(c.pack)!, proof: string[] = d.proof ?? [];
      if (d.how === 'draft' && c.draft?.taskId !== d.taskId) continue; // approved a draft that is no longer the current one
      if (c.step === 'deliver' && !p.proof.every((x) => proof.includes(x.id))) continue;
      const next = STEPS[STEPS.indexOf(c.step as StepId) + 1] ?? 'closed';
      change({ ...fresh(next, e.at), proof: c.step === 'deliver' ? proof : c.proof, done: [...c.done, { step: c.step as StepId, by: e.actor, at: e.at, how: d.how }] });
    }
  }
  return { cases: [...cases.values()], stopped, budgets, taskPack };
}
export const loadFlow = async (store: Store, home: string): Promise<FlowState> => computeFlow(await store.listAuditByActions(home, [...FLOW_EVENTS]));

// ---------- stop switches and budgets ----------

/** True when the owner has stopped every agent in this workspace. Every agent run checks it before each model call. */
export async function agentsStopped(store: Store, orgId: string): Promise<boolean> {
  const last = (await store.listAuditByActions(orgId, ['flow.switch'])).filter((e) => e.detail.scope === 'all').pop();
  return last?.detail.on === false;
}
export const budgetOf = (s: FlowState, p: Pack): number => s.budgets[p.id] ?? p.budgetUsd;
/** AI cost this calendar month (UTC) for each pack, from the recorded model usage. */
export async function packSpend(store: Store, home: string, s: FlowState, now = new Date()): Promise<Partial<Record<PackId, number>>> {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const spend: Partial<Record<PackId, number>> = {};
  for (const e of await store.listAuditByActions(home, ['model.usage'], month)) {
    const p = e.taskId ? s.taskPack[e.taskId] : undefined;
    if (p) spend[p] = (spend[p] ?? 0) + Number(e.detail.costUsd ?? 0);
  }
  return spend;
}
/** Why agents may not work on this pack now, or null. */
export function packBlocked(s: FlowState, p: Pack, spentUsd: number): string | null {
  if (s.stopped.includes('all')) return 'All agents are stopped';
  if (s.stopped.includes(p.id)) return `Agents are stopped for ${p.name}`;
  if (spentUsd >= budgetOf(s, p)) return `${p.name} has used its AI budget for this month`;
  return null;
}

// ---------- what a person, or the engine, may do ----------

type Input = Record<string, unknown>;
export interface FlowWho { label: string }
const write = (store: Store, home: string, actor: string, action: Kind, detail: Input, taskId: string | null = null) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor, action, taskId, detail });
function at(s: FlowState, b: Input): FlowCase & { step: StepId } {
  const c = s.cases.find((x) => x.id === b.id); need(c, 'That case was not found', 404);
  need(open(c), 'This case is already finished', 409); need(b.step === c.step, 'This case has moved on. Please look again.', 409);
  return c as FlowCase & { step: StepId };
}

/** Starts a case from a real job, or a made-up one to try the workflow. */
export async function startCase(store: Store, home: string, who: FlowWho, b: Input, local: LocalState): Promise<FlowCase> {
  const s = await loadFlow(store, home);
  if (b.jobId) {
    const j = local.jobs.find((x) => x.id === b.jobId); need(j, 'That job was not found', 404);
    const have = s.cases.find((c) => c.jobId === j.id); if (have) return have;
    const p = pack(j.biz)!; need(!p.locked, p.locked ?? '', 409); need(j.stage !== 'done' && j.stage !== 'stopped', 'That job is already finished', 409);
    return begin(store, home, who, s, { id: newId(), pack: p.id, sample: false, jobId: j.id, area: j.area, lines: j.lines ?? [] });
  }
  const p = pack(b.pack); need(p, 'Pick a service');
  const area = AREAS.find((a) => a === b.area); need(area, 'Pick an area');
  const asked = b.lines ?? [{ id: CATALOG[p.id][0].id, qty: 1 }];
  const lines = priceLines(p.id, asked); need(lines, 'Pick items from the catalogue');
  return begin(store, home, who, s, { id: newId(), pack: p.id, sample: true, jobId: null, area, lines });
}
async function begin(store: Store, home: string, who: FlowWho, s: FlowState, record: Pick<FlowCase, 'id' | 'pack' | 'sample' | 'jobId' | 'area' | 'lines'>): Promise<FlowCase> {
  need(s.cases.filter(open).length < MAX_OPEN, 'Too many open cases. Finish or stop some first.', 409);
  await write(store, home, who.label, 'flow.start', { record, summary: `${pack(record.pack)!.name}: case started` });
  const now = await loadFlow(store, home);
  return now.cases.find((c) => c.id === record.id || (record.jobId !== null && c.jobId === record.jobId))!;
}

/** Runs the step's agent. `run` is given the agent and the goal, and returns the finished text or throws. */
export async function prepareStep(store: Store, home: string, who: FlowWho, b: Input, run: (agentId: string, started: (taskId: string) => Promise<void>, c: FlowCase & { step: StepId }, p: Pack) => Promise<{ taskId: string; text: string }>): Promise<void> {
  const s = await loadFlow(store, home), c = at(s, b), p = pack(c.pack)!;
  need(c.fails < MAX_FAILS, 'The agent failed three times. Please do this step yourself.', 409);
  need(!c.draft, 'There is already a draft to check', 409);
  need(!c.runAt || Date.now() - Date.parse(c.runAt) > RUN_MINUTES * 60_000, 'The agent is already working on this', 409);
  const why = packBlocked(s, p, (await packSpend(store, home, s))[p.id] ?? 0); need(!why, why ?? '', 409);
  const agentId = p.steps[c.step].role;
  try {
    const { taskId, text } = await run(agentId, (id) => write(store, home, who.label, 'flow.run', { id: c.id, step: c.step, pack: p.id, taskId: id, summary: `${p.name}: agent started on ${c.step}` }, id), c, p);
    need(text.trim(), 'The agent wrote nothing');
    await write(store, home, agentId, 'flow.draft', { id: c.id, step: c.step, taskId, agentId, text: text.trim().slice(0, 4_000), summary: `${p.name}: draft ready for ${c.step}` }, taskId);
  } catch (e) {
    await write(store, home, agentId, 'flow.fail', { id: c.id, step: c.step, summary: `${p.name}: draft failed for ${c.step}` });
    console.error('flow prepare failed', c.id, c.step, e);
    throw new FlowError('The agent could not finish this draft. Try again, or do the step yourself.', 502);
  }
}

const ACTS: Record<string, (x: { store: Store; home: string; who: FlowWho; b: Input; s: FlowState; local: LocalState }) => Promise<void>> = {
  /** A person accepts the draft they saw, or says they did the step themselves. This is the only way forward. */
  async approve({ store, home, who, b, s, local }) {
    const c = at(s, b), p = pack(c.pack)!, self = b.how === 'self';
    need(self || (c.draft && b.taskId === c.draft.taskId), 'The draft has changed. Please read it again.', 409);
    const proof = Array.isArray(b.proof) ? p.proof.filter((x) => (b.proof as unknown[]).includes(x.id)).map((x) => x.id) : [];
    if (c.jobId) {
      const j = local.jobs.find((x) => x.id === c.jobId); need(j && j.stage !== 'stopped', 'The customer’s job was stopped', 409);
      need(c.step !== 'pay' || (j.paid && !j.refunded), 'The payment has not arrived yet', 409);
    }
    need(c.step !== 'deliver' || proof.length === p.proof.length, 'Tick every proof first. Work cannot close without it.');
    await write(store, home, who.label, 'flow.ok', { id: c.id, step: c.step, how: self ? 'self' : 'draft', ...(self ? {} : { taskId: c.draft!.taskId }), ...(c.step === 'deliver' ? { proof } : {}), summary: `${p.name}: ${c.step} approved` });
  },
  async back({ store, home, who, b, s }) {
    const c = at(s, b); need(c.draft && b.taskId === c.draft.taskId, 'The draft has changed. Please read it again.', 409);
    need(Object.prototype.hasOwnProperty.call(REASONS, String(b.reason)), 'Pick what is wrong');
    await write(store, home, who.label, 'flow.back', { id: c.id, step: c.step, taskId: c.draft.taskId, reason: b.reason, summary: `${pack(c.pack)!.name}: draft sent back` });
  },
  async stop({ store, home, who, b, s }) {
    const c = s.cases.find((x) => x.id === b.id); need(c && open(c), 'That case was not found', 404);
    await write(store, home, who.label, 'flow.stop', { id: c.id, summary: `${pack(c.pack)!.name}: case stopped` });
  },
  async switch({ store, home, who, b }) {
    need(b.scope === 'all' || pack(b.scope), 'Pick a service'); need(typeof b.on === 'boolean', 'Say on or off');
    await write(store, home, who.label, 'flow.switch', { scope: b.scope, on: b.on, summary: `Agents ${b.on ? 'started' : 'stopped'}: ${b.scope === 'all' ? 'everything' : pack(b.scope)!.name}` });
  },
  async budget({ store, home, who, b }) {
    const p = pack(b.pack), usd = Number(b.usd); need(p, 'Pick a service');
    need(Number.isInteger(usd) && usd >= BUDGET.min && usd <= BUDGET.max, `Pick a whole number from ${BUDGET.min} to ${BUDGET.max} dollars`);
    await write(store, home, who.label, 'flow.budget', { pack: p.id, usd, summary: `${p.name}: AI budget set to $${usd} a month` });
  },
};
export async function actFlow(store: Store, home: string, who: FlowWho, b: Input, local: LocalState): Promise<void> {
  const name = String(b.action); need(Object.prototype.hasOwnProperty.call(ACTS, name), 'Unknown action');
  await ACTS[name]({ store, home, who, b, s: await loadFlow(store, home), local });
}

// ---------- what the owner sees ----------

const HOUR_MS = 3_600_000;
export const isLate = (c: FlowCase, now = Date.now()): boolean => open(c) && now - Date.parse(c.stepAt) > pack(c.pack)!.steps[c.step as StepId].hours * HOUR_MS;
export async function viewFlow(store: Store, home: string, local: LocalState, now = new Date()) {
  const s = await loadFlow(store, home), spend = await packSpend(store, home, s, now), linked = new Set(s.cases.map((c) => c.jobId));
  const working = (c: FlowCase) => Boolean(c.runAt) && now.getTime() - Date.parse(c.runAt!) <= RUN_MINUTES * 60_000;
  const cases = s.cases.map((c) => ({ ...c, late: isLate(c, now.getTime()), working: working(c), byHand: c.fails >= MAX_FAILS, paid: Boolean(local.jobs.find((j) => j.id === c.jobId)?.paid) }));
  return {
    cases: cases.filter(open).sort((a, b) => Number(b.late) - Number(a.late) || a.stepAt.localeCompare(b.stepAt)), finished: cases.filter((c) => !open(c)).reverse().slice(0, 30),
    jobs: local.jobs.filter((j) => !linked.has(j.id) && j.stage !== 'done' && j.stage !== 'stopped' && !pack(j.biz)!.locked).map(({ id, biz, area, at: when }) => ({ id, biz, area, at: when })),
    allStopped: s.stopped.includes('all'),
    packs: PACKS.map((p) => { const used = spend[p.id] ?? 0, budget = budgetOf(s, p); return { id: p.id, name: p.name, locked: p.locked, stopped: s.stopped.includes(p.id), budget, used: Math.round(used * 1e4) / 1e4, warn: used >= budget * BUDGET.warn, blocked: packBlocked(s, p, used), proof: p.proof }; }),
  };
}
export type FlowView = Awaited<ReturnType<typeof viewFlow>>;
/** Late cases for the morning briefing. */
export async function lateCases(store: Store, home: string, now = new Date()): Promise<string[]> {
  return (await loadFlow(store, home)).cases.filter((c) => isLate(c, now.getTime())).map((c) => `Late: ${pack(c.pack)!.name}${c.sample ? ' (practice case)' : ''}, ${c.step}, ${c.area}`);
}
