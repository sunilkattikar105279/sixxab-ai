// SIXXAB Tech (sixxab.ai/tech): briefs, companies, proposals, milestones, bench profiles and posts.
// Records are audit events in the network home org, like SIXXAB Estates. The gates live here, on the server: a browser or
// an AI agent cannot open a country, bid without an invitation, see a rival's price or charge a fee on government work.
// audit_log is append-only, so nothing here stores a private person's name or phone number.
import { newId, nowIso, type Store } from './store.js';
import { COUNTRIES, GATES, KINDS, STREAMS, checkAd, country, fee, gateOpen } from './tech.js';
import type { AuditEvent } from './types.js';

export class TechError extends Error {}
export class TechLimitError extends TechError {}
export const TECH_EVENTS = ['tech.settings', 'tech.company', 'tech.company_status', 'tech.brief', 'tech.brief_status', 'tech.proposal', 'tech.choose', 'tech.milestone', 'tech.bench', 'tech.bench_status', 'tech.post', 'tech.post_status', 'tech.lead'] as const;
type Kind = (typeof TECH_EVENTS)[number];
export interface TechWho { userId: string; orgId: string; label: string; admin: boolean }

export interface Settings { gates: Record<string, Record<string, boolean>>; cleared: Record<string, string[]> }
export interface TechCompany { id: string; at: string; userId: string; by: string; name: string; c: string; city: string; web: string; regNo: string; reference: string; kinds: number[]; status: 'pending' | 'approved' | 'declined'; own: boolean }
export interface Mile { n: string; v: number; due: string; state: 'next' | 'doing' | 'paid' | 'invoiced' }
export interface Proposal { id: string; at: string; companyId: string; price: number; tax: number; weeks: number; proof: number; care: number; gap: string }
export interface Brief { id: string; at: string; userId: string; by: string; c: string; kind: number; title: string; who: string; city: string; text: string; gov: boolean; pct: number; status: 'review' | 'open' | 'live' | 'done' | 'closed'; invited: string[]; proposals: Proposal[]; chosen: string; miles: Mile[] }
export interface BenchProfile { id: string; at: string; userId: string; companyId: string; skill: string; years: number; city: string; rate: number; from: string; status: 'shown' | 'hidden'; askedBy: string }
export interface TechPost { id: string; at: string; userId: string; companyId: string; title: string; text: string; status: 'waiting' | 'approved' | 'back' }
export interface TechLead { id: string; name: string; city: string; stage: string }
export interface Tech { settings: Settings; companies: TechCompany[]; briefs: Brief[]; bench: BenchProfile[]; posts: TechPost[]; leads: TechLead[] }

export const LEAD_STAGES = ['found', 'contacted', 'meeting', 'checked', 'joined'] as const;
export const MIN_FEE = 5, MAX_FEE = 10, MAX_INVITED = 6;
const LIMITS = { perUserDay: 20, perDay: 400 }, DAY_MS = 86_400_000;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const lines = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[^\S\n]+/g, ' ').trim().slice(0, max) : '');
function need(ok: unknown, message: string): asserts ok { if (!ok) throw new TechError(message); }
const num = (v: unknown, min: number, max: number, what: string): number => { const n = Math.round(Number(v)); need(v !== '' && v != null && Number.isFinite(n) && n >= min && n <= max, `Check the ${what}`); return n; };
const SECRET = /\b(?:password|passwd|passcode|api[ _-]?key|secret key|private key|access token)\s*(?:is|:|=)|-----BEGIN|\bAKIA[0-9A-Z]{16}\b/i;
const PERSONAL = /[^\s@]+@[^\s@]+\.[a-z]{2,}|(?<!\d)(?:\+?\d[ -]?){10,14}(?!\d)/i;
/** Free text that other companies will read: no logins and no contact details, so nothing leaks and no one goes round the invitation. */
const shared = (v: string) => { need(!SECRET.test(v), 'Take out the password or key. Never put one in a brief.'); need(!PERSONAL.test(v), 'Take out the phone number or email address. We connect you after you choose.'); return v; };

/** Folds the event log, oldest first. */
export function computeTech(events: AuditEvent[]): Tech {
  const settings: Settings = { gates: {}, cleared: {} };
  const companies = new Map<string, TechCompany>(), briefs = new Map<string, Brief>(), bench = new Map<string, BenchProfile>(), posts = new Map<string, TechPost>(), leads = new Map<string, TechLead>();
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'tech.settings') { settings.gates[d.c] = d.gates; settings.cleared[d.c] = d.cleared; }
    else if (e.action === 'tech.company') companies.set(d.record.id, { ...d.record, at: e.at, status: 'pending', own: false });
    else if (e.action === 'tech.company_status') { const x = companies.get(d.id); if (x) { x.status = d.status; x.own = d.own === true; } }
    else if (e.action === 'tech.brief') briefs.set(d.record.id, { ...d.record, at: e.at, status: 'review', invited: [], proposals: [], chosen: '', miles: [] });
    else if (e.action === 'tech.brief_status') { const x = briefs.get(d.id); if (x) { x.status = d.status; x.invited = d.invited ?? x.invited; x.pct = d.pct ?? x.pct; x.gov = d.gov ?? x.gov; } }
    else if (e.action === 'tech.proposal') { const x = briefs.get(d.briefId); if (x?.status === 'open') x.proposals = [...x.proposals.filter((p) => p.companyId !== d.record.companyId), { ...d.record, at: e.at }]; }
    else if (e.action === 'tech.choose') { const x = briefs.get(d.id); if (x?.status === 'open') { x.chosen = d.proposalId; x.miles = d.miles.map((m: Mile) => ({ ...m })); x.status = 'live'; } }
    else if (e.action === 'tech.milestone') {
      const x = briefs.get(d.id), m = x?.miles[d.index];
      if (!x || !m) continue;
      m.state = d.state;
      if (d.state !== 'doing' && x.miles[d.index + 1]?.state === 'next') x.miles[d.index + 1].state = 'doing';
      if (x.miles.every((y) => y.state === 'paid' || y.state === 'invoiced')) x.status = 'done';
    }
    else if (e.action === 'tech.bench') bench.set(d.record.id, { ...d.record, at: e.at, status: 'shown', askedBy: '' });
    else if (e.action === 'tech.bench_status') { const x = bench.get(d.id); if (x) { x.status = d.status ?? x.status; x.askedBy = d.askedBy ?? x.askedBy; } }
    else if (e.action === 'tech.post') posts.set(d.record.id, { ...d.record, at: e.at, status: 'waiting' });
    else if (e.action === 'tech.post_status') { const x = posts.get(d.id); if (x) x.status = d.status; }
    else if (e.action === 'tech.lead') leads.set(d.record.id, d.record);
  }
  return { settings, companies: [...companies.values()], briefs: [...briefs.values()], bench: [...bench.values()], posts: [...posts.values()], leads: [...leads.values()] };
}
export const loadTech = async (store: Store, home: string): Promise<Tech> => computeTech(await store.listAuditByActions(home, [...TECH_EVENTS]));
const write = (store: Store, home: string, by: string, action: Kind, detail: Record<string, unknown>) => store.audit({ id: newId(), orgId: home, at: nowIso(), actor: by, action, taskId: null, detail });

/** A country is open when all its launch checks are done. An income stream marked "ask" also needs its own clearance; "no" can never open. */
export const isOpen = (s: Settings, c: string): boolean => COUNTRIES.some((x) => x.id === c) && gateOpen(s.gates[c]);
export function streamOpen(s: Settings, c: string, stream: string): boolean {
  const can = country(c).can[stream];
  return isOpen(s, c) && (can === 'yes' || (can === 'ask' && (s.cleared[c] ?? []).includes(stream)));
}
const mustOpen = (t: Tech, c: string, stream: string) => need(streamOpen(t.settings, c, stream), `SIXXAB Tech is not open for this in ${country(c).n} yet`);
const countryId = (v: unknown): string => { need(COUNTRIES.some((c) => c.id === v), 'Pick a country'); return v as string; };
const kindId = (v: unknown) => num(v, 0, KINDS.length - 1, 'type of work');
const active = (t: Tech, who: TechWho): TechCompany => { const x = t.companies.find((y) => y.userId === who.userId && y.status === 'approved'); need(x, 'Your company has not been approved yet'); return x; };
function limit(t: Tech, who: TechWho, now = Date.now()) {
  const all = [...t.companies, ...t.briefs, ...t.bench, ...t.posts].filter((x) => now - Date.parse(x.at) < DAY_MS);
  if (all.length >= LIMITS.perDay || all.filter((x) => x.userId === who.userId).length >= LIMITS.perUserDay) throw new TechLimitError('That is a lot for one day. Please try again tomorrow.');
}
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

type Input = Record<string, unknown>;
type Act = (x: { store: Store; home: string; who: TechWho; b: Input; t: Tech; today: string }) => Promise<void>;
/** What a signed-in person may do. */
const MEMBER: Record<string, Act> = {
  async company({ store, home, who, b, t }) {
    const c = countryId(b.c); need(isOpen(t.settings, c), `SIXXAB Tech is not open in ${country(c).n} yet`); limit(t, who);
    need(!t.companies.some((x) => x.userId === who.userId && x.status !== 'declined'), 'You have already sent your company');
    const kinds = [...new Set((Array.isArray(b.kinds) ? b.kinds : []).map(kindId))].slice(0, 5);
    const record = { id: newId(), userId: who.userId, by: who.label, name: text(b.name, 100), c, city: text(b.city, 60), web: text(b.web, 120).replace(/^https?:\/\//i, '').toLowerCase(), regNo: text(b.regNo, 40).toUpperCase(), reference: text(b.reference, 200), kinds };
    need(record.name.length >= 2 && record.city.length >= 2, 'Add the company name and city'); need(/^[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?$/.test(record.web), 'Add the company website');
    need(record.regNo.length >= 5, 'Add the company registration number'); need(record.reference.length >= 10, 'Describe one finished project we can check'); need(kinds.length, 'Pick at least one service');
    await write(store, home, who.label, 'tech.company', { record, summary: `${record.name} asked to join SIXXAB Tech` });
  },
  async brief({ store, home, who, b, t }) {
    const c = countryId(b.c), gov = b.gov === true; mustOpen(t, c, 'project'); limit(t, who);
    const need_ = shared(lines(b.need, 1200)), record = { id: newId(), userId: who.userId, by: who.label, c, kind: kindId(b.kind), title: need_.length > 70 ? `${need_.slice(0, 67)}…` : need_, who: shared(text(b.who, 80)), city: shared(text(b.city, 60)), text: need_, gov, pct: gov ? 0 : 7 };
    need(need_.length >= 20, 'Describe the problem in a sentence or two'); need(record.city.length >= 2, 'Add your city');
    await write(store, home, who.label, 'tech.brief', { record, summary: `New brief: ${record.title}` });
  },
  async proposal({ store, home, who, b, t }) {
    const co = active(t, who), p = t.briefs.find((x) => x.id === b.id);
    need(p && p.invited.includes(co.id), 'That brief was not found'); need(p.status === 'open', 'This brief is closed'); mustOpen(t, p.c, 'project');
    const record = { id: newId(), companyId: co.id, price: num(b.price, 1, 1e11, 'price'), tax: num(b.tax, 0, 40, 'tax'), weeks: num(b.weeks, 1, 260, 'weeks'), proof: num(b.proof, 0, 500, 'number of similar projects'), care: num(b.care, 0, 60, 'support months'), gap: shared(text(b.gap, 200)) };
    need(record.gap.length >= 3, 'Say what the price leaves out');
    await write(store, home, who.label, 'tech.proposal', { briefId: p.id, record, summary: `${co.name} sent a proposal` });
  },
  async choose({ store, home, who, b, t, today }) {
    const p = t.briefs.find((x) => x.id === b.id && x.userId === who.userId), q = p?.proposals.find((x) => x.id === b.proposalId);
    need(p && q, 'That proposal was not found'); need(p.status === 'open', 'You have already chosen'); mustOpen(t, p.c, 'project');
    need(t.companies.some((x) => x.id === q.companyId && x.status === 'approved'), 'That company is no longer approved');
    const v = Math.floor(q.price / 3), miles: Mile[] = ['Plan and first version', 'Full version in use', 'Handover'].map((n, i) => ({ n, v: i === 2 ? q.price - 2 * v : v, due: plusDays(today, Math.round((q.weeks * 7 * (i + 1)) / 3)), state: i ? 'next' : 'doing' }));
    await write(store, home, who.label, 'tech.choose', { id: p.id, proposalId: q.id, miles, summary: `Chose a company for ${p.title}` });
  },
  async accept({ store, home, who, b, t }) {
    const p = t.briefs.find((x) => x.id === b.id && x.userId === who.userId), i = num(b.index, 0, 20, 'milestone'), m = p?.miles[i];
    need(p && m, 'That milestone was not found'); need(m.state === 'doing', 'This milestone is not waiting for you'); need(b.paid === true, 'Confirm that you have paid the company');
    await write(store, home, who.label, 'tech.milestone', { id: p.id, index: i, state: 'paid', summary: `Accepted ${m.n}` });
  },
  async bench({ store, home, who, b, t }) {
    const co = active(t, who); mustOpen(t, co.c, 'bench'); limit(t, who);
    need(b.consent === true, 'The engineer must agree before you add them');
    const record = { id: newId(), userId: who.userId, companyId: co.id, skill: shared(text(b.skill, 40)), years: num(b.years, 0, 50, 'years'), city: shared(text(b.city, 60)), rate: num(b.rate, 1, 1e8, 'monthly rate'), from: text(b.from, 10) };
    need(record.skill.length >= 2 && record.city.length >= 2, 'Add a skill and a city'); need(/^\d{4}-\d{2}-\d{2}$/.test(record.from), 'Add the date they are free');
    await write(store, home, who.label, 'tech.bench', { record, summary: `${co.name} listed an engineer, with consent` });
  },
  async bench_hide({ store, home, who, b, t }) { const x = t.bench.find((y) => y.id === b.id && y.userId === who.userId); need(x, 'That profile was not found'); await write(store, home, who.label, 'tech.bench_status', { id: x.id, status: 'hidden', summary: 'Hid a bench profile' }); },
  async bench_ask({ store, home, who, b, t }) {
    const co = active(t, who), x = t.bench.find((y) => y.id === b.id && y.status === 'shown'), lender = t.companies.find((y) => y.id === x?.companyId);
    need(x && lender?.status === 'approved' && lender.id !== co.id, 'That profile was not found'); need(!x.askedBy, 'Someone has already asked'); mustOpen(t, co.c, 'bench'); mustOpen(t, lender.c, 'bench');
    await write(store, home, who.label, 'tech.bench_status', { id: x.id, askedBy: co.id, summary: `${co.name} asked for an engineer` });
  },
  async post({ store, home, who, b, t }) {
    const co = active(t, who); mustOpen(t, co.c, 'promo'); limit(t, who);
    const record = { id: newId(), userId: who.userId, companyId: co.id, title: text(b.title, 120), text: lines(b.text, 3000) }, bad = checkAd(record.text);
    need(record.title && record.text.length >= 20, 'Write the post first'); need(!bad.length, bad[0] ? `“${bad[0].word}”: ${bad[0].say}` : '');
    await write(store, home, who.label, 'tech.post', { record, summary: `${co.name} sent a post for approval` });
  },
};
/** What only SIXXAB may do. */
const ADMIN: Record<string, Act> = {
  async settings({ store, home, who, b }) {
    const c = countryId(b.c), g = (b.gates ?? {}) as Record<string, unknown>, cl = Array.isArray(b.cleared) ? b.cleared : [];
    const cleared = STREAMS.map(([k]) => k as string).filter((k) => cl.includes(k) && country(c).can[k] === 'ask');
    await write(store, home, who.label, 'tech.settings', { c, gates: Object.fromEntries(GATES.map(([k]) => [k, g[k] === true])), cleared, summary: `Launch checks saved for ${country(c).n}` });
  },
  async company_review({ store, home, who, b, t }) {
    const x = t.companies.find((y) => y.id === b.id); need(x, 'That company was not found'); need(b.status === 'approved' || b.status === 'declined', 'Pick approve or decline');
    need(b.status !== 'approved' || (b.checkedReg === true && b.checkedRef === true), 'Check the registration and the reference first');
    await write(store, home, who.label, 'tech.company_status', { id: x.id, status: b.status, own: b.own === true, summary: `${x.name}: ${b.status}` });
  },
  async brief_review({ store, home, who, b, t }) {
    const p = t.briefs.find((x) => x.id === b.id); need(p, 'That brief was not found'); need(p.status === 'review' || p.status === 'open', 'This brief can no longer change');
    if (b.status === 'closed') { await write(store, home, who.label, 'tech.brief_status', { id: p.id, status: 'closed', summary: 'Closed a brief' }); return; }
    const invited = [...new Set(Array.isArray(b.invited) ? b.invited : [])].filter((id) => t.companies.some((x) => x.id === id && x.status === 'approved' && x.userId !== p.userId)) as string[], gov = p.gov || b.gov === true;
    need(invited.length >= 1 && invited.length <= MAX_INVITED, `Invite 1 to ${MAX_INVITED} approved companies`); need(p.invited.every((id) => invited.includes(id)), 'You cannot take back an invitation');
    // The fee was shown to the companies already invited, so it is fixed once the brief is open.
    const pct = gov ? 0 : p.status === 'open' ? p.pct : num(b.pct ?? p.pct, MIN_FEE, MAX_FEE, 'fee');
    await write(store, home, who.label, 'tech.brief_status', { id: p.id, status: 'open', invited, gov, pct, summary: `Invited ${invited.length} to ${p.title}` });
  },
  async invoice({ store, home, who, b, t }) {
    const p = t.briefs.find((x) => x.id === b.id), i = num(b.index, 0, 20, 'milestone'), m = p?.miles[i]; need(p && m, 'That milestone was not found');
    need(!p.gov, 'No fee applies to government work'); need(m.state === 'paid', 'The customer has not paid this milestone');
    await write(store, home, who.label, 'tech.milestone', { id: p.id, index: i, state: 'invoiced', fee: fee(m.v, p.pct, p.gov), summary: `Fee invoiced on ${m.n}` });
  },
  async post_review({ store, home, who, b, t }) {
    const p = t.posts.find((x) => x.id === b.id); need(p, 'That post was not found'); need(b.status === 'approved' || b.status === 'back', 'Pick approve or send back'); need(b.status === 'back' || !checkAd(p.text).length, 'This post fails the claim check');
    await write(store, home, who.label, 'tech.post_status', { id: p.id, status: b.status, summary: `${p.title}: ${b.status}` });
  },
  async leads({ store, home, who, b, t }) {
    const rows = (Array.isArray(b.rows) ? (b.rows as Input[]) : []).slice(0, 41); need(rows.length >= 1 && rows.length <= 40, 'Send 1 to 40 companies at a time');
    const known = new Set(t.leads.map((l) => l.name.toLowerCase()));
    for (const r of rows) { const name = text(r.name, 100), city = text(r.city, 60); if (name.length < 2 || known.has(name.toLowerCase()) || PERSONAL.test(name) || PERSONAL.test(city)) continue; known.add(name.toLowerCase()); await write(store, home, who.label, 'tech.lead', { record: { id: newId(), name, city, stage: 'found' }, summary: `Added ${name}` }); }
  },
  async lead({ store, home, who, b, t }) { const l = t.leads.find((x) => x.id === b.id); need(l, 'That company was not found'); need((LEAD_STAGES as readonly unknown[]).includes(b.stage), 'Pick a stage'); await write(store, home, who.label, 'tech.lead', { record: { ...l, stage: b.stage }, summary: `${l.name}: ${b.stage}` }); },
};

export async function actTech(store: Store, home: string, who: TechWho, b: Input, today: string): Promise<void> {
  const name = String(b.action), own = (o: object) => Object.prototype.hasOwnProperty.call(o, name);
  need(own(MEMBER) || (own(ADMIN) && who.admin), 'You cannot do that');
  await (own(MEMBER) ? MEMBER : ADMIN)[name]({ store, home, who, b, t: await loadTech(store, home), today });
}

/** What one person may see. Rivals never see each other's proposals, and an invited company does not learn who the customer is until it is chosen. */
export function viewTech(t: Tech, who: TechWho | null, today: string) {
  const open = Object.fromEntries(COUNTRIES.map((c) => [c.id, STREAMS.map(([k]) => k as string).filter((k) => streamOpen(t.settings, c.id, k))])), admin = who?.admin ?? false;
  const base = { open, admin, today }; if (!who) return { ...base, me: null, projects: [], bench: [], posts: [], companies: [], leads: [], gates: {}, cleared: {} };
  const co = t.companies.filter((x) => x.userId === who.userId).pop() ?? null, bidder = co?.status === 'approved' ? co : null, names = new Map(t.companies.map((x) => [x.id, x]));
  const late = (m: Mile) => (m.state === 'doing' ? Math.max(0, Math.round((Date.parse(today) - Date.parse(m.due)) / DAY_MS)) : 0);
  const projects = t.briefs.flatMap((p) => {
    const mine = p.userId === who.userId, invited = !!bidder && p.invited.includes(bidder.id), won = !!bidder && p.proposals.some((q) => q.id === p.chosen && q.companyId === bidder.id);
    if (!admin && !mine && !(invited && (p.status === 'open' || won))) return [];
    const full = admin || mine, seen = p.proposals.filter((q) => full || q.companyId === bidder?.id);
    return [{ id: p.id, c: p.c, kind: p.kind, title: p.title, by: full || won ? p.who || p.by : 'A customer', contact: won || admin ? p.by : '', city: p.city, text: p.text, gov: p.gov, pct: p.pct, stage: p.status, mine, invited, bids: p.proposals.length, chosen: p.chosen, invitedIds: admin ? p.invited : [],
      proposals: seen.map((q) => { const x = names.get(q.companyId); return { ...q, companyId: admin ? q.companyId : '', s: x?.name ?? 'Company', own: x?.own ?? false, contact: mine && q.id === p.chosen ? x?.by ?? '' : '' }; }), miles: full || won ? p.miles.map((m) => ({ ...m, late: late(m) })) : [] }];
  });
  const benchOpen = !!bidder && streamOpen(t.settings, bidder.c, 'bench');
  const bench = t.bench.filter((x) => admin || x.userId === who.userId || (benchOpen && x.status === 'shown' && !x.askedBy && names.get(x.companyId)?.status === 'approved')).map((x) => ({ id: x.id, skill: x.skill, years: x.years, city: x.city, rate: x.rate, c: names.get(x.companyId)?.c ?? 'in', free: Math.max(0, Math.round((Date.parse(x.from) - Date.parse(today)) / DAY_MS)), consent: x.status === 'shown', booked: !!x.askedBy, mine: x.userId === who.userId, lender: admin ? names.get(x.companyId)?.name ?? '' : '', askedBy: admin ? names.get(x.askedBy)?.name ?? '' : '' }));
  return { ...base, me: { label: who.label, company: co && { id: co.id, name: co.name, status: co.status, c: co.c } }, projects, bench, posts: t.posts.filter((p) => admin || p.userId === who.userId).map(({ id, title, text: body, status }) => ({ id, title, text: body, status })), companies: admin ? t.companies : [], leads: admin ? t.leads : [], gates: admin ? t.settings.gates : {}, cleared: admin ? t.settings.cleared : {} };
}
export type TechView = ReturnType<typeof viewTech>;
