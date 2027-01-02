// Business OS phase 4 (Scale): Agent Studio and the workflow map.
// Agent Studio: an owner describes a job in plain words; the studio turns it into a job card (name, goal, steps, what
// good looks like, what to avoid, when it runs) that the owner edits and saves. Running it starts the one Studio role
// card (core/agents.ts, "studio-agent") with the job card as its task, so no new runtime code and the same rules:
// any customer message waits for approval, nothing spends money. A card never grants tools or autonomy.
// The workflow map shows what runs in the business: trigger → agent steps → approval gate → outcome, and whether each
// workflow is on, needs setup or needs a plan.
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import { OsError } from './os-errors.js';
import type { OsAccess, OsModule } from './os-plans.js';

export const STUDIO_EVENTS = ['os.studio.agent', 'os.studio.off'];
export const STUDIO_AGENT_ID = 'studio-agent';
export type Trigger = 'manual' | 'daily' | 'weekly';
export interface JobCard { id: string; name: string; goal: string; steps: string[]; good: string; avoid: string; trigger: Trigger; on: boolean; updatedAt: string }

/** Custom agents per plan. */
export const STUDIO_LIMITS: Record<string, number> = { free: 0, employee: 3, team: 10, partner: 10, founder: 25, growth: 50, enterprise: 200 };
const L = { name: 60, goal: 600, step: 200, steps: 8, good: 300, avoid: 300, describe: 1_500 };
const t = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Turns plain words into a first job card. No AI call: the owner reads and edits it before saving. */
export function draftFromWords(words: string): Omit<JobCard, 'id' | 'on' | 'updatedAt'> {
  const text = String(words ?? '').trim().slice(0, L.describe);
  if (text.length < 15) throw new OsError('Describe the job in a sentence or two');
  const low = text.toLowerCase();
  const trigger: Trigger = /\b(every|each) (day|morning|evening|night)\b|\bdaily\b/.test(low) ? 'daily' : /\b(every|each) (week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\bweekly\b/.test(low) ? 'weekly' : 'manual';
  const parts = text.split(/\n+|(?<=[.!?])\s+|\s*;\s*|,?\s+then\s+/i).map((x) => x.replace(/^[-*\d.)\s]+/, '').trim()).filter((x) => x.length > 3);
  const first = parts[0] ?? text;
  const name = t(first.replace(/^(i want|i need|please|can you|could you)\s+(an? agent (that|to|who)\s+)?/i, '').replace(/[.!?]+$/, ''), L.name);
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1), goal: t(text, L.goal), steps: parts.slice(0, L.steps).map((x) => t(x, L.step)),
    good: 'A clear note I can act on in two minutes, using only facts from my profile and CRM.',
    avoid: 'Inventing prices, discounts, results or customer details; anything that spends money.', trigger,
  };
}

export function cleanCard(input: Record<string, unknown>, prev?: JobCard): JobCard {
  const name = t(input.name ?? prev?.name, L.name);
  const goal = t(input.goal ?? prev?.goal, L.goal);
  if (name.length < 3) throw new OsError('Give the agent a name');
  if (goal.length < 10) throw new OsError('Say what the agent should achieve');
  const steps = (Array.isArray(input.steps) ? input.steps : prev?.steps ?? []).map((x) => t(x, L.step)).filter(Boolean).slice(0, L.steps);
  const trigger: Trigger = ['manual', 'daily', 'weekly'].includes(String(input.trigger)) ? (input.trigger as Trigger) : prev?.trigger ?? 'manual';
  return { id: prev?.id ?? newId(), name, goal, steps, good: t(input.good ?? prev?.good, L.good), avoid: t(input.avoid ?? prev?.avoid, L.avoid), trigger, on: prev?.on ?? true, updatedAt: nowIso() };
}

export function computeStudio(events: Pick<AuditEvent, 'action' | 'detail'>[]): JobCard[] {
  const m = new Map<string, JobCard>();
  for (const e of events) {
    if (e.action === 'os.studio.agent') { const c = e.detail.card as JobCard; m.set(c.id, { ...c, on: true }); }
    else if (e.action === 'os.studio.off') { const c = m.get(String(e.detail.id)); if (c) m.set(c.id, { ...c, on: e.detail.on === true }); }
  }
  return [...m.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export const loadStudio = async (store: Store, orgId: string) => computeStudio(await store.listAuditByActions(orgId, STUDIO_EVENTS));

export async function saveCard(store: Store, orgId: string, access: OsAccess, input: Record<string, unknown>, by: string): Promise<JobCard> {
  const cards = await loadStudio(store, orgId);
  const prev = input.id ? cards.find((c) => c.id === input.id) : undefined;
  if (input.id && !prev) throw new OsError('Agent not found');
  const max = STUDIO_LIMITS[access.plan.id] ?? 0;
  if (!prev && cards.length >= max) throw new OsError(max ? `Your plan includes ${max} custom agents. Upgrade for more.` : 'Agent Studio comes with AI Employee and above. Start your free 14-day trial to use it.');
  const card = cleanCard(input, prev);
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'os.studio.agent', taskId: null, detail: { card, summary: `Custom agent "${card.name}" saved` } });
  return card;
}

export async function switchCard(store: Store, orgId: string, id: string, on: boolean, by: string): Promise<void> {
  if (!(await loadStudio(store, orgId)).some((c) => c.id === id)) throw new OsError('Agent not found');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: 'os.studio.off', taskId: null, detail: { id, on, summary: `Custom agent ${on ? 'switched on' : 'paused'}` } });
}

/** The task text the Studio role card runs with: the owner's job card, plus what to do this time. */
export function goalFor(c: JobCard, extra = ''): string {
  const lines = [
    `Job card: ${c.name}`, `Goal: ${c.goal}`,
    ...(c.steps.length ? ['Steps:', ...c.steps.map((x, i) => `${i + 1}. ${x}`)] : []),
    ...(c.good ? [`What good looks like: ${c.good}`] : []), ...(c.avoid ? [`Avoid: ${c.avoid}`] : []),
    'Approval rule: any message to a customer waits for the owner\'s approval; nothing spends money.',
    ...(extra.trim() ? [`This time: ${t(extra, 500)}`] : []),
  ];
  return lines.join('\n');
}

// ---------- Workflow map ----------

export type FlowStatus = 'on' | 'setup' | 'plan';
export interface FlowStep { kind: 'trigger' | 'agent' | 'gate' | 'outcome'; label: string; agent?: string }
export interface Workflow { id: string; name: string; steps: FlowStep[]; status: FlowStatus; why: string }

const W = (id: string, name: string, needs: OsModule, trigger: string, agents: [string, string][], gate: string, outcome: string, setup?: (ctx: MapContext) => string | null) => ({ id, name, needs, trigger, agents, gate, outcome, setup });
export interface MapContext { phoneReady: boolean; bookingReady: boolean; reviewLink: boolean; pagesLive: number; payReady: boolean }

const FLOWS = [
  W('lead', 'Never miss a lead', 'inbox', 'Call, WhatsApp, email, chat or form comes in', [['front-desk', 'Front Desk answers and qualifies'], ['speed-to-lead', 'Speed-to-Lead books a time']], 'You approve each reply', 'Booked appointment in the CRM', (c) => (c.phoneReady ? null : 'Connect a phone number (Twilio) for calls and texts; chat, email and forms already work')),
  W('cash', 'Lead to cash', 'crm', 'A deal reaches the proposal stage', [['proposal-writer', 'Proposal Writer drafts the quote'], ['sales-crm', 'Sales CRM follows up']], 'You send the quote link; the customer signs', 'Deal won and paid to your payment link'),
  W('reviews', 'Reputation loop', 'reviews', 'A deal is marked won', [['comment-responder', 'Drafts the review request and replies']], 'You send each request and reply', 'More reviews on your pages', (c) => (c.reviewLink ? null : 'Add your Google review link')),
  W('presence', 'One-click presence', 'pages', 'You pick an edition or ask for a page', [['website-builder', 'Website Builder writes the page']], 'You press Publish', 'A live page with booking and messages', (c) => (c.pagesLive ? null : 'Publish your first page')),
  W('marketing', 'Always-on marketing', 'campaigns', 'Each week', [['cmo', 'CMO plans the month'], ['ads-agent', 'Ads Agent writes the ads']], 'You approve every post and every dollar', 'Leads from social and ads'),
  W('run', 'Run the business', 'crm', 'Every morning', [['morning-briefing', 'Morning briefing'], ['cfo', 'CFO watches cash']], 'You decide', 'A daily brief and a clear plan'),
  W('partner', 'Resell SIXXAB', 'partner', 'A business joins with your link', [['network-coach', 'Partner coach helps you set it up']], 'The business confirms joining', 'A new client and your revenue share'),
];

export function workflowMap(access: OsAccess, ctx: MapContext, cards: JobCard[] = []): Workflow[] {
  const flows: Workflow[] = FLOWS.map((f) => {
    const has = access.modules.includes(f.needs);
    const setup = has && f.setup ? f.setup(ctx) : null;
    return {
      id: f.id, name: f.name, status: !has ? 'plan' : setup ? 'setup' : 'on', why: !has ? 'Comes with a higher plan' : setup ?? 'Running',
      steps: [{ kind: 'trigger', label: f.trigger }, ...f.agents.map(([agent, label]) => ({ kind: 'agent' as const, label, agent })), { kind: 'gate', label: f.gate }, { kind: 'outcome', label: f.outcome }],
    };
  });
  for (const c of cards) flows.push({
    id: `studio-${c.id}`, name: c.name, status: c.on ? 'on' : 'setup', why: c.on ? (c.trigger === 'manual' ? 'Runs when you press Run' : `Set to ${c.trigger}: run it from here`) : 'Paused',
    steps: [{ kind: 'trigger', label: c.trigger === 'manual' ? 'You press Run' : c.trigger === 'daily' ? 'Every day' : 'Every week' }, { kind: 'agent', label: c.name, agent: STUDIO_AGENT_ID }, { kind: 'gate', label: 'You approve any customer message' }, { kind: 'outcome', label: 'A note with the result' }],
  });
  return flows;
}
