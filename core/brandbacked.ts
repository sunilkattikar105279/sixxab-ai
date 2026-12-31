// SIXXAB Investing (formerly Backed by SIXXAB): a founder on SIXXAB Brands applies to be considered for an angel investment from
// SIXXAB's founder. The application is saved to the founder's own business, with a snapshot of the progress the
// founder has marked, and shown to admins. Applying promises nothing: there are no amounts or terms here, nobody is
// messaged, and nothing is published. The founder must agree that their dashboard data may be reviewed for it.
import { newId, nowIso, type Store } from './store.js';
import { brandMilestones, type BrandMilestone } from './brandstart.js';
import {
  BACKED_OFFER_INSTRUMENTS, BACKED_REAPPLY_DAYS, BACKED_STAGES, isBackedReviewStatus,
  type BackedApplication, type BackedOffer, type BackedOfferInstrument, type BackedRecord, type BackedReview, type BackedStage,
} from './brandbacked-shared.js';
import { isPricedLike, loadRaise, setInvestorStage, setRound, upsertInvestor } from './raise.js';
export { BACKED_STAGES, type BackedApplication, type BackedOffer, type BackedRecord, type BackedReview, type BackedStage };

export const BACKED_ACTION = 'brands.backed.applied';
/** The reviewer's status and notes on an application. Admin only: never shown or sent to the founder. */
export const BACKED_REVIEW_ACTION = 'brands.backed.review';
/** Offer terms the reviewer drafts, the reviewer's choice to show them to the founder, and the founder's acceptance. */
export const BACKED_OFFER_ACTION = 'brands.backed.offer';
export const BACKED_OFFER_SHARED_ACTION = 'brands.backed.offer_shared';
export const BACKED_OFFER_ACCEPTED_ACTION = 'brands.backed.offer_accepted';
/** The investor row an accepted offer puts in the brand's Fundraising pipeline. */
export const BACKED_INVESTOR_NAME = 'SIXXAB Investing';


const TEXT: Record<Exclude<keyof BackedApplication, 'stage' | 'costPrice' | 'sellPrice'>, { max: number; label: string; required: boolean }> = {
  brandName: { max: 80, label: 'Brand name', required: true },
  founderName: { max: 80, label: 'Your name', required: true },
  city: { max: 80, label: 'City and state', required: false },
  category: { max: 80, label: 'Category', required: true },
  product: { max: 400, label: 'What you make', required: true },
  sales: { max: 400, label: 'Sales so far', required: false },
  useOfMoney: { max: 600, label: 'What the money is for', required: true },
  licences: { max: 300, label: 'Licences you hold', required: false },
  links: { max: 300, label: 'Links', required: false },
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
function price(v: unknown, label: string): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,₹\s]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new Error(`${label} should be a number in rupees.`);
  return Math.round(n * 100) / 100;
}

/** Checks a submitted form. Throws a plain-words error the founder can act on. */
export function checkBackedApplication(raw: unknown): BackedApplication {
  if (!raw || typeof raw !== 'object') throw new Error('Fill in the application first.');
  const src = raw as Record<string, unknown>;
  if (src.consent !== true) throw new Error('Tick the box to let your dashboard data be reviewed for this application.');
  const out = {} as BackedApplication;
  for (const [k, rule] of Object.entries(TEXT) as [keyof typeof TEXT, (typeof TEXT)[keyof typeof TEXT]][]) {
    const v = clean(src[k], rule.max);
    if (rule.required && !v) throw new Error(`${rule.label} is needed.`);
    out[k] = v;
  }
  const stage = src.stage;
  if (!BACKED_STAGES.some((s) => s.id === stage)) throw new Error('Pick where your brand is today.');
  out.stage = stage as BackedStage;
  out.costPrice = price(src.costPrice, 'Cost per unit');
  out.sellPrice = price(src.sellPrice, 'Selling price');
  return out;
}

/** Saves (or updates) this business's application. The newest one counts. */
export async function saveBackedApplication(store: Store, orgId: string, raw: unknown, by: string): Promise<BackedRecord> {
  const app = checkBackedApplication(raw);
  const snapshot = { milestones: await brandMilestones(store, orgId) };
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: BACKED_ACTION, taskId: null, detail: { ...app, snapshot, consent: true, summary: `Applied to SIXXAB Investing as ${app.brandName}` } });
  return { ...app, at, by, snapshot };
}

function fromEvent(e: { at: string; actor: string; detail: Record<string, unknown> }): BackedRecord | null {
  const d = e.detail;
  if (typeof d.brandName !== 'string') return null;
  const snap = (d.snapshot && typeof d.snapshot === 'object' ? d.snapshot : {}) as { milestones?: unknown };
  return {
    brandName: d.brandName, founderName: String(d.founderName ?? ''), city: String(d.city ?? ''), category: String(d.category ?? ''),
    stage: (BACKED_STAGES.some((s) => s.id === d.stage) ? d.stage : 'product') as BackedStage, product: String(d.product ?? ''),
    costPrice: typeof d.costPrice === 'number' ? d.costPrice : null, sellPrice: typeof d.sellPrice === 'number' ? d.sellPrice : null,
    sales: String(d.sales ?? ''), useOfMoney: String(d.useOfMoney ?? ''), licences: String(d.licences ?? ''), links: String(d.links ?? ''),
    at: e.at, by: e.actor, snapshot: { milestones: Array.isArray(snap.milestones) ? snap.milestones as BrandMilestone[] : [] },
  };
}

/** This business's latest application, or null. */
export async function loadBackedApplication(store: Store, orgId: string): Promise<BackedRecord | null> {
  const events = await store.listAuditByActions(orgId, [BACKED_ACTION]);
  for (let i = events.length - 1; i >= 0; i--) { const r = fromEvent(events[i]); if (r) return r; }
  return null;
}

/** The latest review of this business's application, or null (it counts as New). */
export async function loadBackedReview(store: Store, orgId: string): Promise<BackedReview | null> {
  const events = await store.listAuditByActions(orgId, [BACKED_REVIEW_ACTION]);
  const e = events.at(-1);
  if (!e || !isBackedReviewStatus(e.detail.status)) return null;
  const d = e.detail;
  return { status: d.status as BackedReview['status'], note: String(d.note ?? ''), reason: String(d.reason ?? ''), reapplyAfter: typeof d.reapplyAfter === 'string' ? d.reapplyAfter : null, at: e.at, by: e.actor };
}

/** Saves the reviewer's status and notes. A "not yet" needs the one thing to fix, and gets a date to apply again. Sends nothing. */
export async function saveBackedReview(store: Store, orgId: string, raw: unknown, by: string, now = Date.now()): Promise<BackedReview> {
  if (!(await loadBackedApplication(store, orgId))) throw new Error('That business has not applied.');
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!isBackedReviewStatus(src.status)) throw new Error('Pick a status.');
  const status = src.status;
  const note = clean(src.note, 1000);
  const reason = clean(src.reason, 300);
  if (status === 'not-yet' && !reason) throw new Error('Write the one thing the founder should fix before applying again.');
  const reapplyAfter = status === 'not-yet' ? new Date(now + BACKED_REAPPLY_DAYS * 86_400_000).toISOString().slice(0, 10) : null;
  const at = new Date(now).toISOString();
  await store.audit({ id: newId(), orgId, at, actor: by, action: BACKED_REVIEW_ACTION, taskId: null, detail: { status, note, reason: status === 'not-yet' ? reason : '', reapplyAfter, summary: `Backed review: ${status}` } });
  return { status, note, reason: status === 'not-yet' ? reason : '', reapplyAfter, at, by };
}

/** Across businesses, for the admin console: the latest application of each business with its review, newest first. */
type AdminRow = BackedRecord & { orgId: string; review: BackedReview | null; offer: BackedOffer | null };
export async function backedApplications(store: Store, orgIds: string[]): Promise<AdminRow[]> {
  const all = await Promise.all(orgIds.map(async (orgId) => {
    const r = await loadBackedApplication(store, orgId);
    return r ? { ...r, orgId, review: await loadBackedReview(store, orgId), offer: await loadBackedOffer(store, orgId) } : null;
  }));
  return all.filter((r): r is AdminRow => r !== null).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

// ---- Offer ----

const MAX_OFFER = 100_000_000; // ₹10 crore: far above any first cheque, catches a typo with extra zeros
function rupees(v: unknown, label: string, required: boolean): number | null {
  if (v === null || v === undefined || v === '') { if (required) throw new Error(`${label} is needed.`); return null; }
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,₹\s]/g, ''));
  if (!Number.isFinite(n) || n <= 0 || n > MAX_OFFER * 100) throw new Error(`${label} should be an amount in rupees.`);
  if (label === 'The amount' && n > MAX_OFFER) throw new Error('The amount looks too large. Check the zeros.');
  return Math.round(n);
}

/** The latest offer on this business's application, with whether it is shared and accepted. Shared and accepted
 *  only count when they came after the latest change to the terms. */
export async function loadBackedOffer(store: Store, orgId: string): Promise<BackedOffer | null> {
  const events = await store.listAuditByActions(orgId, [BACKED_OFFER_ACTION, BACKED_OFFER_SHARED_ACTION, BACKED_OFFER_ACCEPTED_ACTION]);
  let offer: BackedOffer | null = null;
  for (const e of events) {
    const d = e.detail;
    if (e.action === BACKED_OFFER_ACTION) {
      if (!BACKED_OFFER_INSTRUMENTS.some((i) => i.id === d.instrument) || typeof d.amount !== 'number') continue;
      offer = { instrument: d.instrument as BackedOfferInstrument, amount: d.amount, valuation: typeof d.valuation === 'number' ? d.valuation : null, note: String(d.note ?? ''), at: e.at, by: e.actor, sharedAt: null, acceptedAt: null };
    } else if (offer && e.action === BACKED_OFFER_SHARED_ACTION) offer.sharedAt = e.at;
    else if (offer && offer.sharedAt && e.action === BACKED_OFFER_ACCEPTED_ACTION) offer.acceptedAt = e.at;
  }
  return offer;
}

/** The reviewer drafts or changes the offer terms. Changing them takes back any earlier sharing. Sends nothing. */
export async function saveBackedOffer(store: Store, orgId: string, raw: unknown, by: string): Promise<BackedOffer> {
  if (!(await loadBackedApplication(store, orgId))) throw new Error('That business has not applied.');
  const prev = await loadBackedOffer(store, orgId);
  if (prev?.acceptedAt) throw new Error('The founder has already accepted this offer. Change the terms with them in their Fundraising tab.');
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!BACKED_OFFER_INSTRUMENTS.some((i) => i.id === src.instrument)) throw new Error('Pick how you invest.');
  const instrument = src.instrument as BackedOfferInstrument;
  const amount = rupees(src.amount, 'The amount', true)!;
  const valuation = rupees(src.valuation, isPricedLike(instrument) ? 'The pre-money valuation' : 'The valuation cap', false);
  const note = clean(src.note, 600);
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: BACKED_OFFER_ACTION, taskId: null, detail: { instrument, amount, valuation, note, summary: `SIXXAB Investing offer drafted: ₹${amount.toLocaleString('en-IN')} (${instrument})` } });
  return { instrument, amount, valuation, note, at, by, sharedAt: null, acceptedAt: null };
}

/** The reviewer's own step: show the drafted offer in the founder's Get investment tab. No email or message is sent. */
export async function shareBackedOffer(store: Store, orgId: string, by: string): Promise<BackedOffer> {
  const offer = await loadBackedOffer(store, orgId);
  if (!offer) throw new Error('Draft the offer first.');
  if (offer.sharedAt) return offer;
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: BACKED_OFFER_SHARED_ACTION, taskId: null, detail: { summary: 'SIXXAB Investing offer shown to the founder' } });
  return { ...offer, sharedAt: at };
}

/** The founder accepts a shared offer: it becomes the round in their own Fundraising tab (if they have none yet, in
 *  rupees as an Indian private placement) with SIXXAB Investing as a committed investor tagged with the brand. */
export async function acceptBackedOffer(store: Store, orgId: string, by: string): Promise<BackedOffer> {
  const offer = await loadBackedOffer(store, orgId);
  if (!offer || !offer.sharedAt) throw new Error('There is no offer to accept.');
  if (offer.acceptedAt) return offer;
  const app = await loadBackedApplication(store, orgId);
  let raise = await loadRaise(store, orgId);
  if (!raise.round) {
    const priced = isPricedLike(offer.instrument);
    raise = await setRound(store, orgId, {
      name: 'Seed', currency: 'INR', instrument: offer.instrument, exemption: 'in-private', target: offer.amount,
      preMoney: priced ? offer.valuation ?? undefined : undefined, cap: priced ? undefined : offer.valuation ?? undefined,
    }, by);
  }
  const existing = raise.investors.find((i) => i.name === BACKED_INVESTOR_NAME);
  const inv = await upsertInvestor(store, orgId, {
    id: existing?.id, name: BACKED_INVESTOR_NAME, firm: 'Sunil Kattikar', type: 'angel',
    relationship: 'Offer through SIXXAB Investing, accepted on SIXXAB Brands', deal: app?.brandName ?? '',
    nextStep: 'Agree the documents with your lawyer or CA', notes: offer.note,
  }, by);
  await setInvestorStage(store, orgId, inv.id, 'committed', by, offer.amount);
  const at = nowIso();
  await store.audit({ id: newId(), orgId, at, actor: by, action: BACKED_OFFER_ACCEPTED_ACTION, taskId: null, detail: { amount: offer.amount, instrument: offer.instrument, summary: 'SIXXAB Investing offer accepted into the Fundraising tab' } });
  return { ...offer, acceptedAt: at };
}
