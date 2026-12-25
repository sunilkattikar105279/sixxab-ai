// SIXXAB Health desks: what each person may see and do. The same gates also run in Postgres (supabase/health).
// Until a country passes all six launch checks, every record is a sample: a typed name or phone is replaced, not saved.
import { COUNTRIES, GATES, checkAd, country, gateOpen } from './health.js';
import { HealthError, type HealthStore, type Row, type Table } from './health-store.js';

export interface Who { email: string; admin: boolean }
export interface Desk { id: string; kind: 'hospital' | 'supplier'; name: string; city: string; country: string; sample: boolean; status: string }

export const NEEDS = ['Eye', 'Dental', 'Mother and child', 'Bones and joints', 'Heart', 'Kidney', 'Cancer', 'Brain and mind', 'ENT', 'Skin', 'Tests and scans', 'AYUSH', 'Diabetes', 'Physiotherapy and rehab', 'Not sure'];
export const LANGS = ['English', 'Hindi', 'Marathi'];
export const SUPPLY_FEE_PCT = 7;
// A draft, in English only. The lawyer's approved wording in each language replaces it before any real person is saved.
const CONSENT_VERSION = 'draft-1';
export const CONSENT = 'SIXXAB Health may contact me and share this request with the clinic I chose. I can withdraw at any time and my details will be erased.';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;"<>]{1,80}@[^\s@,;"<>]{1,100}\.[a-z]{2,24}$/;

const text = (v: unknown, what: string, min: number, max: number): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) throw new HealthError(`${what}: use ${min} to ${max} characters`);
  return s;
};
const id = (v: unknown): string => { if (typeof v !== 'string' || !UUID.test(v)) throw new HealthError('Not found', 404); return v; };
const num = (v: unknown, what: string, min: number, max: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw new HealthError(`${what}: use ${min} to ${max}`);
  return n;
};
const oneOf = (v: unknown, list: string[], what: string): string => { if (typeof v !== 'string' || !list.includes(v)) throw new HealthError(`Choose a ${what}`); return v; };
const countryId = (v: unknown) => oneOf(v, COUNTRIES.map((c) => c.id), 'country');
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const log = (s: HealthStore, actor: string, action: string, desk: string | null, ref: string | null = null) => s.add('log', { actor, action, desk_id: desk, ref });
const newest = { order: 'created_at.desc' };

export async function isOpen(s: HealthStore, c: string): Promise<boolean> {
  const r = (await s.list('countries', { id: c }))[0];
  return !!r && r.open === true && gateOpen(r as Record<string, boolean>);
}

/** The desks a person may open: their own, plus sample desks for an admin. An admin never opens a real desk. */
export async function desksFor(s: HealthStore, who: Who): Promise<Desk[]> {
  // Even an admin listed as a member of a real desk is kept out of it: SIXXAB staff do not see real people's details.
  if (who.admin) return (await s.list('desks', { sample: 'true', status: 'approved' }, newest)) as unknown as Desk[];
  const mine = (await s.list('members', { email: who.email })).map((m) => String(m.desk_id));
  return (await s.list('desks', { id: mine, status: 'approved' }, newest)) as unknown as Desk[];
}
async function deskOf(s: HealthStore, who: Who, v: unknown, kind: Desk['kind']): Promise<Desk> {
  const d = (await desksFor(s, who)).find((x) => x.id === v && x.kind === kind);
  if (!d) throw new HealthError('This desk is not open to you', 403);
  return d;
}
/** A record that belongs to this desk, or "not found": another desk's record looks the same as a missing one. */
async function own(s: HealthStore, table: Table, v: unknown, desk: Desk): Promise<Row> {
  const r = (await s.list(table, { id: id(v), desk_id: desk.id }))[0];
  if (!r) throw new HealthError('Not found', 404);
  return r;
}

const adText = (p: Row) => `${String(p.title)}\n${String(p.text)}`;
const quoteView = (q: Row) => ({ id: q.id, price: Number(q.price_minor) / 100, tax: Number(q.tax), warranty: q.warranty, days: q.days, service: q.service });

export async function view(s: HealthStore, who: Who, wanted?: string | null) {
  const desks = await desksFor(s, who), desk = desks.find((d) => d.id === wanted) ?? desks[0] ?? null;
  const base = { me: who, desks, desk, needs: NEEDS, langs: LANGS, consent: CONSENT, admin: who.admin ? await adminView(s) : null };
  if (!desk) return base;
  if (desk.kind === 'hospital') {
    if (!desk.sample) await log(s, who.email, 'enquiries_viewed', desk.id);
    // Everyone still waiting, longest first, so nobody drops off the end of a long list.
    const [waiting, recent, rfqs, posts] = await Promise.all([s.list('requests', { desk_id: desk.id, stage: 'new' }, { order: 'created_at.asc', limit: 500 }), s.list('requests', { desk_id: desk.id, stage: ['replied', 'booked', 'withdrawn'] }, newest), s.list('rfqs', { desk_id: desk.id }, newest), s.list('posts', { desk_id: desk.id }, newest)]);
    const quotes = await s.list('quotes', { rfq_id: rfqs.map((r) => String(r.id)) }, { limit: 1000 });
    const names = new Map((await s.list('desks', { id: [...new Set(quotes.map((q) => String(q.desk_id)))] }, { cols: 'id,name' })).map((d) => [d.id, d.name]));
    // The list never carries a name or phone. Opening one is a separate, logged action.
    return { ...base, requests: [...waiting, ...recent].map(({ contact_id: _c, ...r }) => r), posts: posts.map((p) => ({ ...p, issues: checkAd(adText(p), { c: desk.country, reg: String(p.reg) }) })), rfqs: rfqs.map((r) => ({ ...rfqView(r), quotes: quotes.filter((q) => q.rfq_id === r.id).map((q) => ({ ...quoteView(q), supplier: names.get(q.desk_id) ?? 'Supplier' })) })) };
  }
  const mine = await s.list('quotes', { desk_id: desk.id }, { ...newest, limit: 500 });
  const buyers = (await s.list('desks', { kind: 'hospital', country: desk.country, sample: String(desk.sample), status: 'approved' }, { limit: 1000 })) as unknown as Desk[];
  const open = await s.list('rfqs', { stage: 'open', desk_id: buyers.map((b) => b.id) }, newest);
  const quoted = await s.list('rfqs', { id: mine.map((q) => String(q.rfq_id)) }, newest);
  const all = [...new Map([...open, ...quoted].map((r) => [r.id, r])).values()];
  return { ...base, rfqs: all.map((r) => {
    const q = mine.find((x) => x.rfq_id === r.id), won = !!q && r.win === q.id;
    // The buyer's name is shown only to the supplier who won. Nobody sees another supplier's price.
    return { ...rfqView(r), win: won ? r.win : null, fee: won ? rfqView(r).fee : null, lost: !!q && !!r.win && !won, buyer: won ? buyers.find((b) => b.id === r.desk_id)?.name ?? 'Hospital' : 'A hospital', quotes: q ? [quoteView(q)] : [] };
  }) };
}
const rfqView = (r: Row) => ({ id: r.id, cat: r.cat, what: r.what, city: r.city, pct: Number(r.pct), stage: r.stage, win: r.win, fee: r.fee_minor == null ? null : Number(r.fee_minor) / 100 });

async function adminView(s: HealthStore) {
  const [countries, desks, members, orders, entries] = await Promise.all([s.list('countries', {}), s.list('desks', {}, { ...newest, limit: 500 }), s.list('members', {}, { limit: 1000 }), s.list('rfqs', { stage: ['ordered', 'invoiced'] }, newest), s.list('log', {}, { order: 'at.desc', limit: 50 })]);
  return { countries, checks: GATES, desks: desks.map((d) => ({ ...d, members: members.filter((m) => m.desk_id === d.id).map((m) => m.email) })), orders: orders.map(rfqView), log: entries };
}

/** The emergency numbers for a country, as digits. A reply without one of them cannot be approved. */
const sosNumbers = (c: string) => country(c).sos.match(/\d+/g) ?? [];
/** The first reply, from a fixed wording. It asks nothing about health and always gives the emergency number. */
export function firstReply(lang: string, city: string, c: string): string {
  const n = sosNumbers(c), or = (w: string) => n.join(` ${w} `);
  if (n.length && lang === 'Marathi') return `नमस्कार. ${city} येथील आमच्या रुग्णालयाशी संपर्क केल्याबद्दल धन्यवाद. तुम्हाला कोणता दिवस आणि वेळ सोयीची आहे? तातडीची गरज असल्यास उत्तराची वाट पाहू नका. लगेच ${or('किंवा')} वर कॉल करा.`;
  if (n.length && lang === 'Hindi') return `नमस्ते। ${city} में हमारे अस्पताल से संपर्क करने के लिए धन्यवाद। आपके लिए कौन सा दिन और समय ठीक रहेगा? आपात स्थिति में जवाब का इंतज़ार न करें। तुरंत ${or('या')} पर कॉल करें।`;
  return `Hello. Thank you for contacting our hospital in ${city}. Which day and time suit you? If it is urgent, do not wait for our answer. ${country(c).sos}.`;
}
function safeReply(v: unknown, c: string): string {
  const t = text(v, 'Reply', 5, 1500), n = sosNumbers(c);
  if (n.length && !n.some((x) => new RegExp(`(?<!\\d)${x}(?!\\d)`).test(t))) throw new HealthError(`Keep the emergency number in the reply: ${n.join(' or ')}`);
  return t;
}

// Sample enquiries only. Real ones need a verified phone number, an approved notice in the person's language and a limit per
// visitor, none of which exist yet, so there is no public form (docs/health.md).
async function addSample(s: HealthStore, desk: Desk, b: Row, actor: string): Promise<{ code: string }> {
  if (!desk.sample) throw new HealthError('Only a sample desk takes sample enquiries');
  const need = oneOf(b.need, NEEDS, 'service'), lang = oneOf(b.lang, LANGS, 'language'), code = crypto.randomUUID();
  const c = await s.add('contacts', { country: desk.country, sample: true, name: `Sample person ${Math.floor(Math.random() * 9000) + 1000}`, phone: '555 0100', consent_text: CONSENT, consent_lang: 'English', consent_version: CONSENT_VERSION, withdraw_hash: await sha(code) });
  try {
    const r = await s.add('requests', { desk_id: desk.id, contact_id: c.id, need, city: desk.city, lang });
    await log(s, actor, 'request_added', desk.id, String(r.id));
  } catch (e) { await s.erase(String(c.id), actor); throw e; } // never leave details without a request
  return { code };
}

type Act = (s: HealthStore, who: Who, b: Row) => Promise<Row | void>;
const needAdmin = (who: Who) => { if (!who.admin) throw new HealthError('SIXXAB admins only', 403); };
const moved = (rows: Row[]) => { if (!rows.length) throw new HealthError('This changed while you were looking. Reload and try again.', 409); };

const ACTIONS: Record<string, Act> = {
  // ---- hospital ----
  async sample_request(s, who, b) {
    return addSample(s, await deskOf(s, who, b.desk, 'hospital'), b, who.email);
  },
  async contact(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), r = await own(s, 'requests', b.id, d);
    if (r.stage === 'withdrawn') throw new HealthError('This person withdrew', 409);
    await log(s, who.email, 'contact_viewed', d.id, String(r.id)); // logged first: no log, no look
    const c = (await s.list('contacts', { id: String(r.contact_id) }, { cols: 'name,phone' }))[0];
    return { contact: { name: c?.name ?? null, phone: c?.phone ?? null } };
  },
  async draft(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), r = await own(s, 'requests', b.id, d);
    if (d.sample && b.text !== undefined) throw new HealthError('Sample desks use the standard reply, so nobody types real details here');
    const draft = b.text === undefined ? firstReply(String(r.lang), String(r.city), d.country) : safeReply(b.text, d.country);
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: 'new' }, { draft }));
    await log(s, who.email, 'reply_drafted', d.id, String(r.id));
  },
  async approve_reply(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), r = await own(s, 'requests', b.id, d);
    // The person approves the words they read: if the saved reply differs, the database refuses. The words travel in the body,
    // never in the address, where they could sit in a web log after the person is erased.
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: 'new' }, { stage: 'replied', approved_by: who.email, draft: safeReply(b.text, d.country) }));
    await log(s, who.email, 'reply_approved', d.id, String(r.id));
  },
  async booked(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), r = await own(s, 'requests', b.id, d);
    moved(await s.change('requests', { id: String(r.id), desk_id: d.id, stage: 'replied' }, { stage: 'booked' }));
    await log(s, who.email, 'visit_booked', d.id, String(r.id));
  },
  async erase(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), r = await own(s, 'requests', b.id, d);
    await s.erase(String(r.contact_id), who.email);
  },
  async rfq(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital');
    const r = await s.add('rfqs', { desk_id: d.id, cat: Math.trunc(num(b.cat, 'Category', 0, 30)), what: text(b.what, 'What you need', 4, 200), city: d.city, pct: SUPPLY_FEE_PCT });
    await log(s, who.email, 'supply_requested', d.id, String(r.id));
  },
  async order(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), r = await own(s, 'rfqs', b.id, d);
    moved(await s.change('rfqs', { id: String(r.id), desk_id: d.id, stage: 'open' }, { stage: 'ordered', win: id(b.quote), ordered_by: who.email }));
    await log(s, who.email, 'supply_ordered', d.id, String(r.id));
  },
  async post(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), t = text(b.text, 'Post', 5, 3000), title = text(b.title, 'Title', 2, 120);
    const reg = typeof b.reg === 'string' ? b.reg.trim().slice(0, 60) : '';
    const p = await s.add('posts', { desk_id: d.id, title, text: t, reg, problems: checkAd(adText({ title, text: t }), { c: d.country, reg }).length });
    await log(s, who.email, 'post_written', d.id, String(p.id));
  },
  async decide_post(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'hospital'), p = await own(s, 'posts', b.id, d), ok = b.approve === true;
    // Checked again here, so a post saved under older rules cannot pass the new ones.
    if (ok && checkAd(adText(p), { c: d.country, reg: String(p.reg) }).length) throw new HealthError('Fix the problems first', 409);
    moved(await s.change('posts', { id: String(p.id), desk_id: d.id, status: 'waiting' }, { status: ok ? 'approved' : 'back', decided_by: who.email }));
    await log(s, who.email, ok ? 'post_approved' : 'post_sent_back', d.id, String(p.id));
  },
  // ---- supplier ----
  async quote(s, who, b) {
    const d = await deskOf(s, who, b.desk, 'supplier');
    const q = await s.add('quotes', { rfq_id: id(b.id), desk_id: d.id, price_minor: Math.round(num(b.price, 'Price', 1, 1e9) * 100), tax: num(b.tax, 'Tax', 0, 40), warranty: Math.trunc(num(b.warranty, 'Warranty', 0, 15)), days: Math.trunc(num(b.days, 'Delivery days', 1, 365)), service: typeof b.service === 'string' ? b.service.trim().slice(0, 80) : '' });
    await log(s, who.email, 'quote_sent', d.id, String(q.id));
  },
  // ---- SIXXAB admin ----
  async samples(s, who) {
    needAdmin(who);
    if ((await s.list('desks', { sample: 'true' }, { limit: 1 })).length) throw new HealthError('The sample desks are already there', 409);
    const desk = (kind: string, name: string, city: string) => s.add('desks', { kind, name, city, country: 'in', sample: true, status: 'approved', approved_by: who.email });
    const h = (await desk('hospital', 'Sample bone and joint clinic', 'Sangli')) as unknown as Desk;
    await desk('hospital', 'Sample test laboratory', 'Sangli');
    await desk('supplier', 'Sample supplier North', 'Pune');
    await desk('supplier', 'Sample supplier West', 'Mumbai');
    for (const [need, lang] of [['Bones and joints', 'Marathi'], ['Physiotherapy and rehab', 'Hindi']]) await addSample(s, h, { need, lang }, who.email);
    await s.add('rfqs', { desk_id: h.id, cat: 0, what: '2 patient monitors, 5-para', city: h.city, pct: SUPPLY_FEE_PCT });
    await log(s, who.email, 'samples_added', null);
  },
  async desk_add(s, who, b) {
    needAdmin(who);
    const c = countryId(b.country), sample = b.sample !== false;
    if (!sample && !(await isOpen(s, c))) throw new HealthError('This country is not open yet, so only sample desks can be added', 409);
    const emails = [...new Set(text(b.emails, 'Emails', 5, 1000).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    if (emails.length > 10 || emails.some((e) => !EMAIL.test(e))) throw new HealthError('Add 1 to 10 valid emails');
    const d = await s.add('desks', { kind: oneOf(b.kind, ['hospital', 'supplier'], 'kind'), name: text(b.name, 'Name', 2, 120), city: text(b.city, 'Town', 2, 80), country: c, sample, status: 'approved', approved_by: who.email });
    for (const email of emails) await s.add('members', { desk_id: d.id, email });
    await log(s, who.email, 'desk_added', String(d.id));
  },
  async desk_close(s, who, b) { needAdmin(who); await s.closeDesk(id(b.id), who.email); },
  async member_add(s, who, b) {
    needAdmin(who);
    const email = text(b.email, 'Email', 5, 200).toLowerCase();
    if (!EMAIL.test(email)) throw new HealthError('Check the email address');
    await s.add('members', { desk_id: id(b.id), email });
    await log(s, who.email, 'member_added', id(b.id));
  },
  async member_remove(s, who, b) {
    needAdmin(who);
    moved(await s.removeMember(id(b.id), text(b.email, 'Email', 5, 200).toLowerCase()));
    await log(s, who.email, 'member_removed', id(b.id));
  },
  async check(s, who, b) {
    needAdmin(who);
    const c = countryId(b.country), k = oneOf(b.check, GATES.map(([g]) => g), 'check');
    moved(await s.change('countries', { id: c }, { [k]: b.on === true, changed_by: who.email }));
    await log(s, who.email, `check_${k}_${b.on === true ? 'done' : 'undone'}`, null);
  },
  async open(s, who, b) {
    needAdmin(who);
    moved(await s.change('countries', { id: countryId(b.country) }, { open: b.on === true, changed_by: who.email }));
    await log(s, who.email, b.on === true ? 'country_opened' : 'country_closed', null);
  },
  async invoice(s, who, b) { needAdmin(who); moved(await s.change('rfqs', { id: id(b.id), stage: 'ordered' }, { stage: 'invoiced' })); await log(s, who.email, 'fee_invoiced', null, id(b.id)); },
};

export async function act(s: HealthStore, who: Who, b: Row): Promise<Row> {
  const f = typeof b.action === 'string' && Object.prototype.hasOwnProperty.call(ACTIONS, b.action) ? ACTIONS[b.action] : null;
  if (!f) throw new HealthError('Unknown action');
  return (await f(s, who, b)) ?? {};
}

/** With or without a sign-in: erase my own details, with the code given when they were saved. */
export async function withdraw(s: HealthStore, b: Row): Promise<Row> {
  const c = (await s.list('contacts', { withdraw_hash: await sha(id(typeof b.code === 'string' ? b.code.trim().toLowerCase() : '')) }, { cols: 'id' }))[0];
  if (!c) throw new HealthError('We found nothing for that code. It may already be erased.', 404);
  await s.erase(String(c.id), 'the person');
  return {};
}
