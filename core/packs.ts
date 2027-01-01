// Business packs (docs/workflow.md): one checked file per business with its steps, proof, limits and the shared agent role that
// prepares each step. Prices come from the catalogue, never from here or from an agent. Changing a pack is a code change, so an
// agent can never rewrite its own rules.
import { BUSINESSES, type BusinessId } from './local.js';
import { CATALOG } from './local-catalog.js';
import { SMB_KINDS, smbId } from './smb-packs.js';

export const STEPS = ['enquiry', 'visit', 'quote', 'pay', 'deliver', 'review', 'repeat'] as const;
export type StepId = (typeof STEPS)[number];
export type RoleId = 'flow-desk-lead' | 'flow-ops-planner' | 'flow-sales-desk' | 'flow-growth-writer' | 'flow-people-desk' | 'flow-money-desk' | 'flow-site-builder' | 'flow-site-checker';
/** A Homsaya service id, or `own-<kind>` for a small business running its own work. */
export type PackId = string;

export interface Step { role: RoleId; /** Hours before the case counts as late. */ hours: number; prepares: string }
export interface Proof { id: string; label: string }
export interface Pack {
  id: PackId; name: string; version: number;
  /** Who runs it: SIXXAB for Homsaya, or a small business in its own workspace. */
  kind: 'homsaya' | 'business';
  /** Set when only made-up cases may run, with the reason in plain words. */
  locked: string | null;
  does: string; never: string; steps: Record<StepId, Step>;
  /** Its steps in order. Most use all seven. */
  flow: readonly StepId[];
  /** Everything a person must tick before the work can close. */
  proof: Proof[];
  /** AI spending limit for a calendar month, in US dollars, until the owner sets another. */
  budgetUsd: number;
}

const DEFAULT_BUDGET_USD = 5, WARN_SHARE = 0.8;
export const BUDGET = { min: 1, max: 100, warn: WARN_SHARE } as const;

const baseSteps: Record<StepId, Step> = {
  enquiry: { role: 'flow-desk-lead', hours: 4, prepares: 'What the customer needs in one line, what is still unknown, and a short reply asking only for that.' },
  visit: { role: 'flow-ops-planner', hours: 24, prepares: 'The visit or call plan: three time windows to offer, questions to ask, and what to look at.' },
  quote: { role: 'flow-sales-desk', hours: 24, prepares: 'The quote message using only the order lines and total given. An item without a price is marked [PRICE].' },
  pay: { role: 'flow-money-desk', hours: 72, prepares: 'A polite payment message and the invoice lines. Say [PAYMENT LINK] where the link goes.' },
  deliver: { role: 'flow-ops-planner', hours: 72, prepares: 'The work checklist for the person doing the job, in the order they will do it, ending with the proof needed.' },
  review: { role: 'flow-growth-writer', hours: 48, prepares: 'A short request for honest feedback. It asks about problems first and offers nothing in return.' },
  repeat: { role: 'flow-sales-desk', hours: 168, prepares: 'A renewal or next-service message from the price list, or a note that no follow-up is right.' },
};

/** A business in the pilot starts with a smaller limit, because SIXXAB pays for its AI. */
const BUSINESS_BUDGET_USD = 2;

interface Own { does: string; never: string; flow?: StepId[]; proof: [string, string][]; hours?: Partial<Record<StepId, number>> }
const OWN: Record<BusinessId, Own> = {
  press: { does: 'Collects, presses and returns clothes at housing societies.', never: 'Promise to remove stains or repair clothes.', proof: [['count-in', 'Pieces counted at pickup'], ['count-out', 'The same count at delivery']], hours: { deliver: 36 } },
  homsaya: { does: 'Arranges daily home help and a stand-in.', never: 'Recommend, rank or reject a helper, or ask about religion, caste, region or marital status.', proof: [['home-ok', 'The home confirmed the work'], ['helper-ok', 'The helper confirmed hours and pay']] },
  water: { does: 'Logs tanker trips and tank levels for a society.', never: 'Say that water is safe to drink, or accuse a supplier of theft.', proof: [['slips', 'Every tanker slip is on file'], ['report', 'The monthly report was checked against the bills']] },
  waste: { does: 'Checks a society against the 2026 waste rules.', never: 'Give a legal opinion or say a society is approved.', proof: [['checklist', 'The checklist is signed by the assessor'], ['gaps', 'The committee has the list of gaps']] },
  homewatch: { does: 'Visits a locked flat each month for an owner who lives away.', never: 'Arrange entry without the owner’s written permission.', proof: [['video', 'A dated video of the visit is on file'], ['keys', 'The key log is signed']] },
  career: { does: 'Runs practical AI workshops and a skill plan.', never: 'Promise a job, an interview or a salary.', proof: [['attended', 'Attendance is recorded'], ['project', 'The learner has the finished project']] },
  frontdesk: { does: 'Answers calls and messages, books visits and sends reminders for a small business.', never: 'Give medical, legal or money advice, or pretend to be a person.', proof: [['script', 'The client approved the script'], ['log', 'The call or chat log was sent to the client']], hours: { enquiry: 2 } },
  office: { does: 'Drafts notices, minutes, complaints and quote summaries for a society committee.', never: 'Decide a dispute or name a resident in a public notice.', proof: [['approved', 'The committee approved the document'], ['sent', 'The final copy is with the committee']] },
  factory: { does: 'Reads an enquiry, drafts the quote and follows up for a small factory.', never: 'Set or guess a price, or share one customer’s drawing with another.', proof: [['price', 'The factory approved the price'], ['sent', 'The sent version is on file']] },
  energy: { does: 'Compares solar and EV charging offers for a society.', never: 'Promise a saving or a subsidy, or take money from an installer for a better place.', proof: [['site', 'The engineer’s site report is on file'], ['compare', 'The comparison covers the same points for each installer']] },
  maker: { does: 'Runs weekend making projects for children.', never: 'Write to a child. Every message goes to the parent or guardian.', proof: [['consent', 'The parent’s consent is on file'], ['attended', 'Attendance and safe pick-up are recorded']] },
  care: { does: 'Plans calls and visits for older parents.', never: 'Give health advice or judge how someone is doing.', proof: [['visit', 'The visit record is signed'], ['family', 'The family has the update']] },
};

const build = (own: Own) => ({
  version: 1, flow: own.flow ?? STEPS, does: own.does, never: own.never, proof: own.proof.map(([id, label]) => ({ id, label })),
  steps: Object.fromEntries(STEPS.map((s) => [s, { ...baseSteps[s], hours: own.hours?.[s] ?? baseSteps[s].hours }])) as Record<StepId, Step>,
});
export const PACKS: Pack[] = [
  ...BUSINESSES.map((b): Pack => ({ ...build(OWN[b.id]), id: b.id, name: b.name, kind: 'homsaya', locked: b.closed ?? null, budgetUsd: DEFAULT_BUDGET_USD })),
  ...SMB_KINDS.map((k): Pack => ({ ...build(k), id: smbId(k.id), name: k.name[0], kind: 'business', locked: null, budgetUsd: BUSINESS_BUDGET_USD })),
];
export const pack = (id: unknown): Pack | undefined => PACKS.find((p) => p.id === id);

/** `name` is set for a business's own items; Homsaya's come from its catalogue. */
export interface BriefLine { id: string; qty: number; price: number | null; name?: string }
/** The languages a draft can be written in, and how the agent is told. */
export const DRAFT_LANGS = ['en', 'hi', 'mr'] as const;
export type DraftLang = (typeof DRAFT_LANGS)[number];
const IN_WORDS: Record<DraftLang, string> = { en: 'in plain English', hi: 'in simple everyday Hindi, in Devanagari script', mr: 'in simple everyday Marathi, in Devanagari script' };
/** What one step's agent is told. It holds no name, phone or message from the customer, so none can reach the model or the log. */
export function stepGoal(p: Pack, step: StepId, c: { area: string; lines: BriefLine[] }, sentBack: string[] = [], lang: DraftLang = 'en'): string {
  const named = (l: BriefLine) => l.name ?? CATALOG[p.id as BusinessId]?.find((i) => i.id === l.id)?.name[0] ?? l.id, priced = c.lines.filter((l) => l.price !== null);
  const order = c.lines.map((l) => `- ${l.qty} x ${named(l)}: ${l.price === null ? '[PRICE] after a visit' : `₹${l.price * l.qty}`}`);
  const s = p.steps[step];
  return [
    `Business: ${p.name}. ${p.does}`, `Never: ${p.never}`, `Area: ${c.area}.`, ...(order.length ? ['Order, with prices from the price list:', ...order] : ['No items were chosen; the price is not known yet: write [PRICE].']),
    `Total of the priced items: ₹${priced.reduce((n, l) => n + l.price! * l.qty, 0)}.`, `Step: ${step}. Prepare: ${s.prepares}`,
    ...(step === 'deliver' ? [`Proof needed: ${p.proof.map((x) => x.label).join('; ')}.`] : []),
    ...(sentBack.length ? [`The last draft was sent back. Fix this: ${sentBack.join('; ')}.`] : []),
    `Write the draft itself and nothing else, ${IN_WORDS[lang]}, under 180 words. Use [NAME] for the customer. ${lang === 'en' ? '' : 'Keep item names, numbers, ₹ amounts and anything in [BRACKETS] exactly as given. Use common English words people say every day, such as payment or booking, where that is clearer. '}A person reads it before anyone else does.`,
  ].join('\n');
}
