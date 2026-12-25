// The SIXXAB sector platforms built on the SIXXAB Estates model, and the one standard every one of them follows.
// Each sector has its own CRM business line, Home card, live dashboard counts, one-click ads and outreach presets,
// a closed page in English, Hindi and Marathi until it opens, a doc and tests. tests/sectors.test.ts fails the build
// when a sector in this list skips a step that must be done now, so a new platform (Energy, Labs, Freight, Skills,
// Kitchens, Junction) follows the standard from its first commit: add it here, then add what the test asks for.
// The status of each step is recorded honestly: "done", "part" (started, with a note) or "todo" (with a note).
import type { BUSINESS_LINES } from './business-line.js';

export type SectorLine = (typeof BUSINESS_LINES)[number];

/** The twelve steps of the SIXXAB platform standard, in order. */
export const STANDARD = [
  { id: 'master', name: 'Master and prospects', what: 'A CRM business line and a prospect list for the project.' },
  { id: 'site', name: 'Site and switches', what: 'A page at sixxab.ai/name with public and liveRecords switches, out of search with a "not open yet" page until launch.' },
  { id: 'rules', name: 'Rules pack', what: 'A pack per state or country marking each income as open, licence first, lawyer first or never, plus an advert checker.' },
  { id: 'server', name: 'Server and sign-in', what: 'A signed-in /api route with desks for each role, the rules enforced on the server and in Postgres.' },
  { id: 'erasable', name: 'Erasable contacts', what: 'Names and phone numbers in a table that can be erased, never in the append-only audit log.' },
  { id: 'agents', name: 'Agent team', what: 'The agents in core/agents.ts so they can run; they only draft and a person approves.' },
  { id: 'dashboards', name: 'Dashboards', what: 'A dashboard for each role and an admin page with the six launch checks.' },
  { id: 'growth', name: 'Growth hooks', what: 'Home card, live dashboard counts, one-click ads and outreach presets, enquiries as CRM leads, a landing tile once open.' },
  { id: 'languages', name: 'Languages', what: 'English, Hindi and Marathi.' },
  { id: 'design', name: 'Design', what: 'The SIXXAB brand rules (Astryx, Hallmark, Hairline, Unslop; 21st.dev once its key is in) and the ad poster frame.' },
  { id: 'data', name: 'Data', what: 'Public sources only, each licence noted, no personal names or phone numbers.' },
  { id: 'launch', name: 'Docs, tests and launch', what: 'A doc and tests, then lawyer and privacy checks, a pilot, and only then the public switch.' },
] as const;
export type StepId = (typeof STANDARD)[number]['id'];
export type StepState = 'done' | 'part' | 'todo';
export interface StepStatus { state: StepState; note?: string }

/** What a visitor sees today. open = pages work but stay out of search; closed = a "not open yet" page; demo = sample pages. */
export type SectorStage = 'open' | 'closed' | 'demo';

export interface Sector {
  id: string;
  line: SectorLine;
  name: string;
  path: string;
  stage: SectorStage;
  /** One line for the Home card: who it serves and how SIXXAB earns. */
  pitch: string;
  /** Audit actions this sector records, by prefix, so the live dashboard can count its activity. */
  events: string[];
  steps: Record<StepId, StepStatus>;
}

const done: StepStatus = { state: 'done' };
const growthDone: StepStatus = { state: 'part', note: 'Home card, live dashboard counts and one-click presets are in; enquiries reach the CRM once the server route is built; landing tile once open.' };
const closedSite: StepStatus = { state: 'done', note: 'Closed page in English, Hindi and Marathi.' };
const noServer: StepStatus = { state: 'todo', note: 'Sample records only; no server route yet (Wave 2).' };
const noErase: StepStatus = { state: 'todo', note: 'Needs the shared erasable contacts table before any real person is saved (Wave 2).' };
const postsOnly: StepStatus = { state: 'part', note: 'Closed page and drafted posts in Hindi and Marathi; the app screens are in English.' };
const designCheck: StepStatus = { state: 'part', note: 'Own colours and fonts; a look against the four design kits is still to do.' };
const lawyer: StepStatus = { state: 'part', note: 'Doc and tests done; lawyer, privacy, pilot and the public switch are the owner\'s decisions.' };

export const SECTORS: Sector[] = [
  {
    id: 'estates', line: 'SIXXAB Estates', name: 'SIXXAB Estates', path: '/estates', stage: 'open',
    pitch: 'Homes, builders, rentals and construction across India, earning 5 to 10% on deals',
    events: ['estates.'],
    steps: {
      master: done, site: { state: 'done', note: 'Open, out of search until "public" is set.' }, rules: done,
      server: { state: 'part', note: 'Signed-in /api/estates; the rules are in server code, not yet in Postgres.' },
      erasable: { state: 'todo', note: 'Records are audit events; withdrawing hides details but the CRM lead stays (Wave 2).' },
      agents: done, dashboards: done,
      growth: { state: 'done', note: 'Landing tile, Home card, live dashboard counts, one-click presets; requests land in the CRM under SIXXAB Estates.' },
      languages: { state: 'done', note: 'English, Hindi and Marathi on the main screens.' },
      design: designCheck, data: done, launch: lawyer,
    },
  },
  {
    id: 'tech', line: 'SIXXAB Tech', name: 'SIXXAB Tech', path: '/tech', stage: 'closed',
    pitch: 'IT services marketplace: briefs, proposals and engineers, earning 5 to 10% on paid milestones',
    events: ['tech.'],
    steps: {
      master: done, site: closedSite, rules: done,
      server: { state: 'part', note: 'Signed-in /api/tech with gates in server code, not yet in Postgres.' },
      erasable: noErase,
      agents: { state: 'todo', note: 'Agent cards are in core/tech.ts but not in core/agents.ts, so none runs yet.' },
      dashboards: done, growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer,
    },
  },
  {
    id: 'health', line: 'SIXXAB Health', name: 'SIXXAB Health', path: '/health', stage: 'closed',
    pitch: 'Healthcare marketplace: patient search, hospital desks and supplies, earning only on supplies sold to hospitals',
    events: ['care.', 'health.'],
    steps: {
      master: done, site: closedSite, rules: done,
      server: { state: 'done', note: 'Pilot desks at /health/desk with the rules in Postgres; samples only.' },
      erasable: { state: 'done', note: 'Erasing blanks a person\'s details in one step.' },
      agents: { state: 'part', note: 'Agent cards in core/health.ts, not yet in core/agents.ts.' },
      dashboards: done, growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer,
    },
  },
  {
    id: 'agri', line: 'SIXXAB Agri', name: 'SIXXAB Agri', path: '/agri', stage: 'closed',
    pitch: 'Agri marketplace: prices after transport, crop lots matched with buyers, supplies and storage; nothing taken from farmers',
    events: ['agri.'],
    steps: {
      master: done, site: closedSite, rules: done, server: noServer, erasable: noErase,
      agents: { state: 'part', note: 'Agent cards in core/agri.ts, not yet in core/agents.ts.' },
      dashboards: { state: 'part', note: 'Role dashboards and launch checks on sample records.' },
      growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer,
    },
  },
  {
    id: 'finserv', line: 'SIXXAB Finserv', name: 'SIXXAB Finserv', path: '/finserv', stage: 'closed',
    pitch: 'Banking and insurance: branch search, loans compared by yearly cost, desks for advisers and small banks',
    events: ['finserv.'],
    steps: {
      master: done, site: closedSite, rules: done, server: noServer, erasable: noErase,
      agents: { state: 'part', note: 'Agent cards in core/finserv.ts, not yet in core/agents.ts.' },
      dashboards: { state: 'part', note: 'Role dashboards and launch checks on sample records.' },
      growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer,
    },
  },
  {
    id: 'bazaar', line: 'SIXXAB Bazaar', name: 'SIXXAB Bazaar', path: '/bazaar', stage: 'closed',
    pitch: 'Retail and wholesale trade: buying requests with quotes on true cost, stock and credit desks, fixed monthly fees',
    events: ['bazaar.'],
    steps: {
      master: done, site: closedSite, rules: done, server: noServer, erasable: noErase,
      agents: { state: 'todo', note: 'Agent cards in core/bazaar.ts, not in core/agents.ts, so "Write a draft" does nothing yet.' },
      dashboards: { state: 'part', note: 'Role dashboards and launch checks on sample records.' },
      growth: growthDone,
      languages: { state: 'part', note: 'Closed page in Hindi and Marathi; the app screens are in English.' },
      design: designCheck, data: done, launch: lawyer,
    },
  },
  {
    id: 'campus', line: 'SIXXAB Campus', name: 'SIXXAB Campus', path: '/campus', stage: 'demo',
    pitch: 'Education directory, campaign studio and agent desk for colleges and coaching, demo stage',
    events: ['campus.'],
    steps: {
      master: done,
      site: { state: 'part', note: 'A demo page out of search, with no switches; the unmerged campus-forms branch adds a closed mode and forms.' },
      rules: done,
      server: { state: 'todo', note: 'No server route on main; the campus-forms branch adds one.' },
      erasable: noErase,
      agents: { state: 'part', note: 'Agent roles in core/campus.ts, not yet in core/agents.ts.' },
      dashboards: { state: 'part', note: 'Sample dashboards only.' },
      growth: growthDone,
      languages: { state: 'todo', note: 'English only; Hindi and Marathi come with the campus-forms merge.' },
      design: designCheck, data: done, launch: lawyer,
    },
  },
];

/** Steps that must be done for every sector now (Wave 1). The rest may be "part" or "todo" with a note. */
export const REQUIRED_NOW: StepId[] = ['master', 'rules', 'data'];

export function sectorOf(line: string): Sector | undefined {
  return SECTORS.find((s) => s.line === line);
}

/** How far one sector is along the standard: done steps out of twelve, and the open steps with their notes. */
export function standardProgress(s: Sector): { done: number; total: number; open: { step: string; state: StepState; note: string }[] } {
  const open = STANDARD.filter((x) => s.steps[x.id].state !== 'done').map((x) => ({ step: x.name, state: s.steps[x.id].state, note: s.steps[x.id].note ?? '' }));
  return { done: STANDARD.length - open.length, total: STANDARD.length, open };
}

/** The audit actions that belong to a sector (for the live dashboard). */
export function sectorOfAction(action: string): Sector | undefined {
  return SECTORS.find((s) => s.events.some((p) => action.startsWith(p)));
}
