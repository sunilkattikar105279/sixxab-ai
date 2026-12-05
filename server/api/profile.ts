// GET  /api/profile → the business profile every agent reads, its onboarding sections, what is missing, and any
//                     brand start answers from the brands page with the profile fields they suggest
// POST /api/profile { name, industry, offer, … } → save it (choices and numbers checked)
// POST /api/profile { brandStart?: { category, stage, budget, markets, idea }, brandPage?: 'start'|'full' } → save the brands
//                     page answers and/or record which brands page (page test) the business signed up from
import { cleanBrandStart, isBrandPage, loadBrandStart, profileFromBrandStart, recordBrandSignup, saveBrandStart } from '../../core/brandstart.js';
import { loadBusinessProfile, PROFILE_FIELDS, PROFILE_SECTIONS, profileCompleteness, saveBusinessProfile, validateProfileInput } from '../../core/profile.js';
import { handle, HttpError, json, readJson, requireUser } from '../context.js';

export const GET = handle(async (request) => {
  const { orgId, store } = await requireUser(request);
  const [profile, brandStart] = await Promise.all([loadBusinessProfile(store, orgId), loadBrandStart(store, orgId)]);
  return json({
    profile,
    sections: PROFILE_SECTIONS,
    fields: PROFILE_FIELDS,
    completeness: profile ? profileCompleteness(profile) : { percent: 0, missing: PROFILE_FIELDS.map((f) => f.label) },
    brandStart,
    suggested: brandStart ? profileFromBrandStart(brandStart) : null,
  });
});

export const POST = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  const body = await readJson<Record<string, unknown>>(request);
  if ('brandPage' in body && !('brandStart' in body)) {
    if (!isBrandPage(body.brandPage)) throw new HttpError(400, 'Unknown brands page');
    return json({ recorded: await recordBrandSignup(store, orgId, body.brandPage, label) });
  }
  if ('brandStart' in body) {
    const b = cleanBrandStart(body.brandStart);
    if (!b) throw new HttpError(400, 'Nothing to save from the brands page');
    if (isBrandPage(body.brandPage)) await recordBrandSignup(store, orgId, body.brandPage, label);
    const res = await saveBrandStart(store, orgId, b, label);
    return json({ ...res, completeness: res.profile ? profileCompleteness(res.profile) : null });
  }
  let input;
  try {
    input = validateProfileInput(body);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : 'Invalid profile');
  }
  const profile = await saveBusinessProfile(store, orgId, input, label);
  return json({ profile, completeness: profileCompleteness(profile) });
});
