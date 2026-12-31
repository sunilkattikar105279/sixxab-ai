// The SIXXAB Local portal (sixxab.ai/local/desk): jobs customers ask for, the partners who do them, and SIXXAB's own board.
// Records are audit events in the network home org, like SIXXAB Agri. audit_log is append-only, so a job holds no name, phone,
// email or free text: contact details go to the erasable sector table and the job keeps only that row's id. No money moves here.
import { AREAS, BUSINESSES, SLOTS, STAGES, business, type BusinessId, type Stage } from './local.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class LocalError extends Error { constructor(message: string, public status = 400) { super(message); } }
export const LOCAL_EVENTS = ['local.open', 'local.job', 'local.stage', 'local.assign', 'local.partner', 'local.partner_status'] as const;
type Kind = (typeof LOCAL_EVENTS)[number];
export interface LocalWho { userId: string; label: string; admin: boolean }
export interface Job { id: string; at: string; userId: string; biz: BusinessId; area: string; size: number; slot: string; ref: string; stage: Stage | 'stopped'; partnerId: string | null; quote: number | null; parent?: boolean }
export interface Partner { id: string; at: string; userId: string; biz: BusinessId; area: string; people: number; ref: string; status: 'pending' | 'approved' | 'declined' }
export interface LocalState { open: BusinessId[]; jobs: Job[]; partners: Partner[] }
type Input = Record<string, unknown>;

/** Work our own team or agents do, so it needs no outside partner. */
const OWN_TEAM: readonly BusinessId[] = ['career', 'frontdesk', 'office', 'factory'];
const LIMITS = { perUserDay: 10, perDay: 300 }, DAY_MS = 86_400_000;
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new LocalError(message, status); }
const pick = <T extends string>(v: unknown, from: readonly T[], message: string): T => { const x = from.find((k) => k === v); need(x, message); return x; };
const whole = (v: unknown, min: number, max: number, message: string): number => { const n = Number(v); need(v !== '' && v != null && Number.isInteger(n) && n >= min && n <= max, message); return n; };

/** Folds the event log, oldest first. */
export function computeLocal(events: AuditEvent[]): LocalState {
  let open: BusinessId[] = [];
  const jobs = new Map<string, Job>(), partners = new Map<string, Partner>();
  const change = (id: string, x: Partial<Job>) => { const j = jobs.get(id); if (j && j.stage !== 'done' && j.stage !== 'stopped') jobs.set(id, { ...j, ...x }); }; // a closed job stays closed, whatever arrives late
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'local.open') open = d.open ? [...open.filter((b) => b !== d.biz), d.biz] : open.filter((b) => b !== d.biz);
    else if (e.action === 'local.job') jobs.set(d.record.id, { ...d.record, at: e.at, stage: 'new', partnerId: null, quote: null });
    else if (e.action === 'local.stage') change(d.id, { stage: d.stage, ...(d.quote == null ? {} : { quote: d.quote }) });
    else if (e.action === 'local.assign') change(d.id, { partnerId: d.partnerId });
    else if (e.action === 'local.partner') partners.set(d.record.id, { ...d.record, at: e.at, status: 'pending' });
    else if (e.action === 'local.partner_status') { const p = partners.get(d.id); if (p) partners.set(d.id, { ...p, status: d.status }); }
  }
  return { open, jobs: [...jobs.values()], partners: [...partners.values()] };
}
export const loadLocal = async (store: Store, home: string): Promise<LocalState> => computeLocal(await store.listAuditByActions(home, [...LOCAL_EVENTS]));

/** Refuses a request before any contact detail is saved: the business must be switched on and allowed here at all. */
export function checkAsk(s: LocalState, b: Input): { biz: BusinessId; area: string } {
  const x = business(b.biz); need(x, 'Pick a service');
  need(!x.closed, x.closed ?? '', 409);
  need(s.open.includes(x.id), `${x.name} is not open yet. Please check back soon.`, 409);
  need(x.buyer !== 'parent' || b.action === 'partner' || b.parent === true, 'A parent or guardian must send this request');
  return { biz: x.id, area: pick(b.area, AREAS, 'Pick your area') };
}
/** Everything wrong with a job or a partner offer, found before the contact details are saved. */
export function checkRequest(s: LocalState, who: LocalWho, b: Input) {
  const base = checkAsk(s, b), mine = [...s.jobs, ...s.partners], recent = mine.filter((r) => Date.now() - Date.parse(r.at) < DAY_MS);
  if (recent.length >= LIMITS.perDay || recent.filter((r) => r.userId === who.userId).length >= LIMITS.perUserDay) throw new LocalError('That is a lot for one day. Please try again tomorrow.', 429);
  if (b.action === 'job') return { ...base, size: whole(b.size, 1, 100_000, 'Check the size of the job'), slot: pick(b.slot, SLOTS, 'Pick a time'), ...(b.parent === true ? { parent: true } : {}) };
  need(!s.partners.some((p) => p.userId === who.userId && p.biz === base.biz && p.status !== 'declined'), 'You have already offered this service');
  return { ...base, people: whole(b.people, 1, 5_000, 'Check the number of people') };
}

interface Ctx { write: (action: Kind, detail: Input) => Promise<void>; who: LocalWho; b: Input; s: LocalState }
const jobOf = ({ s, b }: Ctx): Job => { const j = s.jobs.find((x) => x.id === b.id); need(j, 'That job was not found', 404); return j; };
const running = (j: Job) => need(j.stage !== 'done' && j.stage !== 'stopped', 'This job is already closed');
const isPartner = (s: LocalState, who: LocalWho, j: Job) => s.partners.some((p) => p.id === j.partnerId && p.userId === who.userId && p.status === 'approved');

const ANYONE: Record<string, (x: Ctx) => Promise<void>> = {
  /** The customer, or SIXXAB, may stop a job that is still open. */
  async stop(x) {
    const j = jobOf(x); need(x.who.admin || j.userId === x.who.userId, 'That job was not found', 404); running(j);
    await x.write('local.stage', { id: j.id, stage: 'stopped', summary: 'Stopped a job' });
  },
  /** The partner doing the work may only say it is finished. */
  async finish(x) {
    const j = jobOf(x); need(isPartner(x.s, x.who, j), 'That job was not found', 404); need(j.stage === 'active', 'Only a running job can be finished');
    await x.write('local.stage', { id: j.id, stage: 'done', summary: 'Partner finished a job' });
  },
};
const ADMIN: Record<string, (x: Ctx) => Promise<void>> = {
  async open({ write, b }) {
    const x = business(b.biz); need(x, 'Pick a service'); need(typeof b.open === 'boolean', 'Say open or closed');
    need(!(b.open && x.closed), x.closed ?? '', 409);
    await write('local.open', { biz: x.id, open: b.open, summary: `${x.name}: ${b.open ? 'open' : 'closed'}` });
  },
  async stage(x) {
    const j = jobOf(x); running(j);
    const next = STAGES[STAGES.indexOf(j.stage as Stage) + 1]; need(x.b.stage === next, `The next step is: ${next}`);
    const quote = next === 'quoted' ? whole(x.b.quote, 1, 10_000_000, 'Add the quoted amount in rupees') : null;
    need(next !== 'active' || OWN_TEAM.includes(j.biz) || x.s.partners.some((p) => p.id === j.partnerId && p.status === 'approved'), 'Choose an approved partner to do the work first');
    await x.write('local.stage', { id: j.id, stage: next, quote, summary: `Job moved to ${next}` });
  },
  async assign(x) {
    const j = jobOf(x); running(j);
    const p = x.s.partners.find((k) => k.id === x.b.partnerId && k.status === 'approved' && k.biz === j.biz); need(p, 'Pick an approved partner for this service');
    await x.write('local.assign', { id: j.id, partnerId: p.id, summary: 'Chose who does a job' });
  },
  async partner_review({ write, b, s }) {
    const p = s.partners.find((k) => k.id === b.id); need(p, 'That partner was not found', 404);
    await write('local.partner_status', { id: p.id, status: pick(b.status, ['approved', 'declined'] as const, 'Pick approve or decline'), summary: 'Reviewed a partner' });
  },
};
const writer = (store: Store, home: string, who: LocalWho): Ctx['write'] => (action, detail) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor: who.admin ? who.label : `Local member ${who.userId.slice(0, 8)}`, action, taskId: null, detail });
/** Saves a checked job or partner offer. `ref` is the id of the erasable contact row. */
export async function saveRequest(store: Store, home: string, who: LocalWho, kind: 'job' | 'partner', record: ReturnType<typeof checkRequest>, ref: string): Promise<void> {
  await writer(store, home, who)(kind === 'job' ? 'local.job' : 'local.partner', { record: { id: newId(), userId: who.userId, ref, ...record }, summary: kind === 'job' ? 'Asked for a service' : 'Offered to be a partner' });
}
export async function actLocal(store: Store, home: string, who: LocalWho, b: Input): Promise<void> {
  const name = String(b.action), has = (o: object) => Object.prototype.hasOwnProperty.call(o, name);
  need(has(ANYONE) || (has(ADMIN) && who.admin), 'You cannot do that', 403);
  await (has(ANYONE) ? ANYONE : ADMIN)[name]({ write: writer(store, home, who), who, b, s: await loadLocal(store, home) });
}

/** What one person may see: a customer their own jobs, a partner the jobs given to them, SIXXAB everything. */
export function viewLocal(s: LocalState, who: LocalWho | null) {
  const services = BUSINESSES.map((b) => ({ id: b.id, open: s.open.includes(b.id), closed: b.closed ?? null }));
  if (!who) return { services, admin: false, jobs: [], work: [], offers: [], board: null };
  const mine = <T extends { userId: string }>(a: T[]) => a.filter((x) => x.userId === who.userId).reverse();
  const plain = ({ ref: _ref, userId: _user, ...j }: Job) => j;
  return { services, admin: who.admin, label: who.label, jobs: mine(s.jobs).map(plain), work: s.jobs.filter((j) => isPartner(s, who, j)).reverse().map(plain), offers: mine(s.partners).map(({ ref: _ref, userId: _user, ...p }) => p),
    board: who.admin ? { jobs: [...s.jobs].reverse(), partners: [...s.partners].reverse() } : null };
}
export type LocalView = ReturnType<typeof viewLocal>;
