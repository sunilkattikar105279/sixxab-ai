// The ten dummy users of the SIXXAB Brands test plan. Everything here is made up: names, ideas and addresses
// (all at example.com, which nobody can receive mail for). Unit tests replay their journeys on MemoryStore, the
// browser tests use their onboarding answers, and scripts/seed-staging.ts loads them into a staging database only.
import type { BrandStart } from '../../core/brandstart.js';
import type { BrandMilestone } from '../../core/brandmilestones.js';
import type { BrandPlanId } from '../../core/brandplans.js';

export type PersonaPlan = 'free' | BrandPlanId;
export type PersonaProvider = 'razorpay' | 'stripe' | 'paypal';

export interface BrandPersona {
  id: string;
  /** Made-up display name, always marked as a test user. */
  name: string;
  /** Reserved test address: example.com never delivers mail. */
  email: string;
  /** What the persona is for in the test plan. */
  role: string;
  lang: 'en' | 'hi' | 'mr';
  device: 'desktop' | 'phone';
  page: 'start' | 'full';
  plan: PersonaPlan;
  provider?: PersonaProvider;
  currency?: 'INR' | 'USD';
  /** Onboarding answers, as the brands page sends them through sign-up. */
  brandStart?: BrandStart;
  milestones?: BrandMilestone[];
  /** What happens to the subscription in the journey. */
  billing?: 'active' | 'cancels' | 'renewal-fails';
  admin?: boolean;
  /** No account: a visitor who only uses the public page. */
  anonymous?: boolean;
}

const mail = (tag: string) => `sixxab-test+${tag}@example.com`;

export const PERSONAS: BrandPersona[] = [
  {
    id: 'p1', name: 'Test Founder P1 (honey)', email: mail('p1-honey'), role: 'Idea-stage farm honey founder on the free plan, Marathi, low-end phone',
    lang: 'mr', device: 'phone', page: 'start', plan: 'free',
    brandStart: { category: 'Farm honey', stage: 'Just an idea', budget: 'Under ₹1 lakh', markets: 'India', idea: 'Raw farm honey from our village in jars' },
  },
  {
    id: 'p2', name: 'Test Founder P2 (jaggery)', email: mail('p2-jaggery'), role: 'Jaggery and millets founder on Store (₹100 a month), Hindi, pays by Razorpay UPI (test mode)',
    lang: 'hi', device: 'phone', page: 'start', plan: 'brand-store', provider: 'razorpay', currency: 'INR', billing: 'active',
    brandStart: { category: 'Jaggery', stage: 'Have a product', budget: '₹1 to 5 lakh', markets: 'India', idea: 'Organic jaggery and millet snacks' },
    milestones: ['first-sale'],
  },
  {
    id: 'p3', name: 'Test Founder P3 (personal care)', email: mail('p3-care'), role: 'Personal care founder on Pro (₹499 a month), English desktop, uses agents, approvals and milestones',
    lang: 'en', device: 'desktop', page: 'full', plan: 'brand-pro', provider: 'razorpay', currency: 'INR', billing: 'active',
    brandStart: { category: 'Personal care', stage: 'Already selling', budget: '₹5 to 20 lakh', markets: 'India, Gulf', idea: 'Ayurvedic hair oil and face packs' },
    milestones: ['first-sale', 'repeat-orders'],
  },
  {
    id: 'p4', name: 'Test Founder P4 (home care)', email: mail('p4-homecare'), role: 'Home care brand on three channels on Pro billed yearly (₹4,788): shelf-ready, quick commerce, ONDC, COO agent',
    lang: 'en', device: 'desktop', page: 'full', plan: 'brand-pro-yearly', provider: 'razorpay', currency: 'INR', billing: 'active',
    brandStart: { category: 'Home care', stage: 'Existing business', budget: 'Over ₹20 lakh', markets: 'India', idea: 'Plant-based floor and dish cleaners' },
    milestones: ['first-sale', 'repeat-orders', 'ondc', 'quick-commerce'],
  },
  {
    id: 'p5', name: 'Test Founder P5 (perfume, US)', email: mail('p5-perfume'), role: 'US perfume founder on Free, iPhone: card (Stripe) and PayPal checkout wait for dollar prices',
    lang: 'en', device: 'phone', page: 'full', plan: 'free', provider: 'stripe', currency: 'USD',
    brandStart: { category: 'Perfume', stage: 'Just an idea', budget: '₹1 to 5 lakh', markets: 'US', idea: 'Small-batch attar-inspired perfumes' },
  },
  {
    id: 'p6', name: 'Test Founder P6 (cancels)', email: mail('p6-cancel'), role: 'Founder on Store billed yearly who cancels; the cancel webhook must show the plan as cancelled',
    lang: 'en', device: 'desktop', page: 'start', plan: 'brand-store-yearly', provider: 'razorpay', currency: 'INR', billing: 'cancels',
    brandStart: { category: 'Apparel', stage: 'Have a product', budget: 'Under ₹1 lakh', markets: 'US', idea: 'Block-print cotton scarves' },
  },
  {
    id: 'p7', name: 'Test Founder P7 (renewal fails)', email: mail('p7-renewal'), role: 'Founder on Pro whose renewal payment fails',
    lang: 'en', device: 'desktop', page: 'full', plan: 'brand-pro', provider: 'razorpay', currency: 'INR', billing: 'renewal-fails',
    brandStart: { category: 'Pickles and papad', stage: 'Already selling', budget: '₹1 to 5 lakh', markets: 'India', idea: 'Homemade pickles' },
  },
  {
    id: 'p8', name: 'Visitor P8 (anonymous)', email: '', role: 'Anonymous visitor: 3 free chat answers, 50/50 page split, sharing, all three languages',
    lang: 'en', device: 'phone', page: 'start', plan: 'free', anonymous: true,
  },
  {
    id: 'p9', name: 'Test Founder P9 (second business)', email: mail('p9-other'), role: "Second business that tries to read P3's data; it must see none",
    lang: 'en', device: 'desktop', page: 'full', plan: 'free',
    brandStart: { category: 'Skincare', stage: 'Just an idea', budget: 'Under ₹1 lakh', markets: 'India', idea: 'Herbal soaps' },
  },
  {
    id: 'p10', name: 'Test Admin P10', email: mail('p10-admin'), role: 'Admin who checks sign-up and progress counts, approvals and billing',
    lang: 'en', device: 'desktop', page: 'full', plan: 'free', admin: true,
  },
];

export const persona = (id: string): BrandPersona => {
  const p = PERSONAS.find((x) => x.id === id);
  if (!p) throw new Error(`No persona ${id}`);
  return p;
};

/** Every dummy address is a reserved example.com test address, so a seed can never mail a real person. */
export const isDummyEmail = (e: string): boolean => /^sixxab-test\+[a-z0-9-]+@example\.com$/.test(e);
