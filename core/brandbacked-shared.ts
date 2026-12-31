// Backed by SIXXAB: the stage bands and the application's shape, kept apart from brandbacked.ts so the browser can import them.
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
