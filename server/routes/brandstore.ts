// A founder's published SIXXAB Brands store, for anyone (no sign-in).
// GET  /api/brandstore?slug=… → the live store and its catalog (404 when there's no live store at that link)
// POST /api/brandstore { slug, items: [{ id, qty }], customer, area?, note? }
//   → 200 { order: { number, total, items }, whatsapp, message, upi, payLink } the order is saved for the founder, and the page then
//     opens WhatsApp on the customer's own phone with the order message. Prices come from the catalog, never the visitor.
// Only a first name and an area are kept; the customer's phone number reaches the founder in their own WhatsApp message.
import { checkOrder, OrderLimiter, orderMessage, publicShop, recordOrder, upiLink } from '../../core/brandhub.js';
import { handle, HttpError, json, readJson, store } from '../context.js';

const limiter = new OrderLimiter();

export const GET = handle(async (request) => {
  const slug = (new URL(request.url).searchParams.get('slug') ?? '').toLowerCase();
  const found = await publicShop(store(), slug);
  if (!found) throw new HttpError(404, 'This store is not open yet.');
  return json({ shop: found.shop });
});

export const POST = handle(async (request) => {
  const b = await readJson(request, 8_000) as Record<string, unknown>;
  const slug = String(b.slug ?? '').toLowerCase();
  const s = store();
  const found = await publicShop(s, slug);
  if (!found) throw new HttpError(404, 'This store is not open yet.');
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (!limiter.allow(visitor, slug)) throw new HttpError(429, 'Lots of orders just now. Please message the store on WhatsApp directly.');
  const checked = checkOrder(found.shop, b);
  if (!checked.ok) throw new HttpError(400, checked.error);
  const order = await recordOrder(s, found.orgId, checked.order);
  return json({ order: { number: order.number, total: order.total, items: order.items }, whatsapp: found.shop.whatsapp, message: orderMessage(found.shop, order), upi: upiLink(found.shop, order), payLink: found.shop.payLink || null });
});
