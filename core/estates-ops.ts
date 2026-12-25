// Day-to-day work on a SIXXAB Estates desk: bringing leads in, logging contact, running rentals and adding staff.
// Records are audit events like the rest of Estates. Nothing here sends a message or moves money.
import { BUILD_STAGES, CURRENCIES, FIRM_KINDS } from './estates-build.js';
import { COMPANY_KINDS, companyKey, last10 } from './estates-assist.js';
import { AGENCY_SEATS, DAY, EMAIL, PHONE, EstatesError, loadEstates, need, oneOf, text, write, type BuildJob, type Contact, type Firm, type Repair, type Tenancy } from './estates.js';
import { recordEnquiry } from './leads.js';
import { newId, type Store } from './store.js';

const MAX_IMPORT = 15, MAX_MONTHS = 60, MAX_RUPEES = 5e10;
export const CONTACT_KINDS = ['message', 'call', 'email', 'visit', 'no_answer'] as const;
const rupees = (v: unknown, what: string, min = 0): number => {
  const n = Math.round(Number(v));
  need(Number.isFinite(n) && n >= min && n <= MAX_RUPEES, `Check the ${what}`);
  return n;
};

/** Everyone who ever withdrew on this desk. Kept as digits only here, so an old sheet cannot bring them back. */
async function withdrawnPhones(store: Store, home: string): Promise<Set<string>> {
  const events = await store.listAuditByActions(home, ['estates.need', 'estates.need_withdraw']);
  const gone = new Set(events.filter((e) => e.action === 'estates.need_withdraw').map((e) => String((e.detail as { id?: string }).id)));
  const records = events.filter((e) => e.action === 'estates.need').map((e) => (e.detail as { record: { id: string; phone: string; email: string } }).record);
  return new Set(records.filter((r) => gone.has(r.id)).flatMap((r) => [last10(r.phone), r.email]).filter(Boolean));
}

/** Adds leads who already asked about property somewhere else. The person importing states that basis; it is saved with each lead. */
export async function importLeads(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<{ added: number; skipped: number }> {
  const rows = Array.isArray(input.rows) ? (input.rows as Record<string, unknown>[]) : [];
  need(rows.length > 0 && rows.length <= MAX_IMPORT, `Send 1 to ${MAX_IMPORT} leads at a time`);
  need(input.asked === true, 'Confirm that these people asked about property and expect to hear from you');
  const { needs } = await loadEstates(store, home), blocked = await withdrawnPhones(store, home);
  const known = new Set([...blocked, ...needs.filter((n) => !n.withdrawn).flatMap((n) => [last10(n.phone), n.email]).filter(Boolean)]);
  let added = 0;
  for (const r of rows) {
    const phone = text(r.phone, 18), email = text(r.email, 120).toLowerCase(), want = text(r.want, 300), portal = text(r.source, 24).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'other';
    const usable = (phone ? PHONE.test(phone) : EMAIL.test(email)) && (!email || EMAIL.test(email)) && want.length >= 5;
    if (!usable || (phone && known.has(last10(phone))) || (email && known.has(email))) continue;
    if (phone) known.add(last10(phone));
    if (email) known.add(email);
    const n = {
      id: newId(), role: /\b(?:construct|renovat|interior|fit.?out)/i.test(want) ? 'build' : /\brent|lease|tenant/i.test(want) ? 'renter' : /\binvest/i.test(want) ? 'investor' : 'buyer', want, name: text(r.name, 80) || 'Name not given', phone, email, source: `import-${portal}`, userId: '',
      consentText: `Asked about property through ${portal}. Added by ${by}, who confirmed they expect a reply.`,
    };
    await write(store, home, by, 'estates.need', { record: n, summary: `Lead added from ${portal}` });
    await recordEnquiry(store, home, { name: n.name, email, phone, message: `${n.role}: ${want}`, contactSource: 'other', what: `SIXXAB Estates import (${portal})`, leadSource: 'direct', paid: false, postId: '', formId: '', channel: 'form', ref: n.id, by, niche: `SIXXAB Estates: ${n.role === 'build' ? 'construction' : n.role} request` });
    added++;
  }
  return { added, skipped: rows.length - added };
}

const MAX_COMPANIES = 40;
/** Adds developers, builders and investing companies to the pipeline. The person says where the list came from; it is saved with each one. */
export async function addCompanies(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<{ added: number; skipped: number }> {
  const rows = Array.isArray(input.rows) ? (input.rows as Record<string, unknown>[]) : [], source = text(input.source, 160);
  need(rows.length > 0 && rows.length <= MAX_COMPANIES, `Send 1 to ${MAX_COMPANIES} companies at a time`);
  need(source.length >= 3, 'Say where this list came from');
  need(input.companies === true, 'Confirm that these are companies, not private people');
  const known = new Set((await loadEstates(store, home)).companies.map((c) => companyKey(c.name)));
  let added = 0;
  for (const r of rows) {
    const name = text(r.name, 120), key = companyKey(name), phone = text(r.phone, 18), email = text(r.email, 120).toLowerCase(), web = text(r.web, 160);
    if (key.length < 2 || known.has(key)) continue;
    known.add(key);
    const c = { id: `c-${newId()}`, name, kind: oneOf(r.kind, COMPANY_KINDS, 'type of company'), city: text(r.city, 60), web: /^(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(web) ? web.replace(/^(?!https?:)/i, 'https://') : '', phone: PHONE.test(phone) ? phone : '', email: EMAIL.test(email) ? email : '', source, by };
    await write(store, home, by, 'estates.company', { record: c, summary: `${c.kind} added: ${name}` });
    added++;
  }
  return { added, skipped: rows.length - added };
}

/** Records that a person on the team contacted someone, and when to do so next. */
export async function logContact(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<void> {
  const n = (await loadEstates(store, home)).needs.find((x) => x.id === input.needId);
  need(n, 'That request was not found');
  need(!n!.withdrawn, 'This person withdrew: do not contact them');
  const c: Omit<Contact, 'at'> = { id: newId(), needId: n!.id, kind: oneOf(input.kind, CONTACT_KINDS, 'kind of contact'), note: text(input.note, 400), next: text(input.next, 10), by };
  need(!c.next || DAY.test(c.next), 'Pick a date for the next step');
  await write(store, home, by, 'estates.contact', { record: c, summary: 'Contact logged on a request' });
}

export async function saveTenancy(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<void> {
  const old = (await loadEstates(store, home)).tenancies.find((x) => x.id === input.id);
  need(!input.id || old, 'That rental was not found');
  const pick = (k: keyof Tenancy): unknown => (input[k] === undefined ? old?.[k] : input[k]);
  const t: Omit<Tenancy, 'at'> = {
    id: old?.id ?? newId(), place: text(pick('place'), 140), tenant: text(pick('tenant'), 80), phone: text(pick('phone'), 18), owner: text(pick('owner'), 80), rent: rupees(pick('rent'), 'rent', 100), deposit: rupees(pick('deposit') ?? 0, 'deposit'),
    dueDay: Math.round(Number(pick('dueDay'))), start: text(pick('start'), 10), end: text(pick('end'), 10), agreementNo: text(pick('agreementNo'), 80), policeDone: pick('policeDone') === true, ended: pick('ended') === true,
  };
  need(t.place.length >= 3 && t.tenant.length >= 2, 'Add the home and the tenant’s name');
  need(PHONE.test(t.phone), 'That mobile number does not look right');
  need(t.dueDay >= 1 && t.dueDay <= 31, 'The rent day is between 1 and 31');
  need(DAY.test(t.start) && DAY.test(t.end) && t.end > t.start, 'The end date must be after the start date');
  const limit = new Date(`${t.start}T00:00:00Z`); limit.setUTCMonth(limit.getUTCMonth() + MAX_MONTHS);
  need(t.end <= limit.toISOString().slice(0, 10), `A leave and licence agreement runs for up to ${MAX_MONTHS} months`);
  await write(store, home, by, 'estates.tenancy', { record: t, summary: `Rental ${old ? 'updated' : 'added'}` });
}

/** Notes rent that has already been received. It does not collect money. */
export async function addRent(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<void> {
  const t = (await loadEstates(store, home)).tenancies.find((x) => x.id === input.tenancyId);
  need(t, 'That rental was not found');
  await write(store, home, by, 'estates.rent', { record: { id: newId(), tenancyId: t!.id, amount: rupees(input.amount, 'amount', 1), ref: text(input.ref, 80) }, summary: 'Rent received' });
}

export async function saveRepair(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<void> {
  const s = await loadEstates(store, home), old = s.repairs.find((x) => x.id === input.id);
  need(!input.id || old, 'That repair was not found');
  const r: Omit<Repair, 'at'> = {
    id: old?.id ?? newId(), tenancyId: old?.tenancyId ?? text(input.tenancyId, 40), what: old?.what ?? text(input.what, 200), urgent: old?.urgent ?? input.urgent === true, done: input.done === true, cost: rupees(input.cost ?? old?.cost ?? 0, 'cost'),
  };
  need(s.tenancies.some((t) => t.id === r.tenancyId), 'That rental was not found');
  need(r.what.length >= 3, 'Say what needs repair');
  await write(store, home, by, 'estates.repair', { record: r, summary: `Repair ${r.done ? 'finished' : 'reported'}` });
}

/** Sets who else may open an agency desk. The list sits with SIXXAB's agency record, so a removed person loses access at once. */
export async function saveStaff(store: Store, root: string, agencyHome: string, input: Record<string, unknown>, by: string): Promise<void> {
  const a = (await loadEstates(store, root)).agencies.find((x) => x.orgId === agencyHome && x.status === 'approved');
  need(a, 'That agency was not found');
  const emails = [...new Set((Array.isArray(input.emails) ? input.emails : []).map((e) => text(e, 120).toLowerCase()).filter(Boolean))];
  const seats = AGENCY_SEATS[a!.plan as keyof typeof AGENCY_SEATS] ?? 1;
  if (emails.some((e) => !EMAIL.test(e))) throw new EstatesError('Check the email addresses: one on each line');
  need(emails.length < seats, `Your plan allows ${seats} people, including you`);
  await write(store, root, by, 'estates.staff', { id: a!.id, emails, summary: `${a!.name}: ${emails.length} staff on the desk` });
}

/** A construction firm asks to join. A person checks its licence and work before the public sees its name. */
export async function addFirm(store: Store, home: string, who: { userId: string; label: string }, input: Record<string, unknown>): Promise<void> {
  const web = text(input.web, 160), f: Omit<Firm, 'at' | 'status'> = {
    id: newId(), userId: who.userId, by: who.label, name: text(input.name, 120), kind: oneOf(input.kind, FIRM_KINDS, 'kind of firm'), cities: text(input.cities, 160), licence: text(input.licence, 80), web: /^(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(web) ? web.replace(/^(?!https?:)/i, 'https://') : '', phone: text(input.phone, 18),
  };
  need(f.name.length >= 3 && f.cities.length >= 3, 'Add the firm’s name and the cities you work in');
  need(PHONE.test(f.phone), 'That mobile number does not look right');
  need(!(await loadEstates(store, home)).firms.some((x) => x.userId === f.userId && companyKey(x.name) === companyKey(f.name) && x.status !== 'declined'), 'This firm has already asked to join');
  await write(store, home, who.label, 'estates.firm', { record: f, summary: `${f.kind} asked to join: ${f.name}` });
}

/** Adds or updates a construction job. Work and payments start only once there is a written contract. */
export async function saveJob(store: Store, home: string, input: Record<string, unknown>, by: string): Promise<void> {
  const s = await loadEstates(store, home), old = s.jobs.find((x) => x.id === input.id);
  need(!input.id || old, 'That job was not found');
  const pick = (k: keyof BuildJob): unknown => (input[k] === undefined ? old?.[k] : input[k]);
  const j: Omit<BuildJob, 'at'> = {
    id: old?.id ?? newId(), needId: text(pick('needId'), 40), client: text(pick('client'), 80), phone: text(pick('phone'), 18), place: text(pick('place'), 140), what: text(pick('what'), 200), firm: text(pick('firm'), 120), contractRef: text(pick('contractRef'), 80),
    currency: oneOf(pick('currency') ?? 'INR', CURRENCIES, 'currency'), value: rupees(pick('value'), 'contract price', 1), paid: rupees(pick('paid') ?? 0, 'amount paid'), stagesDone: Math.round(Number(pick('stagesDone') ?? 0)), start: text(pick('start'), 10), due: text(pick('due'), 10), closed: pick('closed') === true,
  };
  need(j.client.length >= 2 && j.place.length >= 3 && j.what.length >= 3, 'Add the client, the place and the work');
  need(!j.phone || PHONE.test(j.phone), 'That mobile number does not look right');
  need(!j.needId || s.needs.some((n) => n.id === j.needId && !n.withdrawn), 'That request was not found or was withdrawn');
  need(j.stagesDone >= 0 && j.stagesDone <= BUILD_STAGES.length, 'Pick a stage');
  need(DAY.test(j.start) && DAY.test(j.due) && j.due > j.start, 'The finish date must be after the start date');
  need((j.stagesDone === 0 && j.paid === 0) || (j.contractRef.length >= 3 && j.firm.length >= 3), 'Add the firm and the signed contract’s reference before any stage or payment');
  await write(store, home, by, 'estates.job', { record: j, summary: `Construction job ${old ? 'updated' : 'added'}` });
}
