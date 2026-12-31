// SIXXAB Investing: the stage bands and the application's shape, kept apart from brandbacked.ts so the browser can import them.
import type { BrandMilestone } from './brandmilestones.js';

/** The three stage bands from the plan: what the founder has, not a promise of what they get. */
export const BACKED_STAGES = [
  { id: 'product', label: 'Product ready, first store or listing', hint: 'Startup and Struggle' },
  { id: 'buyers', label: 'First buyers and repeat orders', hint: 'Scale and Success' },
  { id: 'channels', label: 'Selling on more channels and growing', hint: 'Significance and SIXXAB' },
] as const;
export type BackedStage = (typeof BACKED_STAGES)[number]['id'];

export interface BackedApplication {
  brandName: string; founderName: string; city: string; category: string; stage: BackedStage; product: string;
  costPrice: number | null; sellPrice: number | null; sales: string; useOfMoney: string; licences: string; links: string;
}
export interface BackedRecord extends BackedApplication {
  at: string; by: string;
  snapshot: { milestones: BrandMilestone[] };
}

/** What the founder agrees to before applying. Shown in the form and kept in the plan. */
export const BACKED_CONSENT = 'I agree that Sunil Kattikar, who owns SIXXAB AI, may review my SIXXAB Brands dashboard data (sales, orders, store and the progress I mark) for this application only.';
export const BACKED_DISCLOSURE = 'Sunil Kattikar owns SIXXAB AI and invests his own money in some brands on this platform. Backed brands are marked. Applying or being backed is not a promise of investment, quality or returns, and every brand on the platform gets the same tools.';

// ---- Review board (admin only). Nothing here is shown or sent to the founder. ----

export const BACKED_REVIEW_STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'reviewing', label: 'Reviewing' },
  { id: 'call', label: 'Call and sample' },
  { id: 'offer', label: 'Offer drafted' },
  { id: 'backed', label: 'Backed' },
  { id: 'not-yet', label: 'Not yet' },
] as const;
export type BackedReviewStatus = (typeof BACKED_REVIEW_STATUSES)[number]['id'];
export const isBackedReviewStatus = (v: unknown): v is BackedReviewStatus => BACKED_REVIEW_STATUSES.some((s) => s.id === v);

export interface BackedReview { status: BackedReviewStatus; note: string; reason: string; reapplyAfter: string | null; at: string; by: string }

/** Days a founder waits before a "not yet" may apply again, and the answer time the plan proposes. Both proposals. */
export const BACKED_REAPPLY_DAYS = 90;
export const BACKED_ANSWER_DAYS = 14;

export interface ScorePart { label: string; points: number | null; max: number; why: string }
const LEAD_WORDS = /honey|ghee|spice|masala|millet|jaggery|gur|oil|pickle|papad|snack|namkeen|tea|coffee|rice|flour|atta|dal|pulse|nut|dry fruit|farm|agri|organic|food|drink|juice|sweet|soap|skin|hair|shampoo|oil|personal care|cosmetic|beauty|clean|detergent|home care|incense|agarbatti/i;

/** The automatic part of the scorecard, from what the founder sent and marked. Founder and export are the reviewer's call.
 * Weights follow the plan's scorecard (traction 30, product and margin 25, founder 25, fit 10, export 10), all proposals. */
export function backedScore(a: Pick<BackedRecord, 'snapshot' | 'costPrice' | 'sellPrice' | 'licences' | 'sales' | 'category' | 'product'>): { parts: ScorePart[]; auto: number; autoMax: number } {
  const m = new Set(a.snapshot.milestones);
  const traction = (m.has('first-sale') ? 10 : 0) + (m.has('repeat-orders') ? 10 : 0) + (m.has('ondc') || m.has('quick-commerce') ? 10 : 0);
  const margin = a.costPrice != null && a.sellPrice != null && a.sellPrice > 0 ? (a.sellPrice - a.costPrice) / a.sellPrice : null;
  const marginPts = margin == null ? 0 : margin >= 0.5 ? 15 : margin >= 0.3 ? 10 : margin > 0 ? 5 : 0;
  const product = marginPts + (a.licences.trim() ? 5 : 0) + (a.sales.trim() ? 5 : 0);
  const fit = LEAD_WORDS.test(`${a.category} ${a.product}`) ? 10 : 0;
  const parts: ScorePart[] = [
    { label: 'Traction', points: traction, max: 30, why: `${m.has('first-sale') ? 'first sale' : 'no first sale'}, ${m.has('repeat-orders') ? 'reorders' : 'no reorders'}, ${m.has('ondc') || m.has('quick-commerce') ? 'on a channel' : 'no channel yet'}` },
    { label: 'Product and margin', points: product, max: 25, why: `${margin == null ? 'no prices given' : `margin ${Math.round(margin * 100)}%`}${a.licences.trim() ? ', licences listed' : ''}${a.sales.trim() ? ', sales described' : ''}` },
    { label: 'Fit with lead categories', points: fit, max: 10, why: fit ? 'food, farm, personal or home care' : 'outside the lead categories, check' },
    { label: 'Founder', points: null, max: 25, why: 'your call after the call' },
    { label: 'Export potential', points: null, max: 10, why: 'your call' },
  ];
  return { parts, auto: traction + product + fit, autoMax: 65 };
}

// ---- Offer (admin drafts, shares with the founder on purpose; the founder accepts into their own Fundraising tab) ----

/** Indian instruments an offer can use; they match the rupee instruments in core/raise.ts. */
export const BACKED_OFFER_INSTRUMENTS = [
  { id: 'ccps', label: 'Priced round in preference shares (CCPS)', valuation: 'Pre-money valuation' },
  { id: 'priced', label: 'Priced round in equity shares', valuation: 'Pre-money valuation' },
  { id: 'ccd', label: 'Convertible debentures (CCD)', valuation: 'Valuation cap' },
  { id: 'isafe', label: 'iSAFE note', valuation: 'Valuation cap' },
] as const;
export type BackedOfferInstrument = (typeof BACKED_OFFER_INSTRUMENTS)[number]['id'];

/** Proposed terms, in rupees. Not a contract: the founder and their lawyer or CA settle the documents. */
export interface BackedOffer {
  instrument: BackedOfferInstrument; amount: number; valuation: number | null; note: string; at: string; by: string;
  /** Set when the reviewer chose to show this offer to the founder, after it was last changed. */
  sharedAt: string | null;
  /** Set when the founder accepted it into their Fundraising tab. */
  acceptedAt: string | null;
}

/** What the founder reads before accepting. */
export const BACKED_OFFER_TERMS = 'Accepting adds these proposed terms to your Fundraising tab, with SIXXAB Investing as a committed investor, so you can work through them with your lawyer or CA. Nothing is signed and no money moves until you both sign the documents.';
