// SIXXAB Finserv adviser desk: what each person may see and do. The same gates also run in Postgres (supabase/finserv).
// Every person on it is a sample for now: a typed name or phone is replaced, not saved (docs/finserv.md says what must come first).
import { GATES, checkAd } from './finserv.js';
import { FinservError, type FinservStore, type Row, type Table } from './finserv-store.js';

export interface Who { email: string; admin: boolean }
export interface Desk { id: string; name: string; city: string; country: string; loan_ref: string; irdai_reg: string; sample: boolean; status: string }
export type Kind = 'bank' | 'cover';

export const LANGS = ['English', 'Hindi', 'Marathi'];
const BASE = ['Identity proof', 'Address proof'], LOAN = [...BASE, 'Income proof', 'Last 6 months’ bank statement'];
/** What people ask for, which permission it needs, and the papers a lender or insurer usually wants. Names of papers only. */
export const NEEDS: Record<string, { kind: Kind; papers: string[] }> = {
  'Home loan': { kind: 'bank', papers: [...LOAN, 'Sale agreement or property papers'] },
  'Business loan': { kind: 'bank', papers: [...LOAN, 'Business registration', 'Last 2 years’ tax returns'] },
  'Vehicle or tractor loan': { kind: 'bank', papers: [...LOAN, 'Dealer’s price quote'] },
  'Education loan': { kind: 'bank', papers: [...LOAN, 'Admission letter', 'Fee details'] },
  'Gold loan': { kind: 'bank', papers: BASE },
  'Savings or current account': { kind: 'bank', papers: BASE },
  'Health insurance': { kind: 'cover', papers: [...BASE, 'Age proof', 'Old policy, if any'] },
  'Term life insurance': { kind: 'cover', papers: [...BASE, 'Age proof', 'Income proof'] },
  'Motor insurance': { kind: 'cover', papers: ['Vehicle registration', 'Old policy, if any'] },
  'Shop or crop insurance': { kind: 'cover', papers: [...BASE, 'Shop or land papers'] },
};
export const POLICIES = Object.keys(NEEDS).filter((n) => NEEDS[n]!.kind === 'cover');
// A draft, in English only. The lawyer's approved wording in each language replaces it before any real person is saved.
const CONSENT_VERSION = 'draft-1';
export const CONSENT = 'This adviser may contact me about my request. They must ask me again before any bank or insurer sees it. I can withdraw at any time and my details will be erased.';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;"<>]{1,80}@[^\s@,;"<>]{1,100}\.[a-z]{2,24}$/;
const DAY_MS = 86_400_000, INDIA_MS = 5.5 * 3_600_000, MAX_EMAILS = 10;
/** The database returns at most 1,000 rows a time, and a long list of ids makes the address too long: 100 requests of up to 7 papers fit both. */
const PAPER_BATCH = 100, MAX_ROWS = 1000;

const text = (v: unknown, what: string, min: number, max: number): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) throw new FinservError(`${what}: use ${min} to ${max} characters`);
  return s;
};
const id = (v: unknown): string => { if (typeof v !== 'string' || !UUID.test(v)) throw new FinservError('Not found', 404); return v; };
const oneOf = (v: unknown, list: string[], what: string): string => { if (typeof v !== 'string' || !list.includes(v)) throw new FinservError(`Choose a ${what}`); return v; };
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const log = (s: FinservStore, actor: string, action: string, desk: string | null, ref: string | null = null) => s.add('log', { actor, action, desk_id: desk, ref });
const newest = { order: 'created_at.desc' };
export const todayIndia = (now = Date.now()) => new Date(now + INDIA_MS).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
export const daysLeft = (due: string, today = todayIndia()) => Math.round((Date.parse(due.slice(0, 10)) - Date.parse(today)) / DAY_MS);

/** The desks a person may open: their own, plus sample desks for an admin. SIXXAB staff never open a real desk, even if listed on it. */
export async function desksFor(s: FinservStore, who: Who): Promise<Desk[]> {
  if (who.admin) return (await s.list('desks', { sample: 'true', status: 'approved' }, newest)) as unknown as Desk[];
  const mine = (await s.list('members', { email: who.email })).map((m) => String(m.desk_id));
  return (await s.list('desks', { id: mine, status: 'approved' }, newest)) as unknown as Desk[];
}
async function deskOf(s: FinservStore, who: Who, v: unknown): Promise<Desk> {
  const d = (await desksFor(s, who)).find((x) => x.id === v);
  if (!d) throw new FinservError('This desk is not open to you', 403);
  return d;
}
/** A record that belongs to this desk, or "not found": another desk's record looks the same as a missing one. */
async function own(s: FinservStore, table: Table, v: unknown, desk: Desk): Promise<Row> {
  const r = (await s.list(table, { id: id(v), desk_id: desk.id }))[0];
  if (!r) throw new FinservError('Not found', 404);
  return r;
}
const allowed = (d: Desk, k: Kind) => (k === 'bank' ? d.loan_ref : d.irdai_reg) !== '';
/** The list never carries a name, phone or contact id. Opening one is a separate, logged action. */
const hide = ({ contact_id: _c, ...r }: Row): Row => r;

async function papersOf(s: FinservStore, requests: Row[]): Promise<Row[]> {
  const ids = requests.map((r) => String(r.id)), batches = Array.from({ length: Math.ceil(ids.length / PAPER_BATCH) }, (_, i) => ids.slice(i * PAPER_BATCH, (i + 1) * PAPER_BATCH));
  return (await Promise.all(batches.map((b) => s.list('papers', { request_id: b }, { limit: MAX_ROWS, order: 'item.asc' })))).flat();
}

export async function view(s: FinservStore, who: Who, wanted?: string | null, today = todayIndia()) {
  const desks = await desksFor(s, who), desk = desks.find((d) => d.id === wanted) ?? desks[0] ?? null;
  const base = { me: who, desks, desk, langs: LANGS, consent: CONSENT, needs: [] as string[], policies: [] as string[], admin: who.admin ? await adminView(s) : null };
  if (!desk) return base;
  if (!desk.sample) await log(s, who.email, 'desk_viewed', desk.id);
  // Open work has its own lists, longest wait first, so closed records never push anyone off the end.
  const [waiting, working, closed, renewals, settled] = await Promise.all([
    s.list('requests', { desk_id: desk.id, stage: 'new' }, { order: 'created_at.asc', limit: 500 }),
    s.list('requests', { desk_id: desk.id, stage: ['replied', 'passed'] }, { order: 'created_at.asc', limit: 500 }),
    s.list('requests', { desk_id: desk.id, stage: ['done', 'withdrawn'] }, newest),
    s.list('renewals', { desk_id: desk.id, stage: ['due', 'reminded'] }, { order: 'due.asc', limit: 500 }),
    s.list('renewals', { desk_id: desk.id, stage: ['renewed', 'lapsed'] }, newest),
  ]);
  const open = [...waiting, ...working], papers = await papersOf(s, open);
  return {
    ...base,
    needs: Object.keys(NEEDS).filter((n) => allowed(desk, NEEDS[n]!.kind)), policies: allowed(desk, 'cover') ? POLICIES : [],
    requests: [...open, ...closed].map((r) => ({ ...hide(r), papers: papers.filter((p) => p.request_id === r.id).map((p) => ({ id: p.id, item: p.item, ready: p.ready })) })),
    renewals: renewals.map((r) => ({ ...hide(r), days: daysLeft(String(r.due), today) })),
    settled: settled.map(hide), // kept in view so these people can still be erased
  };
}
async function adminView(s: FinservStore) {
  const [countries, desks, members, entries] = await Promise.all([s.list('countries', {}), s.list('desks', {}, { ...newest, limit: 500 }), s.list('members', {}, { limit: 1000 }), s.list('log', {}, { order: 'at.desc', limit: 50 })]);
  return { countries, checks: GATES, desks: desks.map((d) => ({ ...d, members: members.filter((m) => m.desk_id === d.id).map((m) => m.email) })), log: entries };
}

/** The first reply, from a fixed wording. It never asks for identity numbers and never promises anything. */
export function firstReply(lang: string, need: string): string {
  const cover = NEEDS[need]?.kind === 'cover';
  if (lang === 'Marathi') return `नमस्कार, तुमची विनंती मिळाली. कोणत्या दिवशी आणि कोणत्या वेळी फोन करू? ${cover ? 'तुमची सध्याची पॉलिसी असल्यास जवळ ठेवा.' : 'साधारण किती रकमेची गरज आहे?'} कृपया आधार, पॅन, खाते क्रमांक किंवा OTP पाठवू नका.`;
  if (lang === 'Hindi') return `नमस्ते, आपका अनुरोध मिला। किस दिन और किस समय फ़ोन करें? ${cover ? 'अगर अभी कोई पॉलिसी है तो उसे पास रखें।' : 'लगभग कितनी राशि चाहिए?'} कृपया आधार, पैन, खाता नंबर या OTP न भेजें।`;
  return `Hello, we have your request. Which day and time may we call? ${cover ? 'If you have a policy now, please keep it nearby.' : 'Roughly how much do you need?'} Please do not send Aadhaar, PAN, account numbers or any OTP.`;
}
/** The renewal reminder, from a fixed wording: the date and where to pay, no pressure and no advice on which policy to take. */
export function reminder(lang: string, due: string): string {
  const day = due.slice(0, 10).split('-').reverse().join('/');
  if (lang === 'Marathi') return `नमस्कार, तुमच्या विमा पॉलिसीचे नूतनीकरण ${day} रोजी आहे. नाव, पत्ता आणि वारसदार बरोबर आहेत का ते पाहा. पैसे फक्त विमा कंपनीच्या स्वतःच्या वेबसाइटवर किंवा कार्यालयात भरा.`;
  if (lang === 'Hindi') return `नमस्ते, आपकी बीमा पॉलिसी का नवीनीकरण ${day} को है। नाम, पता और नॉमिनी सही हैं या नहीं, देख लें। भुगतान केवल बीमा कंपनी की अपनी वेबसाइट या दफ़्तर में करें।`;
  return `Hello, your insurance policy is due for renewal on ${day}. Please check that the name, address and nominee are right. Pay only on the insurer’s own website or at its office.`;
}
/** Words a person typed: sample desks keep the standard wording, and a message may not carry a promise, a rebate or pressure. */
function typed(v: unknown, d: Desk, standard: string): string {
  if (v === undefined) return standard;
  if (d.sample) throw new FinservError('Sample desks use the standard message, so nobody types real details here');
  const t = text(v, 'Message', 5, 1500), bad = checkAd(t, { kind: 'know' })[0];
  if (bad) throw new FinservError(`“${bad.word}”: ${bad.say}`);
  return t;
}

// Sample people only. Real ones need a verified phone number, an approved notice in the person's language and a limit per visitor.
async function samplePerson(s: FinservStore, desk: Desk): Promise<{ contact: string; code: string }> {
  if (!desk.sample) throw new FinservError('Only a sample desk takes sample people');
  const code = crypto.randomUUID();
  const c = await s.add('contacts', { country: desk.country, sample: true, name: `Sample person ${Math.floor(Math.random() * 9000) + 1000}`, phone: '555 0100', consent_text: CONSENT, consent_lang: 'English', consent_version: CONSENT_VERSION, withdraw_hash: await sha(code) });
  return { contact: String(c.id), code };
}
async function addRequest(s: FinservStore, desk: Desk, b: Row, actor: string): Promise<{ code: string }> {
  const need = oneOf(b.need, Object.keys(NEEDS), 'need'), lang = oneOf(b.lang, LANGS, 'language'), { contact, code } = await samplePerson(s, desk);
  try {
    const r = await s.add('requests', { desk_id: desk.id, contact_id: contact, kind: NEEDS[need]!.kind, need, city: desk.city, lang });
    for (const item of NEEDS[need]!.papers) await s.add('papers', { request_id: r.id, item });
    await log(s, actor, 'request_added', desk.id, String(r.id));
  } catch (e) { await s.erase(contact, actor); throw e; } // never leave details without a request
  return { code };
}
async function addRenewal(s: FinservStore, desk: Desk, b: Row, actor: string): Promise<{ code: string }> {
  const policy = oneOf(b.policy, POLICIES, 'policy'), lang = oneOf(b.lang, LANGS, 'language'), n = Number(b.days);
  if (!Number.isInteger(n) || n < 0 || n > 366) throw new FinservError('Days until renewal: use 0 to 366');
  const { contact, code } = await samplePerson(s, desk);
  try {
    const r = await s.add('renewals', { desk_id: desk.id, contact_id: contact, policy, lang, due: addDays(todayIndia(), n) });
    await log(s, actor, 'renewal_added', desk.id, String(r.id));
  } catch (e) { await s.erase(contact, actor); throw e; }
  return { code };
}

type Act = (s: FinservStore, who: Who, b: Row) => Promise<Row | void>;
const needAdmin = (who: Who) => { if (!who.admin) throw new FinservError('SIXXAB admins only', 403); };
const moved = (rows: Row[]) => { if (!rows.length) throw new FinservError('This changed while you were looking. Reload and try again.', 409); };
const readEmails = (v: unknown): string[] => {
  const e = [...new Set(text(v, 'Emails', 5, 1000).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  if (e.length > MAX_EMAILS || e.some((x) => !EMAIL.test(x))) throw new FinservError(`Add 1 to ${MAX_EMAILS} valid emails`);
  return e;
};
/** Both lists hold people: the page says which one a record is in. */
const listOf = (b: Row): 'requests' | 'renewals' => (b.list === 'renewals' ? 'renewals' : 'requests');

const DESK_ACTIONS: Record<string, Act> = {
  async sample_request(s, who, b) { return addRequest(s, await deskOf(s, who, b.desk), b, who.email); },
  async sample_renewal(s, who, b) { return addRenewal(s, await deskOf(s, who, b.desk), b, who.email); },
  async contact(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, listOf(b), b.id, d);
    if (r.stage === 'withdrawn') throw new FinservError('This person withdrew', 409);
    await log(s, who.email, 'contact_viewed', d.id, String(r.id)); // logged first: no log, no look
    const c = (await s.list('contacts', { id: String(r.contact_id) }, { cols: 'name,phone' }))[0];
    return { contact: { name: c?.name ?? null, phone: c?.phone ?? null } };
  },
  async draft(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'requests', b.id, d);
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: 'new' }, { draft: typed(b.text, d, firstReply(String(r.lang), String(r.need))) }));
    await log(s, who.email, 'reply_drafted', d.id, String(r.id));
  },
  // The person approves the words they read: if the saved message differs, the database refuses.
  async approve_reply(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'requests', b.id, d);
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: 'new' }, { stage: 'replied', approved_by: who.email, draft: text(b.text, 'Reply', 5, 1500) }));
    await log(s, who.email, 'reply_approved', d.id, String(r.id));
  },
  async paper(s, who, b) {
    const d = await deskOf(s, who, b.desk), p = (await s.list('papers', { id: id(b.id) }))[0], r = p ? await own(s, 'requests', p.request_id, d) : null;
    if (!p || !r) throw new FinservError('Not found', 404);
    moved(await s.change('papers', { id: String(p.id), request_id: String(r.id) }, { ready: b.ready === true }));
    await log(s, who.email, b.ready === true ? 'paper_ready' : 'paper_not_ready', d.id, String(r.id));
  },
  async pass(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'requests', b.id, d);
    if (b.agreed !== true) throw new FinservError('Ask the person first, and tick that they agreed to this bank or insurer');
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: 'replied' }, { stage: 'passed', passed_to: text(b.to, 'Bank or insurer', 2, 120), agreed_by: who.email }));
    await log(s, who.email, 'request_passed', d.id, String(r.id));
  },
  async done(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'requests', b.id, d);
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: ['replied', 'passed'] }, { stage: 'done' }));
    await log(s, who.email, 'request_done', d.id, String(r.id));
  },
  async draft_reminder(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'renewals', b.id, d);
    moved(await s.change('renewals', { id: String(r.id), desk_id: d.id, stage: 'due' }, { draft: typed(b.text, d, reminder(String(r.lang), String(r.due))) }));
    await log(s, who.email, 'reminder_drafted', d.id, String(r.id));
  },
  async approve_reminder(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'renewals', b.id, d);
    moved(await s.change('renewals', { id: String(r.id), desk_id: d.id, stage: 'due' }, { stage: 'reminded', approved_by: who.email, draft: text(b.text, 'Reminder', 5, 1500) }));
    await log(s, who.email, 'reminder_approved', d.id, String(r.id));
  },
  async renewal_end(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, 'renewals', b.id, d), stage = b.renewed === true ? 'renewed' : 'lapsed';
    moved(await s.change('renewals', { id: String(r.id), desk_id: d.id, stage: ['due', 'reminded'] }, { stage }));
    await log(s, who.email, `policy_${stage}`, d.id, String(r.id));
  },
  async erase(s, who, b) {
    const d = await deskOf(s, who, b.desk), r = await own(s, listOf(b), b.id, d);
    await s.erase(String(r.contact_id), who.email);
  },
};

const ADMIN_ACTIONS: Record<string, Act> = {
  async samples(s, who) {
    if ((await s.list('desks', { sample: 'true' }, { limit: 1 })).length) throw new FinservError('The sample desks are already there', 409);
    const desk = async (name: string, loan_ref: string, irdai_reg: string) => (await s.add('desks', { name, city: 'Sangli', country: 'in', loan_ref, irdai_reg, sample: true, status: 'approved', approved_by: who.email })) as unknown as Desk;
    const both = await desk('Sample loan and insurance adviser', 'SAMPLE-LENDER', 'SAMPLE-IRDAI');
    await desk('Sample loan adviser', 'SAMPLE-LENDER', '');
    for (const [need, lang] of [['Business loan', 'Marathi'], ['Vehicle or tractor loan', 'Hindi'], ['Health insurance', 'English']]) await addRequest(s, both, { need, lang }, who.email);
    for (const [policy, lang, days] of [['Motor insurance', 'Marathi', 5], ['Health insurance', 'English', 24]]) await addRenewal(s, both, { policy, lang, days }, who.email);
    await log(s, who.email, 'samples_added', null);
  },
  async desk_add(s, who, b) {
    const emails = readEmails(b.emails), opt = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : ''), loan_ref = opt(b.loan_ref), irdai_reg = opt(b.irdai_reg);
    if (!loan_ref && !irdai_reg) throw new FinservError('Add the adviser’s lender agreement, their IRDAI registration number, or both');
    const d = await s.add('desks', { name: text(b.name, 'Name', 2, 120), city: text(b.city, 'Town', 2, 80), country: 'in', loan_ref, irdai_reg, sample: b.sample !== false, status: 'approved', approved_by: who.email });
    for (const email of emails) await s.add('members', { desk_id: d.id, email });
    await log(s, who.email, 'desk_added', String(d.id));
  },
  async desk_close(s, who, b) { await s.closeDesk(id(b.id), who.email); },
  async member_add(s, who, b) {
    const [email, more] = readEmails(b.email);
    if (more) throw new FinservError('Add one email at a time');
    await s.add('members', { desk_id: id(b.id), email });
    await log(s, who.email, 'member_added', id(b.id));
  },
  async member_remove(s, who, b) {
    moved(await s.removeMember(id(b.id), text(b.email, 'Email', 5, 200).toLowerCase()));
    await log(s, who.email, 'member_removed', id(b.id));
  },
  async check(s, who, b) {
    const k = oneOf(b.check, GATES.map(([g]) => g), 'check');
    moved(await s.change('countries', { id: 'in' }, { [k]: b.on === true, changed_by: who.email }));
    await log(s, who.email, `check_${k}_${b.on === true ? 'done' : 'undone'}`, null);
  },
  async open(s, who, b) {
    moved(await s.change('countries', { id: 'in' }, { open: b.on === true, changed_by: who.email }));
    await log(s, who.email, b.on === true ? 'country_opened' : 'country_closed', null);
  },
};
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export async function act(s: FinservStore, who: Who, b: Row): Promise<Row> {
  const name = typeof b.action === 'string' ? b.action : '';
  if (has(ADMIN_ACTIONS, name)) { needAdmin(who); return (await ADMIN_ACTIONS[name]!(s, who, b)) ?? {}; }
  if (!has(DESK_ACTIONS, name)) throw new FinservError('Unknown action');
  return (await DESK_ACTIONS[name]!(s, who, b)) ?? {};
}

/** No sign-in needed: erase my own details, with the code given when they were saved. */
export async function withdraw(s: FinservStore, b: Row): Promise<Row> {
  const c = (await s.list('contacts', { withdraw_hash: await sha(id(typeof b.code === 'string' ? b.code.trim().toLowerCase() : '')) }, { cols: 'id' }))[0];
  if (!c) throw new FinservError('We found nothing for that code. It may already be erased.', 404);
  await s.erase(String(c.id), 'the person');
  return {};
}
