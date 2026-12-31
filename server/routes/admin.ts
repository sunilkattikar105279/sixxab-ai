// Admin only (ADMIN_EMAILS). GET /api/admin → every business with its assigned n8n workflow.
// Also the SIXXAB Brands page test (sign-ups per page), brand progress (first sale, reorders, ONDC, quick commerce) and
// applications to SIXXAB Investing, and each brand's success fee on store sales this month and last (worked out only).
// POST /api/admin { orgId, path | null } → assign or remove a business's workflow path.
// POST /api/admin { action: 'reviewBacked', orgId, status, note, reason } → the review board's status and notes on a
//      SIXXAB Investing application. Admin only; nothing is shown or sent to the founder.
// POST /api/admin { action: 'saveOffer', orgId, offer } → draft or change offer terms (in rupees). Not shown to the founder.
// POST /api/admin { action: 'shareOffer', orgId }       → show the drafted offer in the founder's Get investment tab. No email.
import { automationPath, setAutomationPath } from '../../core/automation.js';
import { brandProgressCounts, brandSignupCounts } from '../../core/brandstart.js';
import { backedApplications, saveBackedOffer, saveBackedReview, shareBackedOffer } from '../../core/brandbacked.js';
import { successFees } from '../../core/brandfee.js';
import { loadBusinessProfile } from '../../core/profile.js';
import { handle, HttpError, json, readJson, requireAdmin, requireUser } from '../context.js';

export const GET = handle(async (request) => {
  const { label, store } = await requireUser(request);
  requireAdmin(label);
  const ids = await store.listOrgIds();
  const orgs = await Promise.all(ids.map(async (orgId) => {
    const [profile, path] = await Promise.all([loadBusinessProfile(store, orgId), automationPath(store, orgId)]);
    return { orgId, name: profile?.name ?? null, path };
  }));
  const [brandPageTest, brandProgress, backed, fees] = await Promise.all([brandSignupCounts(store, ids), brandProgressCounts(store, ids), backedApplications(store, ids), successFees(store, ids)]);
  const names = new Map(orgs.map((o) => [o.orgId, o.name]));
  return json({ orgs, brandPageTest, brandProgress, backed: backed.map((a) => ({ ...a, business: names.get(a.orgId) ?? null })), successFees: { ...fees, rows: fees.rows.map((r) => ({ ...r, business: names.get(r.orgId) ?? null })) } });
});

export const POST = handle(async (request) => {
  const { label, store } = await requireUser(request);
  requireAdmin(label);
  const b = await readJson<{ orgId?: string; path?: string | null; action?: string; status?: unknown; note?: unknown; reason?: unknown; offer?: unknown }>(request);
  if (!b.orgId || !(await store.listOrgIds()).includes(b.orgId)) throw new HttpError(404, 'Business not found');
  if (b.action === 'saveOffer' || b.action === 'shareOffer') {
    try {
      const offer = b.action === 'saveOffer' ? await saveBackedOffer(store, b.orgId, b.offer, label) : await shareBackedOffer(store, b.orgId, label);
      return json({ orgId: b.orgId, offer });
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Could not save the offer');
    }
  }
  if (b.action === 'reviewBacked') {
    try {
      return json({ orgId: b.orgId, review: await saveBackedReview(store, b.orgId, b, label) });
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Could not save the review');
    }
  }
  const path = typeof b.path === 'string' && b.path.trim() ? b.path.trim().toLowerCase() : null;
  try {
    await setAutomationPath(store, b.orgId, path, label);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : 'Invalid path');
  }
  return json({ orgId: b.orgId, path });
});
