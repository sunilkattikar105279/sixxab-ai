// The Academy practice lab: every lesson's exercise, the quiz and the assignment are worked on a real-life profile, and
// the sixxab.ai agents a fractional CxO uses in that part of the job are put to work in the training.
//
// - A learner keeps one profile (career, proof, target seat, ideal client). A member's starts from their network record and
//   practice plan; the Head of Coaching's starts from the worked-example profile below, so the course can be tried end to end.
// - Exercise answers and assignment drafts are saved per lesson. Nothing here grades: quizzes are scored by academy.ts and
//   assignments wait for the Head of Coaching.
// - The AI parts draft, explain and pre-check. They never grade, approve, certify, send or promise; the daily AI cap and the
//   usage log of practice-ai.ts apply to every call.
// Records are append-only audit events in the network home org, like the rest of the Academy.
import { AGENTS, getAgent } from './agents.js';
import { ALL_MODULES, moduleById, type Module } from './academy.js';
import { NetworkError, type Member } from './network.js';
import { FRACTIONAL_ROLES, roleById, type PracticeProfile } from './practice.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export const LAB_EVENTS = ['network.academy_profile', 'network.academy_exercise'];

// ---------- The learner's real-life profile ----------

export interface LearnerProfile {
  name: string; headline: string; years: number; career: string; proof: string; credentials: string;
  industries: string; targetSeat: string; idealClient: string; offer: string; updatedAt: string;
}

const LIMITS: Record<Exclude<keyof LearnerProfile, 'years' | 'updatedAt'>, number> = {
  name: 80, headline: 160, career: 1500, proof: 1200, credentials: 600, industries: 300, targetSeat: 20, idealClient: 500, offer: 600,
};

/**
 * The Head of Coaching's worked example, from his own career, so every exercise can be tried on a real profile.
 * Kept on the server and sent only to admins. Employer names are left general; he can edit any line on the page.
 */
export const HEAD_OF_COACHING_EXAMPLE: Omit<LearnerProfile, 'updatedAt'> = {
  name: 'Sunil Kattikar',
  headline: 'Technology and AI executive: cloud, AI and platform engineering, 25+ years across the US and India',
  years: 26,
  career: 'Head of Cloud, AI and Platform Engineering at a Fortune 500 US retailer (team of 20 to 50, cloud and infrastructure budget of $5M to $20M). '
    + 'Before that, led a large hybrid cloud modernization at a global payments company with 35+ architects and engineers. '
    + 'About 17 years in transformation consulting at a global IT services firm, with regular pre-sales: RFPs, estimates and client workshops. '
    + 'Founder of SIXXAB AI and BigTech Consulting, which design, build and roll out AI agents that replace expensive consulting work.',
  proof: 'Modernized a hybrid cloud estate for a global payments company. Ran cloud, AI and platform engineering for a Fortune 500 retailer, with regulators and audits. '
    + 'Built the SIXXAB agent platform as a one-person, agent-led company. Trained 300 students on cloud and big data.',
  credentials: 'AWS Solutions Architect, Azure Solutions Architect, Executive MBA, Wharton certificate in the Economics of Blockchain and Digital Assets, Certified CTO.',
  industries: 'Retail, payments and financial services, technology services, SMEs and founders in the US and India',
  targetSeat: 'cto',
  idealClient: 'US and India SMEs and funded startups with $2M to $50M in revenue that need cloud, AI and agents in production without a full-time CTO.',
  offer: 'Fractional CTO and Chief AI Officer: a 30-day technology and AI diagnostic, then one day a week to put agents in production and run the tech team.',
};

export interface LabState {
  profiles: Record<string, LearnerProfile>;
  /** Saved answers per learner, keyed by lesson id or "assignment:<moduleId>". */
  answers: Record<string, Record<string, string>>;
}

export function computeLab(events: AuditEvent[]): LabState {
  const s: LabState = { profiles: {}, answers: {} };
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (!d.memberId) continue;
    if (e.action === 'network.academy_profile' && d.profile) s.profiles[d.memberId] = { ...(d.profile as LearnerProfile), updatedAt: e.at };
    else if (e.action === 'network.academy_exercise' && typeof d.key === 'string') {
      const mine = (s.answers[d.memberId] ??= {});
      if (d.text) mine[d.key] = String(d.text); else delete mine[d.key];
    }
  }
  return s;
}

export async function loadLab(store: Store, orgId: string): Promise<LabState> {
  return computeLab(await store.listAuditByActions(orgId, LAB_EVENTS));
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);

/** The profile a learner works on: what they saved, else a start from their records (or the worked example for the Head of Coaching). */
export function learnerProfile(lab: LabState, userId: string, member: Member | null, practice: PracticeProfile | null, headOfCoaching: boolean): LearnerProfile & { saved: boolean } {
  const saved = lab.profiles[userId];
  if (saved) return { ...saved, saved: true };
  if (!member && headOfCoaching) return { ...HEAD_OF_COACHING_EXAMPLE, updatedAt: '', saved: false };
  return {
    name: member?.name ?? '', headline: member?.headline ?? '', years: member?.yearsExperience ?? 0, career: member?.bio ?? '',
    proof: '', credentials: '', industries: (member?.industries ?? []).join(', '), targetSeat: practice?.primaryRole ?? '',
    idealClient: practice?.idealClient ?? '', offer: practice?.niche ?? '', updatedAt: '', saved: false,
  };
}

export async function saveLearnerProfile(store: Store, orgId: string, userId: string, raw: Record<string, unknown>): Promise<void> {
  const p = {} as Record<string, unknown>;
  for (const [k, max] of Object.entries(LIMITS)) p[k] = clean(raw[k], max);
  p.years = Math.max(0, Math.min(60, Math.round(Number(raw.years) || 0)));
  if (p.targetSeat && !roleById(String(p.targetSeat))) throw new NetworkError('Pick a seat from the list');
  if (String(p.career).length < 40) throw new NetworkError('Add a few lines about your career so the exercises have something real to work on');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: userId, action: 'network.academy_profile', taskId: null, detail: { memberId: userId, profile: p, summary: 'Academy profile saved' } });
}

const lessonIds = new Set(ALL_MODULES.flatMap((m) => m.lessons.map((l) => l.id)));

export async function saveAnswer(store: Store, orgId: string, userId: string, key: unknown, text: unknown): Promise<void> {
  const k = clean(key, 120);
  const ok = lessonIds.has(k) || (k.startsWith('assignment:') && Boolean(moduleById(k.slice(11))));
  if (!ok) throw new NetworkError('That exercise was not found');
  const t = clean(text, 8000);
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: userId, action: 'network.academy_exercise', taskId: null, detail: { memberId: userId, key: k, text: t, summary: t ? 'Exercise answer saved' : 'Exercise answer cleared' } });
}

export function profileLines(p: LearnerProfile): string {
  const seat = roleById(p.targetSeat);
  return [
    p.name && `Name: ${p.name}`, p.headline && `Headline: ${p.headline}`, p.years ? `Years of experience: ${p.years}` : '',
    p.career && `Career: ${p.career}`, p.proof && `Proof (results they can show): ${p.proof}`, p.credentials && `Credentials: ${p.credentials}`,
    p.industries && `Industries: ${p.industries}`, seat ? `Target seat: ${seat.title} (${seat.focus})` : '',
    p.idealClient && `Ideal client: ${p.idealClient}`, p.offer && `Offer: ${p.offer}`,
  ].filter(Boolean).join('\n');
}

// ---------- Agents in the training ----------

/** New agents built for the self-paced practice. Their prompts live here; they draft and coach, never send or grade. */
export const LAB_AGENT_PROMPTS: Record<string, string> = {
  'academy-profile-builder': 'Turn the learner\'s career into a fractional CxO positioning: the seat, the niche, three proof stories written as problem, action and result, and a one-line offer. Use only facts in the profile; mark gaps with [CHECK].',
  'academy-case-builder': 'Build a realistic, fictional client case that fits the learner\'s target seat and ideal client: the company (size, revenue, industry), the people, the numbers that matter, what the owner wants in six months and three hidden problems. Label it fictional. Do not use real company names.',
  'academy-mock-client': 'Play the owner of a company that fits the learner\'s ideal client, on a first discovery call. Open with your situation in three sentences, then answer only what you are asked, raise one real objection about price or time, and end by saying what would make you sign.',
  'academy-precheck': 'Check the learner\'s draft against the rubric. For each rubric line say whether the draft shows it yet, quoting a few words as evidence. Then give the three changes that would improve it most. Never give a grade, a pass or a score: the Head of Coaching decides.',
  'seat-cio': 'Work as a seasoned fractional CIO: the IT estate, business systems, ERP and CRM, vendors and licences, and IT cost per employee.',
  'seat-cdo': 'Work as a seasoned fractional Chief Data Officer: data platform, KPI dictionary, dashboards, data quality and governance, and decisions backed by data.',
  'seat-caio': 'Work as a seasoned fractional Chief AI Officer: the AI opportunity map, use cases with business cases, agents in production, AI policy and governance, and hours saved.',
  'seat-cco': 'Work as a seasoned fractional Chief Customer Officer: the customer journey, onboarding, success playbooks, support model, churn and net revenue retention.',
  'seat-scm': 'Work as a seasoned fractional Chief Supply Chain Officer: suppliers and sourcing, inventory policy, logistics cost, fill rate and supplier risk. Disclose any tie to a vendor; no kickbacks.',
  'seat-esg': 'Work as a seasoned fractional Chief Sustainability Officer: ESG baseline, reduction roadmap and reporting. Every claim needs evidence; rules vary by place; assurance must be independent.',
};

/** The seat agent a role track uses: the existing sixxab.ai CxO agent where there is one, else the new seat agent. */
export const seatAgent = (role: string): string | null => {
  const r = roleById(role);
  if (!r) return null;
  if (r.agent && getAgent(r.agent)) return r.agent;
  return getAgent(`seat-${role}`) ? `seat-${role}` : null;
};

/** The sixxab.ai department agents a seat works with when delivering (phase 4). */
const SEAT_TEAM: Record<string, string[]> = {
  ceo: ['strategy-coach', 'decision-advisor', 'investor-relations'], coo: ['support-desk', 'onboarding-manager', 'milestone-tracker'],
  cfo: ['accountant', 'fundraising', 'offer-pricing'], cto: ['network-solution-architect', 'website-builder', 'sre'],
  cio: ['network-solution-architect', 'business-research'], cmo: ['business-assessor', 'ads-agent', 'social-publisher', 'brand-builder'],
  cro: ['head-of-gtm', 'deal-qualifier', 'sales-crm', 'win-loss'], cdo: ['business-research', 'crm-sync'],
  caio: ['founder-orchestrator', 'network-solution-architect', 'approvals-guardrails'], chro: ['network-recruiter', 'network-coach'],
  ciso: ['approvals-guardrails', 'audit-log'], cpo: ['business-research', 'competitive-intel', 'customer-success'],
  cso: ['competitive-intel', 'business-research', 'decision-advisor'], clo: ['network-contract-drafter', 'compliance-navigator'],
  cco: ['customer-success', 'customer-reply', 'onboarding-manager', 'support-desk'], scm: ['supplier-scout', 'sample-qc', 'category-economist'],
  esg: ['business-research', 'compliance-navigator'],
};

/** Which agents a phase of the job uses, before the seat's own agent and team are added. */
const PHASE_AGENTS: Record<string, string[]> = {
  startup: ['academy-profile-builder', 'niche-offer'],
  struggle: ['offer-pricing', 'brand-builder', 'founder-story'],
  scale: ['icp-builder', 'call-prepper', 'proposal-writer', 'objection-handler', 'academy-mock-client'],
  success: ['fractional-cxo-agent'],
  significance: ['milestone-tracker', 'fractional-cxo-agent'],
  sixxab: ['academy-case-builder', 'decision-advisor'],
  role: ['fractional-cxo-agent'],
};

/** The agents a module puts to work, in order: the phase's agents, the seat agent and team, then the pre-check. */
export function moduleAgents(m: Module, learnerSeat: string): string[] {
  const seat = m.role ?? learnerSeat;
  const out = [...(PHASE_AGENTS[m.phase] ?? [])];
  const sa = seat ? seatAgent(seat) : null;
  if (sa && (m.track === 'role' || m.phase === 'success' || m.phase === 'significance')) out.unshift(sa);
  if (m.track === 'role' && (m.phase === 'success' || m.capstone)) out.push(...(SEAT_TEAM[seat] ?? []));
  if (m.capstone) out.push('academy-case-builder');
  const picked = [...new Set(out)].filter((id) => id !== 'academy-precheck' && getAgent(id)).slice(0, 6);
  return [...picked, 'academy-precheck'];
}

export function labAgentCards(): Record<string, { name: string; job: string; isNew: boolean }> {
  const ids = new Set(ALL_MODULES.flatMap((m) => FRACTIONAL_ROLES.map((r) => moduleAgents(m, r.id))).flat());
  return Object.fromEntries([...ids].map((id) => { const a = getAgent(id)!; return [id, { name: a.name, job: a.job, isNew: id in LAB_AGENT_PROMPTS }]; }));
}

/** The agents of every module for one learner seat (role modules use their own seat). */
export function labAgentsByModule(learnerSeat: string): Record<string, string[]> {
  return Object.fromEntries(ALL_MODULES.map((m) => [m.id, moduleAgents(m, learnerSeat)]));
}

export const ACADEMY_AGENT_IDS = AGENTS.filter((a) => a.id in LAB_AGENT_PROMPTS).map((a) => a.id);
