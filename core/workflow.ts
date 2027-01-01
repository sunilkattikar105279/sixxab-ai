// The workflow engine (docs/workflow.md): takes one customer case through seven steps. An agent prepares a step, a person approves
// it, and only then does the next step start. It sends nothing, publishes nothing and moves no money.
// Cases are audit events, folded in order. The fold itself refuses a wrong step, so two clicks at once, a late event or a repeated
// one can never skip an approval. Events hold no customer name, phone, email or message.
// The only words a person types are a business's own item names.
import { BILL_EVENTS, RATES, computeBills, indiaDay, loadBills, payState, viewBills } from './bills.js';
import { AREAS, type BusinessId } from './local.js';
import { CATALOG, MAX_LINES, priceLines } from './local-catalog.js';
import type { LocalState } from './local-desk.js';
import { OWN_TEAM } from './local-desk.js';
import { BUDGET, DRAFT_LANGS, PACKS, pack, type BriefLine, type DraftLang, type Pack, type PackId, type Proof, type StepId } from './packs.js';
import { SMB_KINDS, smbId } from './smb-packs.js';
import { STAFF_EVENTS, loadStaff, viewStaff } from './staff.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class FlowError extends Error { constructor(message: string, public status = 400) { super(message); } }
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new FlowError(message, status); }

export const FLOW_EVENTS = ['flow.start', 'flow.run', 'flow.draft', 'flow.fail', 'flow.ok', 'flow.back', 'flow.stop', 'flow.switch', 'flow.budget', 'flow.items', 'flow.join', 'flow.pilot', 'flow.ai'] as const;
type Kind = (typeof FLOW_EVENTS)[number];
/** Why a draft went back. Fixed words, so nothing personal lands in a log that cannot be edited. */
export const REASONS = { fact: 'A fact is wrong', price: 'A price is wrong', tone: 'The tone is wrong', long: 'It is too long', missing: 'Something is missing' } as const;
export type Reason = keyof typeof REASONS;
export const MAX_FAILS = 3, RUN_MINUTES = 6, MAX_OPEN = 200;
/** Cost guards: agents working at once in a workspace, what each is assumed to cost until its real cost is known, and changes a business may make in a day. */
export const MAX_LIVE = 2, RESERVE_USD = 0.1, DAY_LIMIT = 300, JOINS_A_DAY = 5;

export interface Draft { text: string; agentId: string; taskId: string; at: string; lang: DraftLang }
/** How the AI works in one workspace: whether it drafts the next step by itself once a person approves the last, and the language it writes in. */
export interface AiSetting { auto: boolean; lang: DraftLang }
export interface FlowCase {
  /** `no` is the case number a person uses to match it with their own notes. */
  id: string; no: number; at: string; pack: PackId; sample: boolean; jobId: string | null; area: string; lines: BriefLine[];
  /** The day the work is for, when the owner set one, and how many months what was sold runs. */
  on?: string; months?: number;
  /** The membership case this one renews. Starting it closes that one, so the two can never come apart. */
  from?: string;
  step: StepId | 'closed' | 'stopped'; stepAt: string; draft: Draft | null; back: Reason[]; fails: number; runAt: string | null; /** The one task allowed to write this step's draft. */ runTask: string | null; proof: string[];
  done: { step: StepId; by: string; at: string; how: 'draft' | 'self' }[];
}
/** `hsn` is the HSN or SAC code and `rate` the GST rate; only a GST-registered business needs them. */
export interface Item { id: string; name: string; price: number | null; hsn?: string; rate?: number; /** How many months a membership or contract runs, so its renewal is planned. */ months?: number }
/** A small business that asked to join, as SIXXAB's own log knows it: no name or email, only its workspace and a short code. */
export interface Member { orgId: string; code: string; pack: PackId; area: string; at: string; on: boolean }
export interface FlowState { ai: AiSetting; items: Item[]; joined: { pack: PackId; area: string } | null; members: Member[]; cases: FlowCase[]; stopped: string[]; budgets: Partial<Record<PackId, number>>; taskPack: Record<string, PackId> }

/** What a person must tick before a step can close. A small business is paid directly, so its owner confirms the money arrived,
 *  or, when an invoice has money due or an advance is held (`state`), that the rest comes later. */
export const ticksFor = (p: Pack, step: StepId, state: 'due' | 'part' | 'none' = 'none'): Proof[] => (step === 'deliver' ? p.proof : step === 'pay' && p.kind === 'business' ? [state === 'due' ? { id: 'credit', label: 'The customer will pay later. It is on the invoice' } : state === 'part' ? { id: 'part', label: 'I have the advance. The rest comes later' } : { id: 'money', label: 'I have received the payment' }] : []);
export const memberCode = (orgId: string) => orgId.replace(/-/g, '').slice(0, 8).toUpperCase();
export const TERMS: readonly number[] = [1, 3, 6, 12], RENEW_DAYS = 7;
/** The same day some months on, or the last day of a shorter month. */
export const addMonths = (day: string, n: number): string => { const [y, m, d] = day.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)); return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(d, last.getUTCDate()))).toISOString().slice(0, 10); };
/** The day a membership ends: its months, counted from the day it was paid for. */
export const renewsOn = (c: FlowCase): string | null => { const paid = c.done.find((d) => d.step === 'pay'); return c.months && paid ? addMonths(indiaDay(paid.at), c.months) : null; };
const open = (c: FlowCase) => c.step !== 'closed' && c.step !== 'stopped';
/** A pack's steps. What runs for some months always ends with the renewal step. */
export const flowOf = (c: Pick<FlowCase, 'pack' | 'months'>): readonly StepId[] => { const f = pack(c.pack)?.flow ?? []; return c.months && !f.includes('repeat') ? [...f, 'repeat'] : f; };
const fresh = (step: FlowCase['step'], at: string): Partial<FlowCase> => ({ step, stepAt: at, draft: null, back: [], fails: 0, runAt: null, runTask: null });
const live = (c: FlowCase, now: number) => c.runAt !== null && now - Date.parse(c.runAt) <= RUN_MINUTES * 60_000;

/** Folds the event log, oldest first. */
export function computeFlow(events: AuditEvent[]): FlowState {
  const cases = new Map<string, FlowCase>(), jobs = new Set<string>(), members = new Map<string, Member>();
  let items: Item[] = [], joined: FlowState['joined'] = null, ai: AiSetting = { auto: true, lang: 'en' };
  let stopped: string[] = [], budgets: FlowState['budgets'] = {}, taskPack: FlowState['taskPack'] = {};
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'flow.switch') { stopped = d.on ? stopped.filter((s) => s !== d.scope) : [...stopped.filter((s) => s !== d.scope), d.scope]; continue; }
    if (e.action === 'flow.budget') { budgets = { ...budgets, [d.pack]: d.usd }; continue; }
    if (e.action === 'flow.ai') { ai = { auto: d.auto, lang: d.lang }; continue; }
    if (e.action === 'flow.items') { items = d.items; continue; }
    if (e.action === 'flow.join') { if (d.orgId) members.set(d.orgId, { orgId: d.orgId, code: memberCode(d.orgId), pack: d.pack, area: d.area, at: e.at, on: members.get(d.orgId)?.on ?? false }); else joined = { pack: d.pack, area: d.area }; continue; }
    if (e.action === 'flow.pilot') { const m = members.get(d.orgId); if (m) members.set(d.orgId, { ...m, on: d.on }); continue; }
    if (e.action === 'flow.start') {
      if (cases.has(d.record.id) || (d.record.jobId && jobs.has(d.record.jobId))) continue; // one case for each job, however often it is asked for
      if (d.record.jobId) jobs.add(d.record.jobId);
      if (d.record.from) {
        const old = cases.get(d.record.from); if (old?.step !== 'repeat') continue; // renewed already, or stopped
        cases.set(old.id, { ...old, ...fresh('closed', e.at), done: [...old.done, { step: 'repeat', by: e.actor, at: e.at, how: 'self' }] } as FlowCase);
      }
      cases.set(d.record.id, { ...d.record, no: cases.size + 1, at: e.at, proof: [], done: [], ...fresh(pack(d.record.pack)?.flow[0] ?? 'enquiry', e.at) } as FlowCase); continue;
    }
    if (e.action === 'flow.run') taskPack = { ...taskPack, [d.taskId]: d.pack };
    const c = cases.get(d.id); if (!c || !open(c)) continue;
    if (e.action === 'flow.stop') { cases.set(c.id, { ...c, ...fresh('stopped', e.at) }); continue; }
    if (d.step !== c.step) continue; // the case has moved on
    const change = (x: Partial<FlowCase>) => cases.set(c.id, { ...c, ...x });
    if (e.action === 'flow.run') { if (!c.draft && !live(c, Date.parse(e.at)) && [...cases.values()].filter((x) => live(x, Date.parse(e.at))).length < MAX_LIVE) change({ runAt: e.at, runTask: d.taskId }); } // the first claim wins; the rest never reach the model
    else if (e.action === 'flow.draft') { if (c.runTask === d.taskId) change({ draft: { text: d.text, agentId: d.agentId, taskId: d.taskId, at: e.at, lang: d.lang ?? 'en' }, runAt: null }); }
    else if (e.action === 'flow.fail') { if (!d.taskId || c.runTask === d.taskId) change({ fails: c.fails + 1, runAt: null, runTask: null }); }
    else if (e.action === 'flow.back') { if (c.draft?.taskId === d.taskId) change({ draft: null, back: [...c.back, d.reason] }); }
    else if (e.action === 'flow.ok') {
      const p = pack(c.pack)!, proof: string[] = d.proof ?? [];
      if (d.how === 'draft' && c.draft?.taskId !== d.taskId) continue; // approved a draft that is no longer the current one
      if (!(['none', 'due', 'part'] as const).some((x) => ticksFor(p, c.step as StepId, x).every((k) => proof.includes(k.id)))) continue;
      const flow = flowOf(c), next = flow[flow.indexOf(c.step as StepId) + 1] ?? 'closed';
      change({ ...fresh(next, e.at), proof: c.step === 'deliver' ? proof : c.proof, done: [...c.done, { step: c.step as StepId, by: e.actor, at: e.at, how: d.how }] });
    }
  }
  return { ai, items, joined, members: [...members.values()], cases: [...cases.values()], stopped, budgets, taskPack };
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
/** A small business has one budget for everything it runs, so changing its kind of business does not start a new one. */
export const spentOn = (spend: Partial<Record<PackId, number>>, p: Pack): number => (p.kind === 'business' ? Object.values(spend).reduce((n: number, x) => n + (x ?? 0), 0) : spend[p.id] ?? 0);
/** Why agents may not work on this pack now, or null. An agent at work counts as a reserved cost. */
export function packBlocked(s: FlowState, p: Pack, spend: Partial<Record<PackId, number>>, now = Date.now()): string | null {
  const working = s.cases.filter((c) => live(c, now) && (p.kind === 'business' || c.pack === p.id)).length;
  const spentUsd = spentOn(spend, p) + working * RESERVE_USD;
  if (s.stopped.includes('all')) return 'All agents are stopped';
  if (s.stopped.includes(p.id)) return `Agents are stopped for ${p.name}`;
  if (spentUsd >= budgetOf(s, p)) return `${p.name} has used its AI budget for this month`;
  return null;
}

// ---------- what a person, or the engine, may do ----------

type Input = Record<string, unknown>;
/** `business` is a small business in its own workspace: `on` says SIXXAB let it into the pilot, `live` that real cases are allowed yet. */
export interface FlowWho { label: string; business?: { on: boolean; live: boolean } }
const mine = (who: FlowWho, p: Pack) => (who.business ? p.kind === 'business' : p.kind === 'homsaya');
const write = (store: Store, home: string, actor: string, action: Kind, detail: Input, taskId: string | null = null) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor, action, taskId, detail });
function at(s: FlowState, b: Input): FlowCase & { step: StepId } {
  const c = s.cases.find((x) => x.id === b.id); need(c, 'That case was not found', 404);
  need(open(c), 'This case is already finished', 409); need(b.step === c.step, 'This case has moved on. Please look again.', 409);
  return c as FlowCase & { step: StepId };
}

const BUSY = 'The agents are busy. Try again in a minute.';
/** Starts a case from a real job, or a made-up one to try the workflow. */
export async function startCase(store: Store, home: string, who: FlowWho, b: Input, local: LocalState): Promise<FlowCase> {
  const s = await loadFlow(store, home);
  if (b.jobId) {
    const j = local.jobs.find((x) => x.id === b.jobId); need(j, 'That job was not found', 404);
    const have = s.cases.find((c) => c.jobId === j.id); if (have) return have;
    const p = pack(j.biz)!; need(!p.locked, p.locked ?? '', 409); need(j.stage !== 'done' && j.stage !== 'stopped', 'That job is already finished', 409);
    return begin(store, home, who, s, { id: newId(), pack: p.id, sample: false, jobId: j.id, area: j.area, lines: j.lines ?? [] });
  }
  if (who.business) {
    const p = pack(s.joined?.pack); need(p && s.joined, 'Choose your kind of business first', 409); need(who.business.on, 'Your workspace is not switched on yet', 409);
    need(b.sample === true || who.business.live, 'Only practice cases are open until our launch checks are done', 409);
    const asked = Array.isArray(b.lines) ? b.lines as Input[] : [{ item: b.item ?? s.items[0]?.id, qty: b.qty ?? 1 }]; need(asked.length >= 1 && asked.length <= MAX_LINES, `Pick 1 to ${MAX_LINES} items`);
    const picked = asked.map((l) => { const item = s.items.find((i) => i.id === l?.item), qty = Number(l?.qty); need(item, 'Add a price list first, then pick an item'); need(Number.isInteger(qty) && qty >= 1 && qty <= 10_000, 'Add how many'); return { item, qty }; });
    need(new Set(picked.map((l) => l.item.id)).size === picked.length, 'Each item can be added once. Change how many instead');
    const day = b.on === undefined || b.on === '' ? undefined : String(b.on), today = indiaDay(Date.now()); need(day === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && day >= today && day <= addMonths(today, 24)), 'Pick a day from today, within two years');
    const terms = [...new Set(picked.flatMap((l) => l.item.months ?? []))]; need(terms.length <= 1, 'Items that run for different lengths need a case each');
    const months = terms[0], from = typeof b.from === 'string' ? s.cases.find((c) => c.id === b.from && c.step === 'repeat')?.id : undefined;
    return begin(store, home, who, s, { id: newId(), pack: p.id, sample: b.sample === true, jobId: null, area: s.joined.area, lines: picked.map(({ item, qty }) => ({ id: item.id, name: item.name, price: item.price, qty })), ...(day ? { on: day } : {}), ...(months ? { months } : {}), ...(from ? { from } : {}) });
  }
  const p = pack(b.pack); need(p && mine(who, p), 'Pick a service');
  const area = AREAS.find((a) => a === b.area); need(area, 'Pick an area');
  const lines = priceLines(p.id as BusinessId, b.lines ?? [{ id: CATALOG[p.id as BusinessId][0].id, qty: 1 }]); need(lines, 'Pick items from the catalogue');
  return begin(store, home, who, s, { id: newId(), pack: p.id, sample: true, jobId: null, area, lines });
}
async function begin(store: Store, home: string, who: FlowWho, s: FlowState, record: Pick<FlowCase, 'id' | 'pack' | 'sample' | 'jobId' | 'area' | 'lines' | 'on' | 'months' | 'from'>): Promise<FlowCase> {
  need(s.cases.filter(open).length < MAX_OPEN, 'Too many open cases. Finish or stop some first.', 409);
  await write(store, home, who.label, 'flow.start', { record, summary: `${pack(record.pack)!.name}: case started` });
  const now = await loadFlow(store, home);
  const made = now.cases.find((c) => c.id === record.id || (record.jobId !== null && c.jobId === record.jobId)); need(made, 'This was already renewed', 409); return made;
}

/** Runs the step's agent. `run` is given the agent and the goal, and returns the finished text or throws. */
export async function prepareStep(store: Store, home: string, who: FlowWho, b: Input, settleMs: number, run: (agentId: string, started: (taskId: string) => Promise<void>, c: FlowCase & { step: StepId }, p: Pack, lang: DraftLang) => Promise<{ taskId: string; text: string }>): Promise<void> {
  const s = await loadFlow(store, home), c = at(s, b), p = pack(c.pack)!;
  need(!who.business || who.business.on, 'Your workspace is not switched on yet', 409);
  need(b.auto !== true || wantsDraft(s, c), 'The AI does not draft this step by itself', 409);
  need(c.fails < MAX_FAILS, 'The agent failed three times. Please do this step yourself.', 409);
  need(!c.draft, 'There is already a draft to check', 409);
  need(!live(c, Date.now()), 'The agent is already working on this', 409);
  need(s.cases.filter((x) => live(x, Date.now())).length < MAX_LIVE, BUSY, 409);
  const why = packBlocked(s, p, await packSpend(store, home, s)); need(!why, why ?? '', 409);
  const agentId = p.steps[c.step].role; let claimed = '';
  /** Claims the step, then looks again: of many requests sent at once, only the one whose claim stands goes on to use the model. */
  const claim = async (id: string) => {
    await write(store, home, who.label, 'flow.run', { id: c.id, step: c.step, pack: p.id, taskId: id, summary: `${p.name}: agent started on ${c.step}` }, id);
    if (settleMs) await new Promise((r) => setTimeout(r, settleMs)); // lets claims written in the same moment arrive
    need((await loadFlow(store, home)).cases.find((x) => x.id === c.id)?.runTask === id, BUSY, 409); claimed = id;
  };
  try {
    const { taskId, text } = await run(agentId, claim, c, p, s.ai.lang);
    need(text.trim(), 'The agent wrote nothing');
    await write(store, home, agentId, 'flow.draft', { id: c.id, step: c.step, taskId, agentId, text: text.trim().slice(0, 4_000), lang: s.ai.lang, summary: `${p.name}: draft ready for ${c.step}` }, taskId);
  } catch (e) {
    if (e instanceof FlowError && !claimed) throw e;
    await write(store, home, agentId, 'flow.fail', { id: c.id, step: c.step, taskId: claimed, summary: `${p.name}: draft failed for ${c.step}` });
    console.error('flow prepare failed', c.id, c.step, e);
    throw new FlowError('The agent could not finish this draft. Try again, or do the step yourself.', 502);
  }
}

const ACTS: Record<string, (x: { store: Store; home: string; who: FlowWho; b: Input; s: FlowState; local: LocalState }) => Promise<void>> = {
  /** A person accepts the draft they saw, or says they did the step themselves. This is the only way forward. */
  async approve({ store, home, who, b, s, local }) {
    const c = at(s, b), p = pack(c.pack)!, self = b.how === 'self';
    need(self || (c.draft && b.taskId === c.draft.taskId), 'The draft has changed. Please read it again.', 409);
    const due = payState(await loadBills(store, home), c.id), asks = ticksFor(p, c.step, due), proof = Array.isArray(b.proof) ? asks.filter((x) => (b.proof as unknown[]).includes(x.id)).map((x) => x.id) : [];
    if (c.jobId) {
      const j = local.jobs.find((x) => x.id === c.jobId); need(j && j.stage !== 'stopped', 'The customer’s job was stopped', 409);
      need(c.step !== 'pay' || (j.paid && !j.refunded), 'The payment has not arrived yet', 409);
    }
    need(proof.length === asks.length, c.step === 'pay' ? (due === 'part' ? 'Tick that the rest comes later' : due === 'due' ? 'The invoice still has money due. Note the payment there, or tick that it will be paid later' : 'Tick the box once the payment has arrived') : 'Tick every proof first. Work cannot close without it.');
    await write(store, home, who.label, 'flow.ok', { id: c.id, step: c.step, how: self ? 'self' : 'draft', ...(self ? {} : { taskId: c.draft!.taskId }), ...(asks.length ? { proof } : {}), summary: `${p.name}: ${c.step} approved` });
  },
  /** The customer renewed: closes this case and opens the next one at today's prices. Items sold once are not sold again. */
  async renew({ store, home, who, b, s, local }) {
    const c = at(s, b); need(who.business && c.step === 'repeat' && c.months, 'Only a membership can be renewed here', 409);
    const lines = c.lines.flatMap((l) => { const i = s.items.find((x) => x.name === l.name && x.months); return i ? [{ item: i.id, qty: l.qty }] : []; }); need(lines.length, 'This membership is no longer in your price list', 409);
    await startCase(store, home, who, { lines, sample: c.sample, from: c.id }, local);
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
    const p = pack(b.scope); need(b.scope === 'all' || (p && mine(who, p)), 'Pick a service'); need(typeof b.on === 'boolean', 'Say on or off');
    await write(store, home, who.label, 'flow.switch', { scope: b.scope, on: b.on, summary: `Agents ${b.on ? 'started' : 'stopped'}: ${b.scope === 'all' ? 'everything' : pack(b.scope)!.name}` });
  },
  /** Turns automatic drafts on or off, and sets the language of the next drafts. Approval stays with a person either way. */
  async ai({ store, home, who, b, s }) {
    need(typeof b.auto === 'boolean', 'Say on or off'); const lang = DRAFT_LANGS.find((l) => l === b.lang); need(lang, 'Pick a language');
    if (s.ai.auto === b.auto && s.ai.lang === lang) return;
    await write(store, home, who.label, 'flow.ai', { auto: b.auto, lang, summary: `AI drafts: ${b.auto ? 'automatic' : 'on request'}, ${lang}` });
  },
  async budget({ store, home, who, b }) {
    const p = pack(b.pack), usd = Number(b.usd); need(!who.business, 'SIXXAB sets this limit', 403); need(p && mine(who, p), 'Pick a service');
    need(Number.isInteger(usd) && usd >= BUDGET.min && usd <= BUDGET.max, `Pick a whole number from ${BUDGET.min} to ${BUDGET.max} dollars`);
    await write(store, home, who.label, 'flow.budget', { pack: p.id, usd, summary: `${p.name}: AI budget set to $${usd} a month` });
  },
  /** A small business saves its own price list. Agents may quote only from it. */
  async items({ store, home, who, b, s }) {
    need(who.business && s.joined, 'Choose your kind of business first', 409); need(Array.isArray(b.items) && b.items.length >= 1 && b.items.length <= MAX_ITEMS, `Add 1 to ${MAX_ITEMS} items`);
    const items = (b.items as Input[]).map((x, i): Item => {
      const name = String(x?.name ?? '').replace(/\s+/g, ' ').trim(), blank = x?.price === null || x?.price === undefined || x?.price === '', price = blank ? null : Number(x.price);
      need(name.length >= 2 && name.length <= 60, 'Each item needs a name of 2 to 60 letters'); need(!/@|(?:\d[ -]?){7}/.test(name), 'Leave phone numbers and emails out of item names'); need(price === null || (Number.isInteger(price) && price >= 0 && price <= 10_000_000), `Check the price of ${name}`);
      const hsn = String(x.hsn ?? '').replace(/\s/g, ''), rate = x.rate === null || x.rate === undefined || x.rate === '' ? undefined : Number(x.rate);
      need(!hsn || /^(\d{4}|\d{6}|\d{8})$/.test(hsn), `The HSN or SAC code of ${name} needs 4, 6 or 8 digits`); need(rate === undefined || (RATES as readonly number[]).includes(rate), `Pick a GST rate for ${name}`);
      const months = x.months === null || x.months === undefined || x.months === '' ? undefined : Number(x.months); need(months === undefined || TERMS.includes(months), `Pick how long ${name} runs`);
      return { id: `i${i + 1}`, name, price, ...(months ? { months } : {}), ...(hsn ? { hsn } : {}), ...(rate === undefined ? {} : { rate }) };
    });
    need(new Set(items.map((x) => x.name.toLowerCase())).size === items.length, 'Two items have the same name');
    await write(store, home, who.label, 'flow.items', { items, summary: `Price list saved: ${items.length} items` });
  },
  /** SIXXAB lets a small business into the pilot, or pauses it. Its AI is paid for by SIXXAB, so nobody is let in by themselves. */
  async pilot({ store, home, who, b, s }) {
    need(!who.business, 'You cannot do that', 403); const m = s.members.find((x) => x.orgId === b.orgId); need(m, 'That business was not found', 404); need(typeof b.on === 'boolean', 'Say on or off');
    const note = { orgId: m.orgId, on: b.on, summary: `Pilot ${b.on ? 'on' : 'paused'} for ${m.code}` };
    await write(store, m.orgId, 'SIXXAB', 'flow.pilot', note); await write(store, home, who.label, 'flow.pilot', note);
  },
};
export const MAX_ITEMS = 30;
/** A signed-in business asks to join: noted in its own workspace, and in SIXXAB's as a code only. Asking again changes its details. */
export async function joinPilot(store: Store, home: string, orgId: string, who: FlowWho, b: Input): Promise<void> {
  const p = pack(b.pack), area = AREAS.find((a) => a === b.area); need(p?.kind === 'business', 'Pick your kind of business'); need(area, 'Pick an area');
  const s = await loadFlow(store, orgId); need(!s.cases.some(open) || s.joined?.pack === p.id, 'Finish your open cases before changing the kind of business', 409);
  if (s.joined?.pack === p.id && s.joined.area === area) return;
  need((await store.listAuditByActions(orgId, ['flow.join'], dayAgo())).length < JOINS_A_DAY, 'You have changed this many times today. Try again tomorrow.', 429);
  await write(store, orgId, who.label, 'flow.join', { pack: p.id, area, summary: `Joined as ${p.name}` });
  const first = !s.joined, kindChanged = s.joined?.pack !== p.id;
  if (!s.items.length) await write(store, orgId, who.label, 'flow.items', { items: SMB_KINDS.find((k) => smbId(k.id) === p.id)!.sample.map(([name, price, months], i) => ({ id: `i${i + 1}`, name, price, ...(months ? { months } : {}) })), summary: 'Started with a sample price list' });
  if (first || kindChanged) await write(store, home, `Business ${memberCode(orgId)}`, 'flow.join', { orgId, pack: p.id, area, summary: `${p.name} in ${area} asked to join` });
}
const dayAgo = () => new Date(Date.now() - 86_400_000).toISOString();
/** Read from the business's own log, where only SIXXAB writes this. */
export const pilotOn = async (store: Store, orgId: string): Promise<boolean> => (await store.listAuditByActions(orgId, ['flow.pilot'])).at(-1)?.detail.on === true;
/** A workspace may not fill its log: every change by a small business counts towards a daily limit. */
export async function dayLimit(store: Store, orgId: string): Promise<void> {
  need((await store.listAuditByActions(orgId, [...FLOW_EVENTS, ...BILL_EVENTS, ...STAFF_EVENTS], dayAgo())).length < DAY_LIMIT, 'You have reached today’s limit. Try again tomorrow.', 429);
}
export async function actFlow(store: Store, home: string, who: FlowWho, b: Input, local: LocalState): Promise<void> {
  const name = String(b.action); need(Object.prototype.hasOwnProperty.call(ACTS, name), 'Unknown action');
  await ACTS[name]({ store, home, who, b, s: await loadFlow(store, home), local });
}

// ---------- what the owner sees ----------

const HOUR_MS = 3_600_000;
const endOf = (day: string) => Date.parse(`${day}T23:59:59+05:30`);
/** When the step should be finished: on the day the work is for, a week before a membership ends, or after the pack's hours. */
export const dueAt = (c: FlowCase): number => {
  const ends = c.step === 'repeat' ? renewsOn(c) : null; if (ends) return endOf(ends) - RENEW_DAYS * 86_400_000;
  const hours = Date.parse(c.stepAt) + pack(c.pack)!.steps[c.step as StepId].hours * HOUR_MS; if (!c.on) return hours;
  return c.step === 'deliver' ? Math.max(endOf(c.on), Date.parse(c.stepAt)) : c.step === 'review' ? Math.max(hours, endOf(c.on)) : Math.min(hours, endOf(c.on));
};
export const isLate = (c: FlowCase, now = Date.now()): boolean => open(c) && now > dueAt(c);
/** May the AI draft this step without being asked? Not after a failure or two rejected drafts, and not weeks before a renewal is due. */
const DAY = 86_400_000, MAX_SENT_BACK = 2;
export const wantsDraft = (s: Pick<FlowState, 'ai'>, c: FlowCase, now = Date.now()): boolean => s.ai.auto && open(c) && !c.draft && !live(c, now) && c.fails === 0 && c.back.length <= MAX_SENT_BACK && !pack(c.pack)!.locked && (c.step !== 'repeat' || dueAt(c) - now <= DAY);
/** What the morning run prepares: real cases late or due within a day, the most pressing first. */
export const morningQueue = (s: FlowState, now = Date.now(), most = 10): FlowCase[] => s.cases.filter((c) => !c.sample && wantsDraft(s, c, now) && dueAt(c) - now <= DAY).sort((a, b) => dueAt(a) - dueAt(b)).slice(0, most);
const NO_BILLS = computeBills([]);
export async function viewFlow(store: Store, home: string, local: LocalState, now = new Date(), business?: { on: boolean; live: boolean; code: string }) {
  const s = await loadFlow(store, home), spend = await packSpend(store, home, s, now), bills = business ? await loadBills(store, home) : NO_BILLS, linked = new Set(s.cases.map((c) => c.jobId));
  const shown = PACKS.filter((p) => (business ? p.id === s.joined?.pack : p.kind === 'homsaya')), cases = s.cases.map((c) => ({ ...c, needs: open(c) ? ticksFor(pack(c.pack)!, c.step as StepId, payState(bills, c.id)) : [], late: isLate(c, now.getTime()), working: live(c, now.getTime()), flow: flowOf(c), renews: renewsOn(c), byHand: c.fails >= MAX_FAILS, auto: wantsDraft(s, c, now.getTime()), paid: Boolean(local.jobs.find((j) => j.id === c.jobId)?.paid) }));
  return {
    ai: s.ai, today: indiaDay(now.getTime()), business: business ?? null, staff: business ? viewStaff(await loadStaff(store, home), indiaDay(now.getTime())) : null, bills: business ? viewBills(bills, s.cases, indiaDay(now.getTime())) : null, joined: s.joined, items: s.items, members: business ? [] : [...s.members].reverse(),
    cases: cases.filter(open).sort((a, b) => Number(b.late) - Number(a.late) || a.stepAt.localeCompare(b.stepAt)), finished: cases.filter((c) => !open(c)).reverse().slice(0, 30),
    jobs: local.jobs.filter((j) => (!j.on || OWN_TEAM.includes(j.biz)) && !linked.has(j.id) && j.stage !== 'done' && j.stage !== 'stopped' && !pack(j.biz)!.locked).map(({ id, biz, area, at: when }) => ({ id, biz, area, at: when })),
    allStopped: s.stopped.includes('all'),
    packs: shown.map((p) => { const used = spentOn(spend, p), budget = budgetOf(s, p); return { id: p.id, name: p.name, locked: p.locked, stopped: s.stopped.includes(p.id), budget, used: Math.round(used * 1e4) / 1e4, warn: used >= budget * BUDGET.warn, blocked: packBlocked(s, p, spend, now.getTime()) }; }),
  };
}
export type FlowView = Awaited<ReturnType<typeof viewFlow>>;
/** Late cases for the morning briefing. */
export async function lateCases(store: Store, home: string, now = new Date()): Promise<string[]> {
  return (await loadFlow(store, home)).cases.filter((c) => isLate(c, now.getTime())).map((c) => `Late: ${pack(c.pack)!.name}${c.sample ? ' (practice case)' : ''}, ${c.step}, ${c.area}`);
}
