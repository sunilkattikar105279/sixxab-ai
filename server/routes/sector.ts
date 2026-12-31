// The shared back end for the SIXXAB sector platforms: /api/sector (platform standard, steps 4 and 5; core/sector-kit.ts).
// GET  ?s=<sector>            (no sign-in) → which places the platform covers, whether each is open, and the consent wording.
// GET  ?s=<sector>&admin=1    (SIXXAB admins) → launch checks per region and the newest contacts.
// POST { action: 'enquiry' }  (no sign-in) → saved only where the region is open, or as a sample; real ones become CRM leads.
// POST { action: 'checks' | 'erase' } (SIXXAB admins) → tick launch checks (opening needs all six), or erase a person's details.
// Records live in the main project's sixxab_sector_* tables (supabase/migrations/0003_sixxab_sector_kit.sql), whose triggers
// refuse anything the rules forbid, whatever the server sends.
import { isAdmin } from '../../core/automation.js';
import { SectorError, SectorRestStore, adminView, checkRegionChange, publicStatus, takeEnquiry, type SectorStore } from '../../core/sector-kit.js';
import { HttpError, handle, json, normalizeSupabaseUrl, readJson, requireUser, store as platformStore } from '../context.js';
import { findHome } from './network.js';

export function sectorStore(env: Record<string, string | undefined> = process.env): SectorStore {
  const url = normalizeSupabaseUrl(env.SUPABASE_URL), key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new HttpError(503, 'The shared sector database is not set up yet');
  return new SectorRestStore(url, key);
}

async function told<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof SectorError) throw new HttpError(e.status, e.message); throw e; }
}
async function admin(request: Request): Promise<string> {
  const { label } = await requireUser(request);
  if (!isAdmin(label, process.env.ADMIN_EMAILS)) throw new HttpError(403, 'Only SIXXAB admins can do that');
  return label.toLowerCase();
}

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams, sector = (p.get('s') ?? '').toLowerCase();
  if (p.get('admin') === '1') { await admin(request); return json(await told(() => adminView(sectorStore(), sector))); }
  return json(await told(() => publicStatus(sectorStore(), sector)));
});

export const POST = handle(async (request) => {
  const b = await readJson<Record<string, unknown>>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  const kit = sectorStore();
  if (b.action === 'enquiry') {
    // SIXXAB Local has a switch per service, so its requests come in through /api/local, which checks it first.
    if (String(b.sector ?? '').toLowerCase().trim() === 'local') throw new HttpError(409, 'Please use the form on the SIXXAB Local page');
    const s = platformStore(), home = b.sample === true ? null : await findHome(s);
    return json({ ok: true, ...(await told(() => takeEnquiry(kit, { store: s, home }, b))) });
  }
  const by = await admin(request);
  const sector = String(b.s ?? '').toLowerCase();
  if (b.action === 'checks') {
    return json({ ok: true, region: await told(async () => {
      const cur = (await kit.regions(sector)).find((r) => r.region === String(b.region ?? ''));
      if (!cur) throw new SectorError('That region was not found', 404);
      return kit.setRegion(sector, cur.region, checkRegionChange(b, cur), by);
    }) });
  }
  if (b.action === 'erase') {
    // The person goes from the sector table and from the CRM lead their enquiry made (core/erase.ts).
    const id = String(b.id ?? ''), row = (await told(() => kit.contacts(sector, 1000))).find((r) => r.id === id);
    await told(() => kit.erase(id, by));
    let crm = 0;
    if (row?.crm_contact_id) { const s = platformStore(), home = await findHome(s); if (home && s.erasePerson) crm = await s.erasePerson(home, { contactId: row.crm_contact_id }, by); }
    return json({ ok: true, crm });
  }
  throw new HttpError(400, 'Unknown action');
});
