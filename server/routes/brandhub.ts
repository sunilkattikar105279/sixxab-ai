// The SIXXAB Brands founder dashboard (sixxab.ai/brands/app), for the signed-in business.
// GET  /api/brandhub → the home summary (plan, questions left today, conversations, store, orders, suppliers), the store
//                      success fee for this month and last (worked out only; nothing is billed),
//                      and its catalog, the supplier list, recent orders, the 24 categories and the brand start answers.
// POST /api/brandhub { action: 'chat', conversationId, messages }   → one Brand Co-founder answer; counts against the plan
//                    { action: 'saveStore', store }                  → save the store and its catalog (draft or live)
//                    { action: 'publish' } | { action: 'unpublish' } → put the store live (paid plans) or take it offline
//                    { action: 'saveSuppliers', suppliers }          → save the founder's own maker list
//                    { action: 'orderStatus', orderId, status }      → mark an order confirmed, paid, shipped, delivered or cancelled
//                    { action: 'ordersCsv' }                         → the orders as a spreadsheet (Pro)
//                    { action: 'applyBacked', application }          → apply to SIXXAB Investing (saved to this business only)
//                    { action: 'acceptOffer' }                       → accept a shared SIXXAB Investing offer into this business's Fundraising tab
// Nothing here spends money or messages anyone.
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import { checkMemberChat, memberAnswer } from '../../core/brandchat.js';
import {
  BRAND_CATEGORIES, brandHome, brandTier, chatUsage, loadOrders, loadShop, loadSuppliers, ordersCsv, recordChat, saveShopForm, saveSuppliers, setOrderStatus,
  setShopStatus, TIER_LIMITS,
} from '../../core/brandhub.js';
import { brandMilestones, loadBrandStart } from '../../core/brandstart.js';
import { brandFee } from '../../core/brandfee.js';
import { acceptBackedOffer, loadBackedApplication, loadBackedOffer, saveBackedApplication } from '../../core/brandbacked.js';
import { loadBusinessProfile } from '../../core/profile.js';
import { isAdmin } from '../../core/automation.js';
import type { SupabaseStore } from '../../core/supabase-store.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';

async function view(store: SupabaseStore, orgId: string, admin: boolean) {
  const [home, shop, suppliers, orders, brandStart, profile, backed, milestones, fee, offer] = await Promise.all([
    brandHome(store, orgId, admin), loadShop(store, orgId), loadSuppliers(store, orgId), loadOrders(store, orgId), loadBrandStart(store, orgId), loadBusinessProfile(store, orgId),
    loadBackedApplication(store, orgId), brandMilestones(store, orgId), brandFee(store, orgId), loadBackedOffer(store, orgId),
  ]);
  // The founder sees an offer only after the reviewer chose to show it; drafts stay with the reviewer.
  const backedOffer = offer?.sharedAt ? offer : null;
  return { home, shop, suppliers, orders: orders.slice(0, 100), categories: BRAND_CATEGORIES, brandStart, businessName: profile?.name ?? '', admin, backed, milestones, fee, backedOffer };
}

/** What the co-founder knows of this brand: the founder's own answers and setup, kept short. */
async function chatFacts(store: SupabaseStore, orgId: string): Promise<string> {
  const [brandStart, profile, shop, suppliers] = await Promise.all([loadBrandStart(store, orgId), loadBusinessProfile(store, orgId), loadShop(store, orgId), loadSuppliers(store, orgId)]);
  const out: string[] = [];
  if (profile?.name) out.push(`Brand: ${profile.name}${profile.offer ? `, selling ${profile.offer}` : ''}${profile.location ? `, based in ${profile.location}` : ''}`);
  if (brandStart) out.push(`Brand start answers: ${Object.entries(brandStart).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('; ')}`);
  if (shop) out.push(`Store: ${shop.name} (${shop.status}), ${shop.products.length} products${shop.products.length ? `: ${shop.products.slice(0, 8).map((p) => `${p.name} ₹${p.price}`).join(', ')}` : ''}`);
  if (suppliers.length) out.push(`Makers on their list: ${suppliers.slice(0, 8).map((s) => `${s.name}${s.city ? ` (${s.city})` : ''}, ${s.status}`).join('; ')}`);
  return out.join('\n');
}

export const GET = handle(async (request) => {
  const { store, orgId, label } = await requireUser(request);
  return json(await view(store, orgId, isAdmin(label, process.env.ADMIN_EMAILS)));
});

export const POST = handle(async (request) => {
  const { store, orgId, label } = await requireUser(request);
  const admin = isAdmin(label, process.env.ADMIN_EMAILS);
  const b = await readJson(request, 200_000) as Record<string, unknown>;
  try {
    if (b.action === 'chat') {
      const key = process.env.ANTHROPIC_API_KEY?.trim();
      if (!key) throw new HttpError(503, 'The co-founder chat is not set up yet');
      const checked = checkMemberChat(b);
      if (!checked.ok) throw new HttpError(checked.status, checked.error);
      const tier = await brandTier(store, orgId, admin);
      const usage = await chatUsage(store, orgId, tier);
      if (usage.left <= 0) throw new HttpError(429, tier === 'pro' ? 'You\'ve used today\'s questions. They start again at midnight India time.' : 'You\'ve used today\'s questions. They start again at midnight India time, or upgrade for more.');
      const model = new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) });
      const answer = await memberAnswer(model, checked.messages, await chatFacts(store, orgId));
      await recordChat(store, orgId, checked.conversationId, checked.messages.length === 1, label);
      return json({ answer, chat: await chatUsage(store, orgId, tier) });
    }
    if (b.action === 'saveStore') {
      const tier = await brandTier(store, orgId, admin);
      await saveShopForm(store, orgId, (b.store && typeof b.store === 'object' ? b.store : {}) as Record<string, unknown>, tier, label);
      return json(await view(store, orgId, admin));
    }
    if (b.action === 'publish' || b.action === 'unpublish') {
      const tier = await brandTier(store, orgId, admin);
      await setShopStatus(store, orgId, b.action === 'publish' ? 'live' : 'draft', tier, label, admin);
      return json(await view(store, orgId, admin));
    }
    if (b.action === 'saveSuppliers') {
      await saveSuppliers(store, orgId, b.suppliers, label);
      return json(await view(store, orgId, admin));
    }
    if (b.action === 'orderStatus') {
      await setOrderStatus(store, orgId, String(b.orderId ?? ''), b.status, label);
      return json(await view(store, orgId, admin));
    }
    if (b.action === 'acceptOffer') {
      await acceptBackedOffer(store, orgId, label);
      return json(await view(store, orgId, admin));
    }
    if (b.action === 'applyBacked') {
      await saveBackedApplication(store, orgId, b.application, label);
      return json(await view(store, orgId, admin));
    }
    if (b.action === 'ordersCsv') {
      const tier = await brandTier(store, orgId, admin);
      if (!TIER_LIMITS[tier].csv) throw new HttpError(403, 'Downloading orders comes with the Pro plan.');
      return json({ csv: ordersCsv(await loadOrders(store, orgId)) });
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, e instanceof Error ? e.message : 'Could not save that');
  }
  throw new HttpError(400, 'Unknown action');
});
