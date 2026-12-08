// Brand progress a founder marks in the workspace. Kept apart from brandstart.ts so the browser can import it.
export const BRAND_MILESTONES = [
  { id: 'first-sale', label: 'First sale' },
  { id: 'repeat-orders', label: 'Customers reordering' },
  { id: 'ondc', label: 'Live on ONDC' },
  { id: 'quick-commerce', label: 'Live on a quick-commerce app' },
] as const;
export type BrandMilestone = (typeof BRAND_MILESTONES)[number]['id'];
export const isBrandMilestone = (v: unknown): v is BrandMilestone => BRAND_MILESTONES.some((m) => m.id === v);
