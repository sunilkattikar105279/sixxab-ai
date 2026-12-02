// The Ads agent's brief: what the business wants its ads to sell, to whom, for what next step and at what daily budget.
// The owner (the customer) fills it in on the CRM tab, starting from the marketing answers, and approves it. Only an
// approved brief with no gaps goes to the Ads Agent, which writes this round's image and UGC video ads into the ad
// studio queue. The studio makes them with Viewmax; the owner approves each ad; the owner presses Publish on each
// post. Nothing here makes, posts or spends anything. Ad results come back through the funnel: every tracked ad link
// carries the ad's campaign tag, so leads, bookings, shows, wins and revenue add up per ad.
// Everything is an append-only audit event in the business's workspace.
import { newId, nowIso, type Store } from './store.js';
import { FUNNEL_ACTOR, funnelUrl, isQualified, loadAppt, type ApptState } from './appointments.js';
import type { Contact } from './crm.js';
import { adCampaign, UGC_MAX_WORDS, type Allowance, type Creative } from './creatives.js';
import type { Answers } from './marketing.js';

export type AdGoal = 'calls' | 'leads' | 'messages';
export const AD_GOALS: [AdGoal, string][] = [['calls', 'Booked sales calls'], ['leads', 'Enquiries and leads'], ['messages', 'Messages and DMs']];
export const AD_CHANNELS = ['instagram', 'facebook'] as const;
export type AdChannel = (typeof AD_CHANNELS)[number];
/** The daily ad budget most owners start with, in dollars. */
export const DEFAULT_DAILY = 25;

export interface AdBrief {
  offer: string; price: string; audience: string; area: string; goal: AdGoal;
  dailyBudget: number; currency: 'USD' | 'INR'; channels: AdChannel[];
  painPoints: string; proof: string; voice: string; avoid: string;
  /** Links to the business's own photos or videos the studio may use. */
  assets: string[];
  /** How many of each kind to make this round. */
  images: number; ugc: number;
  /** Who presents the UGC videos: age range, look, setting. */
  presenter: string;
  status: 'draft' | 'approved'; savedBy: string; savedAt: string | null; approvedBy: string; approvedAt: string | null;
}

export const BRIEF_EVENTS = ['adbrief.saved', 'adbrief.approved'];

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/[ \t]+/g, ' ').slice(0, max) : '');
const count = (v: unknown, fallback: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback;
};

/** A first brief from what the business already told the marketing assessment. */
export function prefillBrief(a: Answers, currency: 'USD' | 'INR' = 'USD'): AdBrief {
  return {
    offer: text(a.services, 300), price: '', audience: text(a.bestCustomer, 400), area: text(a.location, 120), goal: 'calls',
    dailyBudget: currency === 'INR' ? DEFAULT_DAILY * 80 : DEFAULT_DAILY, currency, channels: ['instagram', 'facebook'],
    painPoints: '', proof: '', voice: text(a.voice, 300), avoid: text(a.avoid, 300), assets: [], images: 3, ugc: 1, presenter: '',
    status: 'draft', savedBy: '', savedAt: null, approvedBy: '', approvedAt: null,
  };
}

/** Only https links with no login or query, five at most. */
export function cleanAssets(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\s+/) : [];
  const out: string[] = [];
  for (const raw of list) {
    try {
      const u = new URL(String(raw).trim());
      if (u.protocol !== 'https:' || u.username || u.password) continue;
      u.search = ''; u.hash = '';
      if (!out.includes(u.toString())) out.push(u.toString());
    } catch { /* not a link */ }
    if (out.length >= 5) break;
  }
  return out;
}

/** Cleans a brief from the form. Unknown fields are dropped; the status always goes back to draft. */
export function cleanBrief(input: Record<string, unknown>, base: AdBrief): AdBrief {
  const currency = input.currency === 'INR' || input.currency === 'USD' ? input.currency : base.currency;
  const [min, max] = currency === 'INR' ? [100, 100_000] : [1, 1_000];
  const budget = Number(input.dailyBudget);
  if (input.dailyBudget !== undefined && (!Number.isFinite(budget) || budget < min || budget > max)) throw new Error(`Set a daily budget between ${min} and ${max} ${currency}`);
  const channels = (Array.isArray(input.channels) ? input.channels : base.channels).filter((c): c is AdChannel => (AD_CHANNELS as readonly string[]).includes(String(c)));
  const goal = AD_GOALS.some(([g]) => g === input.goal) ? input.goal as AdGoal : base.goal;
  const images = count(input.images, base.images, 6);
  const ugc = count(input.ugc, base.ugc, 3);
  if (images + ugc === 0) throw new Error('Ask for at least one image or UGC video');
  return {
    ...base,
    offer: input.offer !== undefined ? text(input.offer, 300) : base.offer,
    price: input.price !== undefined ? text(input.price, 120) : base.price,
    audience: input.audience !== undefined ? text(input.audience, 400) : base.audience,
    area: input.area !== undefined ? text(input.area, 120) : base.area,
    goal, currency, channels: channels.length ? [...new Set(channels)] : ['instagram'],
    dailyBudget: input.dailyBudget !== undefined ? Math.round(budget * 100) / 100 : base.dailyBudget,
    painPoints: input.painPoints !== undefined ? text(input.painPoints, 400) : base.painPoints,
    proof: input.proof !== undefined ? text(input.proof, 400) : base.proof,
    voice: input.voice !== undefined ? text(input.voice, 300) : base.voice,
    avoid: input.avoid !== undefined ? text(input.avoid, 300) : base.avoid,
    assets: input.assets !== undefined ? cleanAssets(input.assets) : base.assets,
    presenter: input.presenter !== undefined ? text(input.presenter, 200) : base.presenter,
    images, ugc, status: 'draft', approvedBy: '', approvedAt: null,
  };
}

/** What the brief still needs, as plain questions to the owner. An approved brief has none. */
export function briefGaps(b: AdBrief): string[] {
  const gaps: string[] = [];
  if (b.offer.length < 5) gaps.push('What are you selling in these ads?');
  if (!b.price) gaps.push('What does it cost, or where does the price start?');
  if (b.audience.length < 5) gaps.push('Who is it for: who buys it and what do they want?');
  if (!b.area) gaps.push('Where are your customers: a city, a country or online anywhere?');
  if (b.ugc > 0 && b.presenter.length < 5) gaps.push('Who should present the UGC videos: their age, look and setting?');
  return gaps;
}

export function computeBrief(events: { action: string; at: string; actor: string; detail: Record<string, unknown> }[], seed: AdBrief): AdBrief {
  let brief = seed;
  for (const e of events) {
    if (e.action === 'adbrief.saved') brief = { ...seed, ...(e.detail.brief as Partial<AdBrief>), status: 'draft', savedBy: e.actor, savedAt: e.at, approvedBy: '', approvedAt: null };
    if (e.action === 'adbrief.approved' && brief.savedAt) brief = { ...brief, status: 'approved', approvedBy: e.actor, approvedAt: e.at };
  }
  return brief;
}

export async function loadBrief(store: Store, orgId: string, answers: Answers, currency: 'USD' | 'INR' = 'USD'): Promise<AdBrief> {
  return computeBrief(await store.listAuditByActions(orgId, BRIEF_EVENTS), prefillBrief(answers, currency));
}

export async function saveBrief(store: Store, orgId: string, input: Record<string, unknown>, current: AdBrief, by: string): Promise<AdBrief> {
  const b = cleanBrief(input, current);
  const { status: _s, savedBy: _b, savedAt: _a, approvedBy: _ab, approvedAt: _aa, ...stored } = b;
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'adbrief.saved', taskId: null, detail: { brief: stored, summary: `Saved the ads brief: ${b.offer.slice(0, 60) || 'no offer yet'}, ${b.dailyBudget} ${b.currency} a day` } });
  return { ...b, savedBy: by, savedAt: nowIso() };
}

/** The owner's yes to the brief. The Ads Agent works only from an approved brief. */
export async function approveBrief(store: Store, orgId: string, current: AdBrief, by: string): Promise<void> {
  if (!current.savedAt) throw new Error('Save the brief first');
  const gaps = briefGaps(current);
  if (gaps.length) throw new Error(`The brief still needs: ${gaps.join(' ')}`);
  if (current.status === 'approved') return;
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'adbrief.approved', taskId: null, detail: { summary: `Approved the ads brief: ${current.images} images and ${current.ugc} UGC videos at ${current.dailyBudget} ${current.currency} a day` } });
}

/** The appointments funnel's link while it is switched on, for ads and posts to send clicks to. */
export async function liveFunnelLink(store: Store, orgId: string): Promise<string | undefined> {
  const f = (await loadAppt(store, orgId)).funnel;
  return f?.on ? funnelUrl(f) : undefined;
}

/** The Ads Agent's task: this round's ads from the approved brief, within what the plan has left this month. */
export function adsAgentGoal(o: { business: string; brief: AdBrief; allowance: Allowance; funnelOn: boolean }): string {
  const b = o.brief;
  const a = o.allowance;
  const images = Math.min(b.images, Math.max(0, a.images - a.usedImages));
  const ugc = Math.min(b.ugc, Math.max(0, a.videos - a.usedVideos));
  const step = b.goal === 'calls' ? (o.funnelOn ? 'book a call through the qualifying page' : 'book a call') : b.goal === 'messages' ? 'send a message' : 'ask for a quote or more information';
  const cta = b.goal === 'calls' ? 'Book now' : b.goal === 'messages' ? 'Send a message' : 'Get a quote';
  return [
    `Write this round of ads for ${o.business || 'this business'} from the owner's approved brief, and queue each one for the studio with save_creative_brief.`,
    `Make ${images} image ad${images === 1 ? '' : 's'} (kind image, format 4:5) and ${ugc} UGC video ad${ugc === 1 ? '' : 's'} (kind ugc).${images < b.images || ugc < b.ugc ? ' That is all the plan has left this month.' : ''}`,
    `Offer: ${b.offer}. Price: ${b.price}. For: ${b.audience}. Where: ${b.area}. The next step for a viewer: ${step}. Use the button "${cta}".`,
    b.painPoints ? `What the customer struggles with: ${b.painPoints}.` : '',
    b.proof ? `Proof the owner gave, the only proof you may use: ${b.proof}.` : 'The owner gave no proof, results or reviews, so claim none.',
    b.voice ? `Voice: ${b.voice}.` : '',
    b.avoid ? `Never say or show: ${b.avoid}.` : '',
    ugc ? `UGC presenter: ${b.presenter}. Put the presenter, the setting and the mood in each UGC brief. Each script is what they say to camera: ${UGC_MAX_WORDS} words at most, a hook, the offer and the next step, said the way a real customer talks.` : '',
    images ? 'Give each image a different angle: the problem, the result the customer wants, and the offer itself. No on-screen text beyond a short headline; no real brand logos.' : '',
    `Mention no price except "${b.price}", and invent no results, numbers, reviews, awards or guarantees.`,
    'Write a headline of up to 8 words and one or two sentences of ad text for each ad. Then reply with one line per ad you queued.',
  ].filter(Boolean).join('\n');
}

export interface AdResult {
  creativeId: string; campaign: string; kind: Creative['kind']; headline: string; status: Creative['status'];
  leads: number; qualified: number; booked: number; showed: number; won: number; revenue: number;
}

/** Per ad: funnel leads whose first visit carried the ad's campaign tag, and how far each got. Plus one row for leads from no tracked ad. */
export function adResults(state: Pick<ApptState, 'quals' | 'appts'>, contacts: Pick<Contact, 'id' | 'stage' | 'value'>[], creatives: Creative[]): { rows: AdResult[]; untracked: Omit<AdResult, 'creativeId' | 'campaign' | 'kind' | 'headline' | 'status'> } {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const first = new Map<string, string>();
  for (const q of state.quals) if (q.by === FUNNEL_ACTOR && !first.has(q.contactId) && byId.has(q.contactId)) first.set(q.contactId, q.campaign);
  const tally = (ids: string[]) => {
    const booked = ids.filter((id) => state.appts.some((a) => a.contactId === id && (a.status === 'booked' || a.outcome)));
    const won = ids.filter((id) => byId.get(id)?.stage === 'won');
    return {
      leads: ids.length, qualified: ids.filter((id) => isQualified(state as ApptState, id)).length, booked: booked.length,
      showed: ids.filter((id) => state.appts.some((a) => a.contactId === id && a.outcome === 'showed')).length,
      won: won.length, revenue: won.reduce((s, id) => s + (byId.get(id)?.value ?? 0), 0),
    };
  };
  const tags = new Map(creatives.map((c) => [adCampaign(c.id), c]));
  const groups = new Map<string, string[]>();
  const untracked: string[] = [];
  for (const [contactId, campaign] of first) {
    if (tags.has(campaign)) groups.set(campaign, [...(groups.get(campaign) ?? []), contactId]);
    else untracked.push(contactId);
  }
  const rows = creatives.filter((c) => c.status === 'approved' || groups.has(adCampaign(c.id))).map((c) => ({
    creativeId: c.id, campaign: adCampaign(c.id), kind: c.kind, headline: c.headline || c.brief.slice(0, 50), status: c.status, ...tally(groups.get(adCampaign(c.id)) ?? []),
  }));
  return { rows, untracked: tally(untracked) };
}
