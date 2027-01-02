// The shared back end every SIXXAB sector platform reuses (platform standard, steps 4 and 5). The database
// (supabase/migrations/0003_sixxab_sector_kit.sql) is the last word on every rule; this file checks the same rules first so
// people get a plain answer, and carries requests to the database and its refusals back.
// A region opens only after six launch checks; until then only sample records exist. Personal details sit in one table
// that can be erased, and each real enquiry also becomes a CRM lead in the sector's own line.
import { CHECKS, CHECK_NAME, CONSENT_VERSION, consentText, type Check, type Lang } from './sector-words.js';
import { isLegacyJwt } from './supabase-store.js';
import { SECTORS } from './sectors.js';
import { recordEnquiry } from './leads.js';
import type { Store } from './store.js';

export { CHECKS, CHECK_NAME, CONSENT_VERSION, consentText, type Check, type Lang } from './sector-words.js';

/** Who may send an enquiry on each platform, by role. */
export const ROLES: Record<string, string[]> = {
  estates: ['buyer', 'renter', 'investor', 'builder', 'agency'],
  tech: ['customer', 'it_company'],
  health: ['clinic', 'hospital', 'supplier'],
  agri: ['farmer', 'farmer_group', 'buyer', 'supplier', 'storage'],
  finserv: ['customer', 'adviser', 'bank', 'vendor'],
  bazaar: ['shop', 'wholesaler', 'brand', 'association', 'transport'],
  campus: ['student', 'parent', 'college', 'coaching'],
  local: ['customer', 'partner'],
  energy: ['home', 'society', 'factory', 'charging_site', 'installer', 'supplier'],
  labs: ['lab', 'hospital_lab', 'equipment', 'software', 'collection'],
  freight: ['shipper', 'transporter', 'warehouse', 'cold_chain'],
  skills: ['employer', 'college', 'training_firm', 'trainer', 'learning_tool'],
  kitchens: ['kitchen', 'home_chef', 'landlord', 'equipment', 'ingredients', 'packaging'],
  junction: ['project_owner', 'developer', 'partner', 'association'],
};

/** Sectors that never use this kit: Health has its own desk (/api/care) with stricter rules, and what someone asks a clinic for
 *  must not reach the CRM, whose log cannot be erased. The database refuses it too (migration 0005). */
export const OWN_DESK_ONLY: readonly string[] = ['health'];
const kitOnly = (sector: string) => need(!OWN_DESK_ONLY.includes(sector), 'SIXXAB Health takes requests only through its own desk', 409);

export interface Region { sector: string; region: string; open: boolean; checks: Record<Check, boolean>; changedBy: string | null; changedAt: string | null }
export interface Enquiry { sector: string; region: string; sample: boolean; role: string; name: string; phone: string; email: string; need: string; lang: Lang; source: string }

/** A refusal the person may read. Never holds a name, phone or message. */
export class SectorError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const need = (ok: unknown, msg: string, status = 400): void => { if (!ok) throw new SectorError(msg, status); };
const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,100}\.[a-z]{2,}$/i;
const PHONE = /^\+?[0-9 ()-]{7,18}$/;
const REGION = /^[a-z]{2}(-[a-z]{2})?$/;

/** Checks an enquiry the way the database will, and returns it clean. Throws SectorError with a plain message. */
export function checkEnquiry(input: Record<string, unknown>): Enquiry {
  const sector = SECTORS.find((s) => s.id === text(input.sector, 20).toLowerCase());
  need(sector, 'Pick a SIXXAB platform');
  kitOnly(sector!.id); // samples too: anyone may send one, with any name in it
  const roles = ROLES[sector!.id] ?? [];
  const e: Enquiry = {
    sector: sector!.id, region: text(input.region, 5).toLowerCase(), sample: input.sample === true, role: text(input.role, 20).toLowerCase(),
    name: text(input.name, 80), phone: text(input.phone, 18), email: text(input.email, 120).toLowerCase(), need: text(input.need, 300),
    lang: (['hi', 'mr'].includes(String(input.lang)) ? input.lang : 'en') as Lang, source: text(input.source, 40).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'site',
  };
  need(REGION.test(e.region), 'Pick where you are');
  need(roles.includes(e.role), `Pick who you are: ${roles.join(', ').replace(/_/g, ' ')}`);
  need(e.name.length >= 2, 'Please add your name');
  need(e.phone || e.email, 'Add a phone number or an email');
  need(!e.phone || PHONE.test(e.phone), 'That phone number does not look right');
  need(!e.email || EMAIL.test(e.email), 'That email does not look right');
  need(e.need.length >= 5, 'Tell us in a few words what you need');
  need(input.consent === true, 'Please tick the consent box so we may contact you');
  return e;
}

/** The CRM niche for an enquiry, so it lands in the sector's own business line. */
export const enquiryNiche = (e: Pick<Enquiry, 'sector' | 'role'>) => `${SECTORS.find((s) => s.id === e.sector)!.line}: ${e.role.replace(/_/g, ' ')} enquiry`;

/** Launch checks as an admin saves them. Opening needs all six; the database refuses anything else too. */
export function checkRegionChange(input: Record<string, unknown>, current: Region): { checks: Record<Check, boolean>; open: boolean } {
  if (input.open === true) kitOnly(current.sector);
  const checks = Object.fromEntries(CHECKS.map((c) => [c, typeof (input.checks as Record<string, unknown> | undefined)?.[c] === 'boolean' ? Boolean((input.checks as Record<string, unknown>)[c]) : current.checks[c]])) as Record<Check, boolean>;
  const open = typeof input.open === 'boolean' ? input.open : current.open && CHECKS.every((c) => checks[c]);
  need(!open || CHECKS.every((c) => checks[c]), 'Finish all six launch checks first', 409);
  return { checks, open };
}

export const LIMITS = { perHour: 30, perDay: 200 };
/** A higher ceiling for signed-in people, who also have a daily limit each, so junk from strangers cannot lock them out. */
export const SIGNED_IN_LIMITS = { perHour: 150, perDay: 900 };

// ---------- the database ----------

export interface ContactRow { id: string; sector: string; region: string; sample: boolean; role: string; name: string | null; phone: string | null; email: string | null; need: string | null; lang: Lang; created_at: string; withdrawn_at: string | null; erased_at: string | null; crm_contact_id: string | null }
export interface SectorStore {
  regions(sector?: string): Promise<Region[]>;
  setRegion(sector: string, region: string, change: { checks: Record<Check, boolean>; open: boolean }, by: string): Promise<Region>;
  addContact(e: Enquiry, consent: string): Promise<ContactRow>;
  linkCrm(id: string, crmId: string): Promise<void>;
  contacts(sector: string, limit?: number, skip?: number): Promise<ContactRow[]>;
  /** These people's details, erased ones included (as blanks). */
  contactsById(ids: string[]): Promise<ContactRow[]>;
  /** Every row linked to one CRM lead: the same person may have asked more than once. */
  contactsByCrm(crmId: string): Promise<ContactRow[]>;
  recentCount(sector: string, sinceIso: string): Promise<number>;
  erase(id: string, by: string): Promise<void>;
  log(sector: string, actor: string, action: string, ref?: string): Promise<void>;
}

const toRegion = (r: Record<string, unknown>): Region => ({
  sector: String(r.sector), region: String(r.region), open: r.open === true,
  checks: Object.fromEntries(CHECKS.map((c) => [c, r[c] === true])) as Record<Check, boolean>,
  changedBy: (r.changed_by as string) ?? null, changedAt: (r.changed_at as string) ?? null,
});

export class SectorRestStore implements SectorStore {
  constructor(private readonly url: string, private readonly key: string, private readonly fetchImpl: typeof fetch = fetch) {}
  private async req(path: string, init: RequestInit = {}): Promise<Record<string, unknown>[]> {
    const res = await this.fetchImpl(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: this.key, ...(isLegacyJwt(this.key) ? { authorization: `Bearer ${this.key}` } : {}), 'content-type': 'application/json', prefer: 'return=representation,count=exact' },
    });
    const body = await res.text();
    if (res.ok) { const out = body ? JSON.parse(body) : []; return Array.isArray(out) ? out : []; }
    let e: { code?: string; message?: string } = {};
    try { e = JSON.parse(body); } catch { /* not JSON */ }
    // P0001 is a rule in our own migration, worded for people. Anything else may quote the row, so only its code is kept.
    if (e.code === 'P0001' && e.message) throw new SectorError(e.message, 409);
    if (e.code === '23514' || e.code === '22P02' || e.code === '23503') throw new SectorError('Some details are not valid');
    if (e.code === 'PGRST205' || e.code === '42P01' || e.code === 'PGRST202') throw new SectorError('The shared sector database is not set up yet', 503);
    throw new Error(`Sector database ${res.status} ${String(e.code ?? '').slice(0, 10)}`);
  }
  async regions(sector?: string) {
    return (await this.req(`sixxab_sector_regions?select=*${sector ? `&sector=eq.${encodeURIComponent(sector)}` : ''}&order=sector,region`)).map(toRegion);
  }
  async setRegion(sector: string, region: string, c: { checks: Record<Check, boolean>; open: boolean }, by: string) {
    const rows = await this.req(`sixxab_sector_regions?sector=eq.${encodeURIComponent(sector)}&region=eq.${encodeURIComponent(region)}`, { method: 'PATCH', body: JSON.stringify({ ...c.checks, open: c.open, changed_by: by }) });
    need(rows[0], 'That region was not found', 404);
    await this.log(sector, by, c.open ? 'open' : 'checks', region);
    return toRegion(rows[0]);
  }
  async addContact(e: Enquiry, consent: string) {
    const row = { sector: e.sector, region: e.region, sample: e.sample, role: e.role, name: e.name, phone: e.phone || null, email: e.email || null, need: e.need, lang: e.lang, consent_text: consent, consent_version: CONSENT_VERSION, source: e.source };
    const out = (await this.req('sixxab_sector_contacts', { method: 'POST', body: JSON.stringify(row) }))[0] as unknown as ContactRow;
    await this.log(e.sector, 'site', e.sample ? 'sample_enquiry' : 'enquiry', out.id);
    return out;
  }
  async linkCrm(id: string, crmId: string) { await this.req(`sixxab_sector_contacts?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ crm_contact_id: crmId }) }); }
  async contacts(sector: string, limit = 200, skip = 0) { return (await this.req(`sixxab_sector_contacts?sector=eq.${encodeURIComponent(sector)}&select=*&order=created_at.desc&limit=${Math.min(500, limit)}&offset=${skip}`)) as unknown as ContactRow[]; }
  async contactsById(ids: string[]) {
    const clean = [...new Set(ids)].filter((i) => /^[0-9a-f-]{36}$/i.test(i)), out: ContactRow[] = [];
    for (let i = 0; i < clean.length; i += 100) out.push(...(await this.req(`sixxab_sector_contacts?id=in.(${clean.slice(i, i + 100).join(',')})&select=*`)) as unknown as ContactRow[]);
    return out;
  }
  async contactsByCrm(crmId: string) { return (await this.req(`sixxab_sector_contacts?crm_contact_id=eq.${encodeURIComponent(crmId)}&select=*`)) as unknown as ContactRow[]; }
  async recentCount(sector: string, sinceIso: string) {
    return (await this.req(`sixxab_sector_contacts?sector=eq.${encodeURIComponent(sector)}&created_at=gte.${encodeURIComponent(sinceIso)}&select=id&limit=1000`)).length;
  }
  async erase(id: string, by: string) { await this.req('rpc/sixxab_sector_erase', { method: 'POST', body: JSON.stringify({ p_id: id, p_by: by }) }); }
  async log(sector: string, actor: string, action: string, ref = '') { await this.req('sixxab_sector_log', { method: 'POST', body: JSON.stringify({ sector, actor: actor.slice(0, 200), action, ref: ref.slice(0, 80) || null }) }); }
}

/** The same rules in memory, for tests and local previews. Mirrors the database triggers. */
export class SectorMemoryStore implements SectorStore {
  readonly rows: ContactRow[] = [];
  readonly logs: { sector: string; actor: string; action: string; ref: string }[] = [];
  private readonly regionMap = new Map<string, Region>();
  constructor(seed: [string, string][] = [['estates', 'in-mh'], ['estates', 'in-ka'], ['tech', 'in'], ['tech', 'us'], ['health', 'in'], ['agri', 'in-mh'], ['agri', 'in-ka'], ['finserv', 'in'], ['bazaar', 'in'], ['campus', 'in'], ['local', 'in'], ['energy', 'in'], ['labs', 'in'], ['freight', 'in'], ['skills', 'in'], ['kitchens', 'in'], ['junction', 'in']]) {
    for (const [s, r] of seed) this.regionMap.set(`${s}|${r}`, { sector: s, region: r, open: false, checks: Object.fromEntries(CHECKS.map((c) => [c, false])) as Record<Check, boolean>, changedBy: null, changedAt: null });
  }
  async regions(sector?: string) { return [...this.regionMap.values()].filter((r) => !sector || r.sector === sector); }
  async setRegion(sector: string, region: string, c: { checks: Record<Check, boolean>; open: boolean }, by: string) {
    if (c.open) kitOnly(sector);
    const r = this.regionMap.get(`${sector}|${region}`);
    need(r, 'That region was not found', 404);
    need(by.length >= 3, 'A named person must change launch checks', 409);
    need(!c.open || CHECKS.every((k) => c.checks[k]), 'Finish all six launch checks first', 409);
    Object.assign(r!, { checks: c.checks, open: c.open, changedBy: by, changedAt: new Date().toISOString() });
    await this.log(sector, by, c.open ? 'open' : 'checks', region);
    return r!;
  }
  async addContact(e: Enquiry) {
    kitOnly(e.sector);
    const r = this.regionMap.get(`${e.sector}|${e.region}`);
    need(r, 'Some details are not valid');
    need(e.sample || r!.open, 'This platform is not open here yet, so real people cannot be saved', 409);
    const row: ContactRow = { id: crypto.randomUUID(), sector: e.sector, region: e.region, sample: e.sample, role: e.role, name: e.name, phone: e.phone || null, email: e.email || null, need: e.need, lang: e.lang, created_at: new Date().toISOString(), withdrawn_at: null, erased_at: null, crm_contact_id: null };
    this.rows.push(row);
    await this.log(e.sector, 'site', e.sample ? 'sample_enquiry' : 'enquiry', row.id);
    return row;
  }
  async linkCrm(id: string, crmId: string) { const r = this.rows.find((x) => x.id === id); if (r && !r.crm_contact_id) r.crm_contact_id = crmId; }
  async contacts(sector: string, limit = 200, skip = 0) { return this.rows.filter((r) => r.sector === sector).reverse().slice(skip, skip + limit); }
  async contactsById(ids: string[]) { return this.rows.filter((r) => ids.includes(r.id)); }
  async contactsByCrm(crmId: string) { return this.rows.filter((r) => r.crm_contact_id === crmId); }
  async recentCount(sector: string, sinceIso: string) { return this.rows.filter((r) => r.sector === sector && r.created_at >= sinceIso).length; }
  async erase(id: string, by: string) {
    need(by.length >= 3, 'A named person must erase details', 409);
    const r = this.rows.find((x) => x.id === id && !x.erased_at);
    if (r) { Object.assign(r, { name: null, phone: null, email: null, need: null, erased_at: new Date().toISOString() }); await this.log(r.sector, by, 'erase', id); }
  }
  async log(sector: string, actor: string, action: string, ref = '') { this.logs.push({ sector, actor, action, ref }); }
}

// ---------- what the route does ----------

/** Erases a person: their CRM lead first, then the row asked for and every other row linked to that lead. If the CRM fails, the
 *  rows are still there, so the owner can try again. */
export async function eraseContact(kit: SectorStore, sector: string, id: string, by: string, eraseLead: (crmId: string) => Promise<number>): Promise<{ rows: number; crm: number }> {
  const row = (await kit.contactsById([id])).find((r) => r.sector === sector);
  need(row, 'That contact was not found', 404);
  const crmId = row!.crm_contact_id, same = crmId ? await kit.contactsByCrm(crmId) : [];
  const crm = crmId ? await eraseLead(crmId) : 0, left = [row!, ...same.filter((r) => r.id !== id)].filter((r) => !r.erased_at);
  for (const r of [...left].reverse()) await kit.erase(r.id, by); // the row asked for goes last, so a retry starts from it
  return { rows: left.length, crm };
}
/** One enquiry: checked here, saved only where the region is open (or as a sample), then a CRM lead in the sector's line. */
export async function takeEnquiry(kit: SectorStore, crm: { store: Store; home: string | null }, input: Record<string, unknown>, now = Date.now(), limits = LIMITS, /** `also`: more that the person agreed to, saved with the consent. `crmNeed`: what the CRM may hold in place of the full request. */ { also = '', crmNeed }: { also?: string; crmNeed?: string } = {}): Promise<{ id: string; sample: boolean; crm: boolean }> {
  const e = checkEnquiry(input);
  const region = (await kit.regions(e.sector)).find((r) => r.region === e.region);
  need(region, 'This platform does not cover that place yet');
  need(e.sample || region!.open, 'This platform is not open here yet. Please check back soon.', 409);
  const hour = await kit.recentCount(e.sector, new Date(now - 3_600_000).toISOString());
  const day = await kit.recentCount(e.sector, new Date(now - 86_400_000).toISOString());
  need(hour < limits.perHour && day < limits.perDay, 'We have had many requests just now. Please try again in an hour.', 429);
  const name = SECTORS.find((s) => s.id === e.sector)!.name;
  const row = await kit.addContact(e, [consentText(name, e.lang), also].filter(Boolean).join(' '));
  let linked = false;
  if (!e.sample && crm.home) {
    const { contactId } = await recordEnquiry(crm.store, crm.home, {
      name: e.name, email: e.email, phone: e.phone, message: `${e.role.replace(/_/g, ' ')}: ${crmNeed ?? e.need}`, contactSource: 'website', what: `${name} site`,
      leadSource: 'direct', paid: false, postId: '', formId: '', channel: 'form', ref: row.id, by: `${name} site`, niche: enquiryNiche(e),
    });
    await kit.linkCrm(row.id, contactId);
    linked = true;
  }
  return { id: row.id, sample: e.sample, crm: linked };
}

/** What anyone may see: which places each platform covers, whether each is open, and the consent wording. No personal data. */
export async function publicStatus(kit: SectorStore, sector: string) {
  const s = SECTORS.find((x) => x.id === sector);
  need(s, 'Pick a SIXXAB platform', 404);
  const regions = await kit.regions(sector);
  return { sector, name: s!.name, roles: ROLES[sector] ?? [], regions: regions.map((r) => ({ region: r.region, open: r.open })), consent: { en: consentText(s!.name, 'en'), hi: consentText(s!.name, 'hi'), mr: consentText(s!.name, 'mr'), version: CONSENT_VERSION } };
}

/** What SIXXAB admins see: launch checks per region and the newest contacts (erased ones show as erased). */
const PAGE = 200;
/** The owner's view, one page of contacts at a time, so the oldest person can still be found and erased. */
export async function adminView(kit: SectorStore, sector: string, skip = 0) {
  const regions = await kit.regions(sector);
  const rows = await kit.contacts(sector, PAGE, skip);
  return { regions, checkNames: CHECK_NAME, more: rows.length === PAGE, contacts: rows.map((r) => ({ ...r, phone: r.phone, email: r.email })) };
}
