// The catalogue of a SIXXAB sector project: /api/shop?s=bazaar (core/sector-shop.ts holds the gates; docs/platform-standard.md, step 14).
// GET  (no sign-in) → whether orders and payment are open. Signed in: also your orders; for SIXXAB admins, the board.
// POST (signed in)  → { action: 'order' } with contact details, 'stop' | 'pay' | 'pay_check'; admins also 'open' | 'stage' | 'refunded'.
// Contact details go through the shared sector kit, so the six launch checks, consent, erasure and the CRM lead all apply.
import { isAdmin } from '../../core/automation.js';
import { PayError, checkPay, closePages, payReady, startPay } from '../../core/pay-page.js';
import type { PayEnv } from '../../core/payments.js';
import { sectorShop } from '../../core/sector-catalog.js';
import { SIGNED_IN_LIMITS, SectorError, takeEnquiry, type SectorStore } from '../../core/sector-kit.js';
import { ShopError, actShop, checkOrder, loadShop, saveOrder, shopBook, viewShop, type ShopWho } from '../../core/sector-shop.js';
import type { Store } from '../../core/store.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';
import { sectorStore } from './sector.js';

type Body = Record<string, unknown>;
export interface ShopDeps { store: Store; home: string | null; kit: SectorStore; who: ShopWho | null; sector: string; env: PayEnv; origin?: string; fetchImpl?: typeof fetch }
const MAX_BOARD = 500;

export async function shopState({ store, home, kit, who, sector, env }: ShopDeps) {
  // If the launch checks cannot be read, everything stays shut and the catalogue still shows.
  const s = home ? await loadShop(store, home, sector) : { open: false, orders: [] }, regions = (await kit.regions(sector).catch(() => [])).filter((r) => r.region === sectorShop(sector)!.region);
  const people = who?.admin && s.orders.length ? await kit.contactsById(s.orders.slice(-MAX_BOARD).map((o) => o.ref)) : [];
  return viewShop(s, who, payReady(env, regions), regions.some((r) => r.open), people);
}
/** Everything a POST does, apart from finding out who is asking. Tests run this with stores in memory. */
export async function postShop(d: ShopDeps, b: Body) {
  const { store, home, kit, who, sector, env, fetchImpl } = d, shop = sectorShop(sector)!; let extra = {};
  if (!who) throw new HttpError(401, 'Please sign in');
  if (!home) throw new HttpError(503, `${shop.name} opens soon`);
  const book = shopBook(store, home, sector, kit, who);
  try {
    if (b.action === 'order') {
      const record = checkOrder(shop, await loadShop(store, home, sector), who, b);
      const need = record.lines.map((l) => `${l.qty} x ${shop.items.find((i) => i.id === l.id)!.name[0]}`).join(', ');
      const { id } = await takeEnquiry(kit, { store, home }, { sector, region: shop.region, role: record.role, name: b.name, phone: b.phone, email: b.email, lang: b.lang, consent: b.consent, need, source: `${sector}-shop` }, Date.now(), SIGNED_IN_LIMITS);
      await saveOrder(store, home, sector, who, record, id);
    } else if (b.action === 'pay') { const r = await startPay(book, who.userId, b.id, d.origin ?? '', env, fetchImpl); if ('url' in r) return { ok: true, url: r.url }; } else if (b.action === 'pay_check') extra = { paid: await checkPay(book, who.userId, b.id, env, fetchImpl) };
    else { const shut = await actShop(store, home, sector, who, b); if (shut) await closePages(book, shut, env, fetchImpl); }
  } catch (e) { if (e instanceof ShopError || e instanceof PayError || e instanceof SectorError) throw new HttpError(e.status, e.message); throw e; }
  return { ok: true, ...extra, state: await shopState(d) };
}
async function deps(request: Request): Promise<ShopDeps> {
  const u = new URL(request.url), sector = u.searchParams.get('s') ?? '', base = { sector, kit: sectorStore(), env: process.env as PayEnv, origin: u.origin };
  if (!sectorShop(sector)) throw new HttpError(404, 'That catalogue was not found');
  if (!/^Bearer\s+\S/i.test(request.headers.get('authorization') ?? '')) { const s = platformStore(); return { ...base, store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { ...base, store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, label, admin } };
}
export const GET = handle(async (request) => json(await shopState(await deps(request))));
export const POST = handle(async (request) => {
  const b = await readJson<Body>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  return json(await postShop(await deps(request), b));
});
