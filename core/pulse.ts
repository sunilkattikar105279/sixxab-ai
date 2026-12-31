// The live business dashboard (admin only): one view of the customer journey, sales and marketing, and business
// workflows across the five SIXXAB properties, with four color-coded trackers on each (customer, business, finance,
// workflow). Pure: it takes what the server already read and returns numbers and signs. Nothing here guesses a figure.
// Where a property has no data source yet, its sign says "No data source" and says what would give it one.
import type { AuditEvent } from './types.js';
import { BUSINESS_LINES, businessLineOf, PLANNED_SECTOR_LINES, type BusinessLine } from './business-line.js';
import type { NetworkState } from './network.js';
import type { LeagueState } from './league.js';
import type { ApptState } from './appointments.js';
import type { PaySetup } from './payments.js';
import { SECTORS, sectorOfAction } from './sectors.js';

export const DAY = 86_400_000;
export const PULSE_DAYS = 14;

export const TRACKERS = ['customer', 'business', 'finance', 'workflow'] as const;
export type Tracker = (typeof TRACKERS)[number];
export const TRACKER_LABEL: Record<Tracker, string> = { customer: 'Customer', business: 'Business', finance: 'Finance', workflow: 'Workflow' };

/** good = moving, warn = waiting on you, bad = something failed, quiet = nothing in 7 days, none = no data source yet. */
export type SignState = 'good' | 'warn' | 'bad' | 'quiet' | 'none';
export interface Sign { state: SignState; value: string; detail: string }

export const PROPERTIES = [
  { id: 'platform', name: 'SIXXAB AI platform', site: 'sixxab.ai', lines: ['SIXXAB AI', 'SIXXAB CxO', 'SIXXAB Automation', 'SIXXAB Relaunch', 'SIXXAB Modernize', 'SIXXAB Workforce', 'Other'] as BusinessLine[] },
  { id: 'brands', name: 'SIXXAB Brands', site: 'brands.sixxab.ai', lines: ['SIXXAB Brands', 'SIXXAB Investing'] as BusinessLine[] },
  { id: 'money', name: 'SIXXAB Money', site: 'money.sixxab.com', lines: ['SIXXAB Money', 'SIXXAB Money Algo'] as BusinessLine[] },
  { id: 'school', name: 'SIXXAB School', site: 'school.sixxab.com', lines: ['SIXXAB School'] as BusinessLine[] },
  { id: 'library', name: 'SIXXAB Library and sunilkattikar.com', site: 'library.sixxab.com', lines: ['SIXXAB Library', 'Sunil Kattikar'] as BusinessLine[] },
  { id: 'sectors', name: 'SIXXAB sector platforms', site: 'sixxab.ai/estates and more', lines: [...SECTORS.map((x) => x.line), 'SIXXAB Local', ...PLANNED_SECTOR_LINES] as BusinessLine[] },
] as const;
export type PropertyId = (typeof PROPERTIES)[number]['id'];

export const JOURNEY = ['Prospects', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Paying'] as const;
const REACH: Record<string, number> = { lead: 0, contacted: 1, qualified: 2, proposal: 3, won: 4 };

/** CRM events read with only the fields the dashboard needs (a few MB for 20,000 leads, not the whole CRM). */
export interface SlimCrmEvent { action: string; at: string; id?: string | null; niche?: string | null; value?: number | string | null; contactId?: string | null; stage?: string | null }

/** The Money app's own database, counted (null when it isn't connected to this dashboard). */
export interface MoneyStats { members: number; newMembers7: number; founding: number; joinRequests: number; waiting: number; joined: number; briefs7: number }

export interface PulseTask { status: string; createdAt: string; updatedAt: string }

/** The CRM as the dashboard needs it: stage counts per business line, and the contacts added or changed lately. */
export interface PulseCrm {
  source: 'table' | 'events';
  total: number;
  openValue: number;
  /** Stage counts per business line (lead, contacted, qualified, proposal, won, lost). */
  lines: Record<string, Record<string, number>>;
  /** Contacts added or changed in the last 14 days: their line, when added, and when last changed. */
  recent: { line: string; createdAt: number; movedAt: number }[];
}

export interface PulseInput {
  now: number;
  crm: PulseCrm;
  /** Light events across every business (payments, posts, brands, appointments, network, support…), any order. */
  events: AuditEvent[];
  network: NetworkState | null;
  league: LeagueState | null;
  appt: ApptState | null;
  tasks: PulseTask[];
  approvalsPending: number;
  workspaces: number;
  pay: PaySetup;
  money: MoneyStats | null;
}

export interface Funnel { stages: (number | null)[]; lost: number; note: string }
export interface PropertyView {
  id: PropertyId; name: string; site: string; note: string;
  signs: Record<Tracker, Sign>;
  kpis: { label: string; value: string; tracker: Tracker }[];
  journey: Funnel;
  newProspects: number[];
}
export interface FeedItem { at: string; tracker: Tracker; property: PropertyId; text: string }
export interface Money { usd: number; inr: number }
export interface PulseView {
  generatedAt: string;
  days: string[];
  properties: PropertyView[];
  journeyAll: Funnel;
  sales: {
    openDeals: number; openValue: number; wonDeals: number; newProspects7: number;
    posts: { sent7: number; scheduled: number; drafted: number; failed7: number };
    leadForms7: number; leadForms30: number;
    appts: { qualified: number; booked: number; showed: number; noShow: number; clients: number; spendMonth: number } | null;
  };
  workflows: {
    approvalsPending: number;
    tasks: { running: number; waiting: number; done24: number; failed24: number };
    autopilot7: number;
    cxo: { applied: number; active: number; openRequests: number; staffed: number; offersWaiting: number; payoutsWaiting: number } | null;
    brandOrders: Record<string, number>;
    school: { enrolled: number; waitingPayment: number; waitingResult: number; passed: number } | null;
    moneyJoin: { waiting: number; joined: number; total: number } | null;
    supportOpen: number;
  };
  finance: {
    providers: { name: string; state: 'live' | 'test' | 'off'; note: string }[];
    live: Money; test: { count: number } & Money;
    byProperty: Record<PropertyId, Money>;
    brandStoreSales: number; adSpendMonth: number | null;
    cxo: { gmvUsd: number; takeUsd: number; paidUsd: number } | null;
    schoolFeesRecorded: Money;
  };
  activity: { day: string; counts: Record<Tracker, number> }[];
  feed: FeedItem[];
  /** Leads per sector platform, in core/sectors.ts order: total in the CRM, open deals, and requests recorded on the platform this week. */
  sectors: { id: string; line: string; name: string; stage: string; prospects: number; open: number; activity7: number }[];
  /** Leads in every CRM business line (core/business-line.ts), for the Home cards of lines with no card of their own here. */
  lineLeads: Record<string, { prospects: number; open: number }>;
  sources: { name: string; state: 'live' | 'partial' | 'none'; note: string }[];
}

// ---------- helpers ----------

const num = (v: unknown): number => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,$₹\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const ms = (iso: string | null | undefined): number => { const t = Date.parse(String(iso ?? '')); return Number.isFinite(t) ? t : 0; };
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const fmt = (n: number) => n.toLocaleString('en-US');
export function moneyText(m: Money): string {
  const parts = [m.usd ? `$${fmt(Math.round(m.usd))}` : '', m.inr ? `₹${fmt(Math.round(m.inr))}` : ''].filter(Boolean);
  return parts.length ? parts.join(' + ') : '$0';
}
const addMoney = (m: Money, amount: number, currency: unknown) => { if (String(currency ?? 'USD').toUpperCase() === 'INR') m.inr += amount; else m.usd += amount; };
const zeroMoney = (): Money => ({ usd: 0, inr: 0 });
export const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Which tracker an event belongs to, for the activity chart and the feed. */
export function trackerOf(action: string): Tracker {
  if (/\.(payment|subscription|checkout)$|^revenue\.|^invoice\.|^appt\.(paid|spend)$|^network\.(payout|milestone_paid|school_paid)|^brands\.order$|^billing\./.test(action)) return 'finance';
  if (/^(lead\.captured|org\.created|brands\.signup|appt\.(qualified|booked|outcome|cancelled)|network\.(member|school_enroll)|support\.ticket|crm\.)/.test(action)) return 'customer';
  if (/^(post\.|creative\.|marketing\.|adbrief\.|brands\.(store|milestone)|network\.(request|match|school_cohort))/.test(action)) return 'business';
  return 'workflow';
}

/** Which property an event is about. Brands, Money and School events say so in their name; the rest is the platform. */
export function propertyOf(action: string): PropertyId {
  if (action.startsWith('brands.') || action.startsWith('brandstart.')) return 'brands';
  if (action.startsWith('network.school_')) return 'school';
  if (sectorOfAction(action)) return 'sectors';
  return 'platform';
}

// ---------- the CRM, slim ----------

interface SlimContact { line: BusinessLine; stage: string; value: number; createdAt: number; movedAt: number }

export function slimContacts(events: SlimCrmEvent[]): SlimContact[] {
  const map = new Map<string, SlimContact>();
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  for (const e of sorted) {
    if (e.action === 'crm.contact' && e.id) {
      const prev = map.get(e.id);
      map.set(e.id, { line: businessLineOf(e.niche), stage: prev?.stage ?? 'lead', value: num(e.value), createdAt: prev?.createdAt ?? ms(e.at), movedAt: prev?.movedAt ?? 0 });
    } else if (e.action === 'crm.stage' && e.contactId && map.has(e.contactId) && e.stage) {
      const c = map.get(e.contactId)!;
      map.set(e.contactId, { ...c, stage: e.stage, movedAt: ms(e.at) });
    } else if (e.action === 'crm.removed' && e.contactId) map.delete(e.contactId);
  }
  return [...map.values()];
}

/** The dashboard's CRM picture from the slim event read (used until the CRM table is there). */
export function crmFromEvents(events: SlimCrmEvent[], now: number): PulseCrm {
  const contacts = slimContacts(events);
  const lines: PulseCrm['lines'] = {};
  for (const c of contacts) { const l = (lines[c.line] ??= {}); l[c.stage] = (l[c.stage] ?? 0) + 1; }
  const since = now - PULSE_DAYS * DAY;
  return {
    source: 'events', total: contacts.length,
    openValue: contacts.filter((c) => REACH[c.stage] !== undefined && c.stage !== 'won').reduce((a, c) => a + c.value, 0),
    lines, recent: contacts.filter((c) => Math.max(c.createdAt, c.movedAt) >= since).map((c) => ({ line: c.line, createdAt: c.createdAt, movedAt: c.movedAt })),
  };
}

type Counts = Record<string, number>;
const sumCounts = (list: Counts[]): Counts => { const o: Counts = {}; for (const c of list) for (const [k, v] of Object.entries(c)) o[k] = (o[k] ?? 0) + v; return o; };
const openOf = (c: Counts) => (c.lead ?? 0) + (c.contacted ?? 0) + (c.qualified ?? 0) + (c.proposal ?? 0);
const totalOf = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);

function funnelOf(c: Counts, paying: number | null, note: string): Funnel {
  const at = (from: number) => Object.entries(REACH).filter(([, r]) => r >= from).reduce((a, [st]) => a + (c[st] ?? 0), 0);
  const lost = c.lost ?? 0;
  return { stages: [at(0) + lost, at(1), at(2), at(3), at(4), paying], lost, note };
}

// ---------- the dashboard ----------

export function computePulse(input: PulseInput): PulseView {
  const { now } = input;
  const since7 = now - 7 * DAY;
  const since24 = now - DAY;
  const days = Array.from({ length: PULSE_DAYS }, (_, i) => dayKey(now - (PULSE_DAYS - 1 - i) * DAY));
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  const monthKey = new Date(now).toISOString().slice(0, 7);
  const events = [...input.events].sort((a, b) => a.at.localeCompare(b.at));
  const recent = (e: { at: string }, since = since7) => ms(e.at) >= since;

  // CRM per property
  const crm = input.crm;
  const linesOf = (p: PropertyId) => PROPERTIES.find((x) => x.id === p)!.lines as readonly string[];
  const countsOf = (p: PropertyId): Counts => sumCounts(linesOf(p).map((l) => crm.lines[l] ?? {}));
  const recentOf = (p: PropertyId) => crm.recent.filter((r) => linesOf(p).includes(r.line));
  const newPerDay = (list: PulseCrm['recent']) => { const a = days.map(() => 0); for (const c of list) { const i = dayIndex.get(dayKey(c.createdAt)); if (i !== undefined) a[i] += 1; } return a; };
  const allCounts = sumCounts(Object.values(crm.lines));

  // Payments: live money and test runs, per property
  const live = zeroMoney();
  const test = { count: 0, ...zeroMoney() };
  const byProperty = Object.fromEntries(PROPERTIES.map((p) => [p.id, zeroMoney()])) as Record<PropertyId, Money>;
  const payingOrgs: Record<PropertyId, Set<string>> = { platform: new Set(), brands: new Set(), money: new Set(), school: new Set(), library: new Set(), sectors: new Set() };
  for (const e of events) {
    if (e.action !== 'marketing.payment' && e.action !== 'brands.payment') continue;
    const amount = num(e.detail.amount);
    const p: PropertyId = e.action === 'brands.payment' ? 'brands' : 'platform';
    if (e.detail.mode === 'live') { addMoney(live, amount, e.detail.currency); addMoney(byProperty[p], amount, e.detail.currency); payingOrgs[p].add(e.orgId); }
    else { test.count += 1; addMoney(test, amount, e.detail.currency); }
  }
  const appt = input.appt;
  if (appt) for (const pmt of appt.payments) { addMoney(live, pmt.amount, appt.funnel?.currency ?? 'USD'); addMoney(byProperty.platform, pmt.amount, appt.funnel?.currency ?? 'USD'); }
  const apptPayers = appt ? new Set(appt.payments.map((x) => x.contactId)).size : 0;

  // Posts
  const posts = new Map<string, { status: string; at: number }>();
  for (const e of events) {
    if (!e.action.startsWith('post.')) continue;
    const id = String(e.detail.id ?? '');
    const st = e.action === 'post.drafted' ? 'drafted' : e.action === 'post.scheduled' ? 'scheduled' : e.action === 'post.unscheduled' ? 'drafted' : e.action === 'post.sent' ? 'sent' : e.action === 'post.failed' ? 'failed' : e.action === 'post.discarded' ? 'discarded' : posts.get(id)?.status ?? 'drafted';
    posts.set(id, { status: st, at: ms(e.at) });
  }
  const postList = [...posts.values()];
  const postStats = {
    sent7: postList.filter((p) => p.status === 'sent' && p.at >= since7).length,
    scheduled: postList.filter((p) => p.status === 'scheduled').length,
    drafted: postList.filter((p) => p.status === 'drafted').length,
    failed7: postList.filter((p) => p.status === 'failed' && p.at >= since7).length,
  };
  const leadForms7 = events.filter((e) => e.action === 'lead.captured' && recent(e)).length;
  const leadForms30 = events.filter((e) => e.action === 'lead.captured' && recent(e, now - 30 * DAY)).length;

  // Tasks and approvals
  const tasks = {
    running: input.tasks.filter((t) => t.status === 'running' || t.status === 'planned').length,
    waiting: input.tasks.filter((t) => t.status === 'awaiting_approval' || t.status === 'draft_for_human').length,
    done24: input.tasks.filter((t) => t.status === 'done' && ms(t.updatedAt) >= since24).length,
    failed24: input.tasks.filter((t) => t.status === 'failed' && ms(t.updatedAt) >= since24).length,
  };
  const autopilot7 = events.filter((e) => (e.action === 'autopilot.ran' || e.action === 'autofind.ran') && recent(e)).length;

  // Brands
  const brandFounders = new Set(events.filter((e) => e.action === 'brands.signup').map((e) => e.orgId));
  const brandFounders7 = new Set(events.filter((e) => e.action === 'brands.signup' && recent(e)).map((e) => e.orgId));
  const stores = new Set(events.filter((e) => e.action === 'brands.store.saved').map((e) => e.orgId));
  const firstSales = new Set(events.filter((e) => e.action === 'brands.milestone' && e.detail.milestone === 'first-sale').map((e) => e.orgId));
  const orders = new Map<string, { status: string; total: number }>();
  for (const e of events) {
    if (e.action === 'brands.order') orders.set(`${e.orgId}:${String(e.detail.orderId ?? '')}`, { status: 'new', total: num(e.detail.total) });
    if (e.action === 'brands.order.status') { const k = `${e.orgId}:${String(e.detail.orderId ?? '')}`; const o = orders.get(k); if (o) orders.set(k, { ...o, status: String(e.detail.status ?? o.status) }); }
  }
  const brandOrders: Record<string, number> = {};
  let brandStoreSales = 0;
  for (const o of orders.values()) { brandOrders[o.status] = (brandOrders[o.status] ?? 0) + 1; if (o.status !== 'cancelled') brandStoreSales += o.total; }
  const brandOrdersOpen = [...orders.values()].filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
  const brandActivity7 = events.filter((e) => propertyOf(e.action) === 'brands' && recent(e)).length;

  // CxO Network and School (both live in the network's home workspace)
  const net = input.network;
  const cxo = net ? {
    applied: net.members.filter((m) => m.status === 'applied').length,
    active: net.members.filter((m) => m.status === 'active').length,
    openRequests: net.requests.filter((r) => ['open', 'proposed', 'offered'].includes(r.status)).length,
    staffed: net.requests.filter((r) => ['staffed', 'active'].includes(r.status)).length,
    offersWaiting: net.offers.filter((o) => o.status === 'sent').length,
    payoutsWaiting: net.payouts.filter((p) => p.status === 'prepared' || p.status === 'approved').length,
  } : null;
  const enr = input.league?.enrollments ?? [];
  const school = input.league ? {
    enrolled: enr.filter((e) => e.status !== 'cancelled').length,
    waitingPayment: enr.filter((e) => e.status === 'enrolled' && e.cashDue > 0).length,
    waitingResult: enr.filter((e) => e.status === 'paid' || (e.status === 'enrolled' && e.cashDue <= 0)).length,
    passed: enr.filter((e) => e.status === 'passed').length,
  } : null;
  const schoolFees = zeroMoney();
  for (const e of enr) if (e.paidAt && e.status !== 'cancelled') addMoney(schoolFees, e.cashDue, e.currency);
  const schoolEnrolled7 = enr.filter((e) => ms(e.enrolledAt) >= since7).length;

  const supportOpen = (() => {
    const t = new Map<string, string>();
    for (const e of events) {
      const key = `${e.orgId}:${String((e.detail.ticket as { id?: string } | undefined)?.id ?? e.detail.ticketId ?? '')}`;
      if (e.action === 'support.ticket') t.set(key, 'open');
      if (e.action === 'support.status' && t.has(key)) t.set(key, String(e.detail.status ?? 'open'));
    }
    return [...t.values()].filter((s) => s !== 'closed' && s !== 'resolved' && s !== 'done').length;
  })();

  // Payments setup
  const providers = (['stripe', 'razorpay', 'paypal'] as const).map((k) => {
    const s = input.pay[k];
    return { name: k === 'stripe' ? 'Stripe (cards)' : k === 'razorpay' ? 'Razorpay (UPI, India)' : 'PayPal', state: s.connected ? (s.mode === 'live' ? 'live' as const : 'test' as const) : 'off' as const, note: s.note };
  });
  const anyLive = providers.some((p) => p.state === 'live');
  const payNote = anyLive ? '' : providers.some((p) => p.state === 'test') ? 'Payments are in test mode, so no real money moves yet.' : 'No payment provider is connected yet.';

  const money = input.money;
  const apptStats = appt ? {
    qualified: appt.quals.filter((q) => q.qualified).length,
    booked: appt.appts.filter((a) => a.status === 'booked').length,
    showed: appt.appts.filter((a) => a.outcome === 'showed').length,
    noShow: appt.appts.filter((a) => a.outcome === 'no-show').length,
    clients: Object.values(appt.clients).filter((c) => !c.churnedAt).length,
    spendMonth: num(appt.spend[monthKey]),
  } : null;

  // ---------- one card per property ----------
  const signOf = (good: boolean, warn: boolean, bad: boolean): SignState => (bad ? 'bad' : warn ? 'warn' : good ? 'good' : 'quiet');
  const crmSign = (p: PropertyId): Sign => {
    const c = countsOf(p);
    const fresh = recentOf(p).filter((r) => r.createdAt >= since7 || r.movedAt >= since7).length;
    return { state: fresh ? 'good' : 'quiet', value: plural(openOf(c), 'open deal'), detail: `${plural(c.won ?? 0, 'customer')} won, ${fresh} new or moved this week` };
  };
  const financeSign = (m: Money, testNote: string): Sign => ({
    state: m.usd || m.inr ? 'good' : anyLive ? 'quiet' : 'warn',
    value: `${moneyText(m)} live`,
    detail: m.usd || m.inr ? 'Real payments recorded.' : payNote || testNote,
  });

  const platformCounts = countsOf('platform');
  const brandsCounts = countsOf('brands');
  const moneyCounts = countsOf('money');
  const schoolCounts = countsOf('school');
  const libraryCounts = countsOf('library');

  const platform: PropertyView = {
    id: 'platform', name: 'SIXXAB AI platform', site: 'sixxab.ai', note: 'Includes the CxO Network on cxo.sixxab.com.',
    signs: {
      customer: crmSign('platform'),
      business: {
        state: signOf(postStats.sent7 + leadForms7 + (apptStats?.booked ?? 0) > 0, false, postStats.failed7 > 0),
        value: `${plural(postStats.sent7, 'post')} out this week`,
        detail: `${postStats.failed7 ? `${plural(postStats.failed7, 'post')} failed. ` : ''}${plural(postStats.scheduled, 'post')} scheduled, ${plural(leadForms7, 'lead form')} this week${apptStats ? `, ${plural(apptStats.booked, 'call')} booked` : ''}.`,
      },
      finance: financeSign(byProperty.platform, `${test.count} test payments so far.`),
      workflow: {
        state: signOf(tasks.done24 > 0 || autopilot7 > 0, input.approvalsPending > 0 || (cxo?.payoutsWaiting ?? 0) > 0 || (cxo?.applied ?? 0) > 0, tasks.failed24 > 0),
        value: plural(input.approvalsPending, 'approval') + ' waiting',
        detail: `${tasks.failed24 ? `${plural(tasks.failed24, 'agent task')} stopped today. ` : ''}${tasks.done24} agent tasks done today, ${tasks.running} running${cxo ? `. CxO: ${plural(cxo.applied, 'application')} to review, ${plural(cxo.payoutsWaiting, 'payout')} waiting` : ''}.`,
      },
    },
    kpis: [
      { label: 'Workspaces', value: fmt(input.workspaces), tracker: 'customer' },
      { label: 'Prospects in CRM', value: fmt(totalOf(platformCounts)), tracker: 'customer' },
      ...(cxo ? [{ label: 'CxO members active', value: fmt(cxo.active), tracker: 'customer' as Tracker }] : []),
      { label: 'Posts scheduled', value: fmt(postStats.scheduled), tracker: 'business' },
      { label: 'Test payments', value: fmt(test.count), tracker: 'finance' },
      { label: 'Agent tasks running', value: fmt(tasks.running), tracker: 'workflow' },
    ],
    journey: funnelOf(platformCounts, payingOrgs.platform.size + apptPayers, 'Paying counts businesses with a live marketing payment and appointment clients who paid.'),
    newProspects: newPerDay(recentOf('platform')),
  };

  const brands: PropertyView = {
    id: 'brands', name: 'SIXXAB Brands', site: 'brands.sixxab.ai', note: 'Brand founders sign up and run their own stores here.',
    signs: {
      customer: { state: brandFounders7.size || crmSign('brands').state === 'good' ? 'good' : 'quiet', value: `${plural(brandFounders.size, 'founder')}`, detail: `${brandFounders7.size} signed up this week. CRM: ${plural(openOf(brandsCounts), 'open deal')}.` },
      business: { state: brandActivity7 ? 'good' : 'quiet', value: `${plural(stores.size, 'store')} set up`, detail: `${plural(firstSales.size, 'founder')} marked a first sale.` },
      finance: { ...financeSign(byProperty.brands, ''), detail: `${byProperty.brands.usd || byProperty.brands.inr ? 'Real plan payments recorded.' : payNote || 'No plan payments yet.'} Founders' own store sales: ₹${fmt(brandStoreSales)}.` },
      workflow: { state: brandOrdersOpen ? 'warn' : orders.size ? 'good' : 'quiet', value: `${plural(brandOrdersOpen, 'order')} open`, detail: brandOrdersOpen ? 'Store orders the founders still have to confirm, ship or deliver.' : 'No store orders waiting.' },
    },
    kpis: [
      { label: 'Founders signed up', value: fmt(brandFounders.size), tracker: 'customer' },
      { label: 'Prospects in CRM', value: fmt(totalOf(brandsCounts)), tracker: 'customer' },
      { label: 'Stores set up', value: fmt(stores.size), tracker: 'business' },
      { label: 'Store orders', value: fmt(orders.size), tracker: 'workflow' },
    ],
    journey: funnelOf(brandsCounts, payingOrgs.brands.size, 'Paying counts brand founders with a live plan payment.'),
    newProspects: newPerDay(recentOf('brands')),
  };

  const moneyCard: PropertyView = {
    id: 'money', name: 'SIXXAB Money', site: 'money.sixxab.com', note: money ? 'Members and join requests come from the Money app\'s own database.' : 'The Money app has its own database, which isn\'t connected to this dashboard yet.',
    signs: {
      customer: money
        ? { state: money.newMembers7 ? 'good' : 'quiet', value: plural(money.members, 'member'), detail: `${money.newMembers7} joined this week, ${money.founding} founding members. CRM: ${plural(openOf(moneyCounts), 'open deal')}.` }
        : { ...crmSign('money'), detail: `${crmSign('money').detail}. Members aren't counted until the Money database is connected.` },
      business: money
        ? { state: money.briefs7 ? 'good' : 'quiet', value: `${plural(money.briefs7, 'daily brief')} this week`, detail: `${plural(money.joinRequests, 'join request')} in all.` }
        : { state: 'none', value: 'No data source', detail: 'Connect the Money database to count briefs and join requests.' },
      finance: { state: 'none', value: 'No payment source', detail: 'Money takes no payments yet (the founding offer is free).' },
      workflow: money
        ? { state: money.waiting ? 'warn' : 'good', value: `${plural(money.waiting, 'join request')} waiting`, detail: `${money.joined} joined from a request.` }
        : { state: 'none', value: 'No data source', detail: 'Connect the Money database to see join requests waiting.' },
    },
    kpis: [
      { label: 'Prospects in CRM', value: fmt(totalOf(moneyCounts)), tracker: 'customer' },
      ...(money ? [{ label: 'Members', value: fmt(money.members), tracker: 'customer' as Tracker }, { label: 'Join requests waiting', value: fmt(money.waiting), tracker: 'workflow' as Tracker }] : []),
    ],
    journey: funnelOf(moneyCounts, null, 'Money takes no payments yet, so Paying has no source.'),
    newProspects: newPerDay(recentOf('money')),
  };

  const schoolCard: PropertyView = {
    id: 'school', name: 'SIXXAB School', site: 'school.sixxab.com', note: 'Enrolments come from the CxO Academy. The school.sixxab.com assessment stays in each visitor\'s browser, so its sign-ups aren\'t counted.',
    signs: {
      customer: school ? { state: schoolEnrolled7 || crmSign('school').state === 'good' ? 'good' : 'quiet', value: plural(school.enrolled, 'enrolment'), detail: `${schoolEnrolled7} this week. CRM: ${plural(openOf(schoolCounts), 'open deal')}.` } : crmSign('school'),
      business: input.league ? { state: input.league.cohorts.some((c) => ms(c.at) >= since7) ? 'good' : 'quiet', value: plural(input.league.cohorts.length, 'cohort'), detail: 'Group cohorts sold to organizations.' } : { state: 'none', value: 'No data source', detail: 'The CxO Network workspace isn\'t set up yet.' },
      finance: input.league ? { state: schoolFees.usd || schoolFees.inr ? 'good' : 'quiet', value: `${moneyText(schoolFees)} fees`, detail: 'Course fees recorded by hand in CxO admin.' } : { state: 'none', value: 'No data source', detail: '' },
      workflow: school ? { state: school.waitingPayment + school.waitingResult ? 'warn' : school.enrolled ? 'good' : 'quiet', value: `${plural(school.waitingResult, 'result')} to record`, detail: `${plural(school.waitingPayment, 'fee')} not yet paid, ${school.passed} passed.` } : { state: 'none', value: 'No data source', detail: '' },
    },
    kpis: [
      { label: 'Prospects in CRM', value: fmt(totalOf(schoolCounts)), tracker: 'customer' },
      ...(school ? [{ label: 'Enrolments', value: fmt(school.enrolled), tracker: 'customer' as Tracker }, { label: 'Passed', value: fmt(school.passed), tracker: 'workflow' as Tracker }] : []),
    ],
    journey: funnelOf(schoolCounts, null, 'School fees are recorded by hand, so Paying has no CRM link yet.'),
    newProspects: newPerDay(recentOf('school')),
  };

  const none = (detail: string): Sign => ({ state: 'none', value: 'No data source', detail });
  const library: PropertyView = {
    id: 'library', name: 'SIXXAB Library and sunilkattikar.com', site: 'library.sixxab.com', note: 'Static sites with no server records: book sales and visits are stored nowhere this dashboard can read. Prospects come from the CRM lines SIXXAB Library and Sunil Kattikar.',
    signs: {
      customer: totalOf(libraryCounts) ? crmSign('library') : none('Turn on Vercel Web Analytics for the site, or send its forms to sixxab.ai, to count visitors and sign-ups.'),
      business: none('No posts or campaigns are recorded for the library yet.'),
      finance: none('Book sales aren\'t connected to any payment record yet.'),
      workflow: none('No workflows run for the library yet.'),
    },
    kpis: [{ label: 'Prospects in CRM', value: fmt(totalOf(libraryCounts)), tracker: 'customer' }],
    journey: funnelOf(libraryCounts, null, 'Book sales run on Payhip, so Paying has no CRM link yet.'),
    newProspects: newPerDay(recentOf('library')),
  };

  const sectorCounts = countsOf('sectors');
  const sectorEvents7 = events.filter((e) => propertyOf(e.action) === 'sectors' && recent(e));
  const sectorRows = SECTORS.map((x) => {
    const c = crm.lines[x.line] ?? {};
    return { id: x.id, line: x.line, name: x.name, stage: x.stage, prospects: totalOf(c), open: openOf(c), activity7: sectorEvents7.filter((e) => sectorOfAction(e.action)?.id === x.id).length };
  });
  const openSectors = SECTORS.filter((x) => x.stage === 'open').length;
  const sectorsCard: PropertyView = {
    id: 'sectors', name: 'SIXXAB sector platforms', site: 'sixxab.ai/estates and more', note: `${SECTORS.map((x) => x.name.replace('SIXXAB ', '')).join(', ')}. ${openSectors} open, the rest closed until their launch checks are done. Estates and Tech requests are counted; the others record nothing until their server routes are built.`,
    signs: {
      customer: crmSign('sectors'),
      business: { state: sectorEvents7.length ? 'good' : 'quiet', value: `${plural(sectorEvents7.length, 'request')} this week`, detail: 'Requests, listings, deals and briefs recorded on SIXXAB Estates and SIXXAB Tech.' },
      finance: none('No platform takes payments yet: fees are invoiced by hand after a deal closes.'),
      workflow: { state: openSectors ? 'good' : 'quiet', value: `${openSectors} of ${SECTORS.length} open`, detail: 'A platform opens only after its six launch checks and the owner\'s yes.' },
    },
    kpis: [
      { label: 'Prospects in CRM', value: fmt(totalOf(sectorCounts)), tracker: 'customer' },
      { label: 'Platforms open', value: `${openSectors} of ${SECTORS.length}`, tracker: 'workflow' },
      { label: 'Requests this week', value: fmt(sectorEvents7.length), tracker: 'business' },
    ],
    journey: funnelOf(sectorCounts, null, 'Sector fees are invoiced by hand, so Paying has no source yet.'),
    newProspects: newPerDay(recentOf('sectors')),
  };

  const properties = [platform, brands, moneyCard, schoolCard, library, sectorsCard];

  // Journey across everything
  const allJourney = funnelOf(allCounts, payingOrgs.platform.size + apptPayers + payingOrgs.brands.size, 'Across every line in the CRM. Paying counts live payments only.');

  // Activity per day, by tracker: CRM new prospects and stage moves count as customer activity.
  const activity = days.map((day) => ({ day, counts: { customer: 0, business: 0, finance: 0, workflow: 0 } as Record<Tracker, number> }));
  const bump = (t: number, tr: Tracker) => { const i = dayIndex.get(dayKey(t)); if (i !== undefined) activity[i].counts[tr] += 1; };
  for (const c of crm.recent) { bump(c.createdAt, 'customer'); if (c.movedAt && dayKey(c.movedAt) !== dayKey(c.createdAt)) bump(c.movedAt, 'customer'); }
  for (const e of events) bump(ms(e.at), trackerOf(e.action));
  for (const t of input.tasks) bump(ms(t.updatedAt), 'workflow');

  // Live feed: the newest events that carry a summary
  const feed: FeedItem[] = events.filter((e) => typeof e.detail.summary === 'string' && e.detail.summary)
    .slice(-30).reverse()
    .map((e) => ({ at: e.at, tracker: trackerOf(e.action), property: propertyOf(e.action), text: String(e.detail.summary).slice(0, 160) }));

  const sources: PulseView['sources'] = [
    { name: 'sixxab.ai CRM (every business line)', state: 'live', note: `${fmt(crm.total)} contacts${crm.source === 'table' ? ', from the CRM contacts table' : ''}.` },
    { name: 'Appointments, posts, lead forms, agent tasks, approvals', state: 'live', note: 'Read from the platform as they happen.' },
    { name: 'CxO Network and CxO Academy enrolments', state: net ? 'live' : 'none', note: net ? 'From the network\'s home workspace.' : 'The network has no home workspace yet.' },
    { name: 'SIXXAB Brands founders, stores and orders', state: 'live', note: 'Across every brand workspace.' },
    { name: 'Sector platforms (Estates, Tech, Health, Agri, Finserv, Bazaar, Campus)', state: 'partial', note: 'CRM leads for every line; Estates and Tech requests from the platform. Health desks use their own database, and the rest have no server records yet.' },
    { name: 'Payments', state: anyLive ? 'live' : 'partial', note: anyLive ? 'Live payments count as revenue; test payments are shown apart.' : payNote },
    { name: 'Money app members and join requests', state: money ? 'live' : 'none', note: money ? 'From the Money app\'s database.' : 'Add MONEY_SUPABASE_URL and MONEY_SUPABASE_SERVICE_ROLE_KEY in Vercel to count them.' },
    { name: 'sunilkattikar.com and school.sixxab.com visits and sign-ups', state: 'none', note: 'Static pages with no server records; Web Analytics is off for that Vercel project.' },
    { name: 'Website visitors (all sites)', state: 'none', note: 'Vercel Web Analytics shows no page views for sixxab.ai and is off for Money and the library.' },
  ];

  return {
    generatedAt: new Date(now).toISOString(),
    days,
    properties,
    journeyAll: allJourney,
    sales: {
      openDeals: openOf(allCounts),
      openValue: crm.openValue,
      wonDeals: allCounts.won ?? 0,
      newProspects7: crm.recent.filter((c) => c.createdAt >= since7).length,
      posts: postStats, leadForms7, leadForms30, appts: apptStats,
    },
    workflows: { approvalsPending: input.approvalsPending, tasks, autopilot7, cxo, brandOrders, school, moneyJoin: money ? { waiting: money.waiting, joined: money.joined, total: money.joinRequests } : null, supportOpen },
    finance: {
      providers, live, test, byProperty, brandStoreSales,
      adSpendMonth: apptStats ? apptStats.spendMonth : null,
      cxo: net ? { gmvUsd: net.metrics.gmvUsd, takeUsd: net.metrics.takeUsd, paidUsd: net.metrics.paidUsd } : null,
      schoolFeesRecorded: schoolFees,
    },
    activity,
    feed,
    sectors: sectorRows,
    lineLeads: Object.fromEntries(BUSINESS_LINES.map((l) => { const c = crm.lines[l] ?? {}; return [l, { prospects: totalOf(c), open: openOf(c) }]; })),
    sources,
  };
}

/** The light event kinds the dashboard reads across every business (never the CRM's: those come slim). */
export const PULSE_ACTIONS = [
  'lead.captured',
  'post.drafted', 'post.discarded', 'post.scheduled', 'post.unscheduled', 'post.sent', 'post.failed',
  'marketing.payment', 'marketing.subscription', 'marketing.checkout', 'marketing.assessment', 'marketing.plan',
  'brands.signup', 'brands.store.saved', 'brands.order', 'brands.order.status', 'brands.payment', 'brands.subscription', 'brands.milestone', 'brandstart.saved',
  'revenue.recorded', 'invoice.drafted', 'invoice.paid', 'invoice.status',
  'support.ticket', 'support.status',
  'autopilot.ran', 'autofind.ran', 'creative.made', 'creative.failed', 'adbrief.approved',
  'estates.need', 'estates.listing', 'estates.partner', 'estates.deal', 'estates.job', 'tech.brief', 'tech.company', 'tech.proposal',
];
