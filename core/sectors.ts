// The SIXXAB sector platforms built on the SIXXAB Estates model, and the one standard every one of them follows.
// Each sector has its own CRM business line, Home card, live dashboard counts, one-click ads and outreach presets,
// a closed page in English, Hindi and Marathi until it opens, a doc and tests. tests/sectors.test.ts fails the build
// when a sector in this list skips a step that must be done now, so a new platform
// follows the standard from its first commit: add it here, then add what the test asks for.
// The status of each step is recorded honestly: "done", "part" (started, with a note) or "todo" (with a note).
import type { BUSINESS_LINES } from './business-line.js';

export type SectorLine = (typeof BUSINESS_LINES)[number];

/** The fourteen steps of the SIXXAB platform standard, in order. */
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
  { id: 'sixs', name: '6S stages', what: 'What the platform gives its paying businesses at each 6S stage, Startup ($0) to SIXXAB ($10M a month), shown on the Home card and the platform page.' },
  { id: 'shop', name: 'Brand, catalogue and payment', what: 'Its own mark, a catalogue with prices set on the server, orders a person confirms, and payment on a hosted page. Homsaya (/local) is the pattern.' },
] as const;
export type StepId = (typeof STANDARD)[number]['id'];
export type StepState = 'done' | 'part' | 'todo';
export interface StepStatus { state: StepState; note?: string }

/** What a visitor sees today. open = pages work but stay out of search; closed = a "not open yet" page; demo = sample pages, or a catalogue you can look at but not order from. */
export type SectorStage = 'open' | 'closed' | 'demo';

/**
 * The SIXXAB 6S stages (the owner's growth framework, the same as STAGES in core/journey.ts): each opens at a monthly
 * revenue level. Every sector says what it gives a business on its paying side at each stage, so a builder, IT company,
 * clinic, farmer group, bank, shop or college sees where it is and what opens next. Kept here as plain data so the
 * browser can use it without the journey's store code; tests/sectors.test.ts checks it matches core/journey.ts.
 */
export const SIX_S = [
  { key: 'startup', name: 'Startup', level: '$0', monthUsd: 0 },
  { key: 'struggle', name: 'Struggle', level: '$10K', monthUsd: 10_000 },
  { key: 'scale', name: 'Scale', level: '$50K', monthUsd: 50_000 },
  { key: 'success', name: 'Success', level: '$100K', monthUsd: 100_000 },
  { key: 'significance', name: 'Significance', level: '$1M', monthUsd: 1_000_000 },
  { key: 'sixxab', name: 'SIXXAB', level: '$10M', monthUsd: 10_000_000 },
] as const;
export type SixSKey = (typeof SIX_S)[number]['key'];

/** The 6S stage a business is at from its best recent month of revenue, in US dollars. */
export function sixSFor(monthUsd: number): (typeof SIX_S)[number] {
  let at: (typeof SIX_S)[number] = SIX_S[0];
  for (const x of SIX_S) if (Number.isFinite(monthUsd) && monthUsd >= x.monthUsd) at = x;
  return at;
}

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
  /** Who climbs the 6S stages on this platform: the businesses on its paying side. */
  climbers: string;
  /** What the platform gives that business at each 6S stage. Proposals for the owner to confirm. */
  sixS: Record<SixSKey, string>;
}

const done: StepStatus = { state: 'done' };
const growthDone: StepStatus = { state: 'part', note: 'Home card, live dashboard counts and one-click presets are in; enquiries reach the CRM in their own line through /api/sector once a region opens; landing tile once open.' };
const closedSite: StepStatus = { state: 'done', note: 'Closed page in English, Hindi and Marathi.' };
const noServer: StepStatus = { state: 'part', note: 'Enquiries go through the shared /api/sector route, refused until a region opens; the app screens still use sample records.' };
const noErase: StepStatus = { state: 'part', note: 'The shared sixxab_sector_contacts table can be erased once its migration runs; the CRM copy of a lead still sits in the audit log.' };
const postsOnly: StepStatus = { state: 'part', note: 'Closed page and drafted posts in Hindi and Marathi; the app screens are in English.' };
const designCheck: StepStatus = { state: 'part', note: 'Own colours and fonts; a look against the four design kits is still to do.' };
const SIXS_STEP: StepStatus = { state: 'part', note: 'Offers per 6S stage are written and on the Home card; prices and the page section wait on the owner.' };
const lawyer: StepStatus = { state: 'part', note: 'Doc and tests done; lawyer, privacy, pilot and the public switch are the owner\'s decisions.' };

/** The six supply platforms are built from one kit (docs/supply-platforms.md), so most steps stand at the same place. */
const supplySteps = (never: string): Record<StepId, StepStatus> => ({
  master: done, site: { state: 'done', note: 'Landing page, calculator and catalogue in English, Hindi and Marathi, out of search.' }, rules: done,
  server: { state: 'part', note: 'Orders through /api/shop and launch checks and enquiries through /api/sector, both on the sixxab.ai sign-in, shut until the region opens. Matching requests with suppliers is still done by hand.' },
  erasable: { state: 'part', note: 'Contacts sit in the shared erasable table once migration 0010 runs.' },
  agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
  dashboards: { state: 'part', note: 'An owner\'s desk with the six launch checks, enquiries, rules and advert checker; desks for suppliers and customers are still to do.' },
  growth: { state: 'done', note: 'Landing tile, Home card, live dashboard counts, one-click presets that land on its own page; enquiries and orders reach the CRM in its own line.' },
  languages: { state: 'part', note: 'The site is in English, Hindi and Marathi; a native speaker still has to read it. The owner\'s desk is in English.' },
  design: { state: 'part', note: 'The clean SIXXAB style shared with Health and Bazaar; a look against the four design kits is still to do.' },
  data: { state: 'done', note: 'The calculators use published figures with their source. The charging, lab and freight location lists from the December previews are not published yet.' },
  launch: lawyer, sixs: SIXS_STEP,
  shop: { state: 'part', note: `Six monthly plans with orders and hosted payment are built. Prices wait on the owner, payment waits on the Razorpay keys and the launch checks. ${never}` },
});

export const SECTORS: Sector[] = [
  {
    id: 'estates', line: 'SIXXAB Estates', name: 'SIXXAB Estates', path: '/estates', stage: 'open',
    pitch: 'Homes, builders, rentals and construction across India, earning 5 to 10% on deals',
    events: ['estates.'],
    steps: {
      master: done, site: { state: 'done', note: 'Open, out of search until "public" is set.' }, rules: done,
      server: { state: 'part', note: 'Signed-in /api/estates; the rules are in server code, not yet in Postgres.' },
      erasable: { state: 'part', note: 'Erase on a request blanks it and its CRM lead everywhere, once migration 0007 runs (Wave 3).' },
      agents: done, dashboards: done,
      growth: { state: 'done', note: 'Landing tile, Home card, live dashboard counts, one-click presets; requests land in the CRM under SIXXAB Estates.' },
      languages: { state: 'done', note: 'English, Hindi and Marathi on the main screens.' },
      design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'todo', note: 'Not built. It may sell desks and adverts to builders and agencies. It never takes booking money or a home payment.' },
    },

    climbers: 'Builders, developers and property agencies',
    sixS: { startup: 'Free desk to list registered projects and answer buyer requests', struggle: 'Matched buyer and renter requests plus one-click ads for the first sales', scale: 'Agency desk with staff seats, lead import and agents that draft every reply', success: 'Market analysis and investor matching across tier 1 to 3 cities', significance: 'Construction jobs and launches in many cities with checked partners', sixxab: 'Agent-run workflow across every project, also sold to other agencies' },
  },
  {
    id: 'tech', line: 'SIXXAB Tech', name: 'SIXXAB Tech', path: '/tech', stage: 'demo',
    pitch: 'IT services marketplace: briefs, proposals and engineers, earning 5 to 10% on paid milestones',
    events: ['tech.'],
    steps: {
      master: done, site: closedSite, rules: done,
      server: { state: 'part', note: 'Signed-in /api/tech with gates in server code, not yet in Postgres.' },
      erasable: noErase,
      agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
      dashboards: done, growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'todo', note: 'Not built. Desks and listings can be sold directly. Customer payments to IT companies need a payment partner that pays sellers out.' },
    },

    climbers: 'IT service and software companies',
    sixS: { startup: 'Free profile, checked and matched to briefs that fit its skills', struggle: 'First briefs and paid milestones, with proposals compared fairly', scale: 'Bench engineers lent with consent and checked case studies', success: 'Larger briefs across India and the US', significance: 'Multi-country delivery with CxO Network pods', sixxab: 'Agents run proposals, milestones and reports, people approve' },
  },
  {
    id: 'health', line: 'SIXXAB Health', name: 'SIXXAB Health', path: '/health', stage: 'closed',
    pitch: 'Healthcare marketplace: patient search, hospital desks and supplies, earning only on supplies sold to hospitals',
    events: ['care.', 'health.'],
    steps: {
      master: done, site: closedSite, rules: done,
      server: { state: 'done', note: 'Pilot desks at /health/desk with the rules in Postgres; samples only.' },
      erasable: { state: 'done', note: 'Erasing blanks a person\'s details in one step.' },
      agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
      dashboards: done, growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'todo', note: 'Not built. It may sell hospital supplies and clinic desks only. Patients never pay here.' },
    },

    climbers: 'Clinics, hospitals and medical suppliers',
    sixS: { startup: 'Free clinic desk to answer enquiries, with no patient records kept', struggle: 'Posts checked against the medical advertising rules, plus one-click ads', scale: 'Supply quotes and desks for teams with several doctors', success: 'Hospital desk across branches with staff roles', significance: 'Country partners and a wider supplier network', sixxab: 'Agents draft replies, posts and orders across branches, staff approve' },
  },
  {
    id: 'agri', line: 'SIXXAB Agri', name: 'SIXXAB Agri', path: '/agri', stage: 'closed',
    pitch: 'Agri marketplace: prices after transport, crop lots matched with buyers, supplies and storage; nothing taken from farmers',
    events: ['agri.'],
    steps: {
      master: done, site: closedSite, rules: done, server: { state: 'part', note: 'Signed-in /api/agri price desk at /agri/desk, shut until a state is open; the rules are in server code, not yet in Postgres. Buyers, supplies and storage are still samples.' }, erasable: { state: 'part', note: 'The price desk logs no email, farmer name or phone number; enquiries use the shared contacts table once its migration runs.' },
      agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
      dashboards: { state: 'part', note: 'The price desk has a group view and an admin page on real records; the other dashboards are samples.' },
      growth: growthDone, languages: { state: 'part', note: 'The price desk and preview are in English, Hindi and Marathi; a native speaker still has to read them.' }, design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'todo', note: 'Not built. Farmers stay free, so only buyers, processors and storage partners would pay.' },
    },

    climbers: 'Farmer groups, processors and agri businesses',
    sixS: { startup: 'Prices after transport and matched buyers, free for farmers', struggle: 'Crop lots offered to more buyers, plus supplies quotes', scale: 'Storage and transport partners and a group desk', success: 'Processors and exporters across districts', significance: 'A brand across states through SIXXAB Brands', sixxab: 'Agents run buying, selling and storage, people approve' },
  },
  {
    id: 'finserv', line: 'SIXXAB Finserv', name: 'SIXXAB Finserv', path: '/finserv', stage: 'closed',
    pitch: 'Banking and insurance: branch search, loans compared by yearly cost, desks for advisers and small banks',
    events: ['finserv.'],
    steps: {
      master: done, site: closedSite, rules: done, server: noServer, erasable: noErase,
      agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
      dashboards: { state: 'part', note: 'Role dashboards and launch checks on sample records.' },
      growth: growthDone, languages: postsOnly, design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'todo', note: 'Not built. It may sell the adviser desk. It never takes a loan repayment, premium, deposit or investment.' },
    },

    climbers: 'Advisers, small banks, NBFCs and vendors to banks',
    sixS: { startup: 'Adviser desk with checked adverts', struggle: 'Listed in the loan comparison by yearly cost, paid by the lender', scale: 'Small-bank desk with branch search', success: 'Vendor quotes and campaigns across branches', significance: 'Several states, with registered partners for insurance', sixxab: 'Agents draft adverts, replies and reports, staff approve' },
  },
  {
    id: 'bazaar', line: 'SIXXAB Bazaar', name: 'SIXXAB Bazaar', path: '/bazaar', stage: 'demo',
    pitch: 'Retail and wholesale trade: buying requests with quotes on true cost, stock and credit desks, fixed monthly fees',
    events: ['bazaar.'],
    steps: {
      master: done, site: { state: 'done', note: 'Landing page and catalogue in English, Hindi and Marathi, out of search.' }, rules: done, server: { state: 'part', note: 'Signed-in desks at /bazaar/desk (/api/bazaar) with the rules in Postgres, and drafts that wait for a named person (migrations 0006 and 0008); samples only until its migration runs and the region opens.' }, erasable: noErase,
      agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
      dashboards: { state: 'part', note: 'Shop, seller and admin desks run on the server; stock, credit and campaign screens still use sample records.' },
      growth: growthDone,
      languages: { state: 'part', note: 'Closed page in Hindi and Marathi; the app screens are in English.' },
      design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'part', note: 'Landing page, catalogue, orders and payment are built for six monthly plans. Prices wait on the owner, payment waits on the Razorpay keys and the launch checks. Payments between shops and sellers stay out.' },
    },

    climbers: 'Shops, wholesalers, distributors and brands',
    sixS: { startup: 'Free directory listing and buying requests', struggle: 'Quotes compared on true landed cost, plus a stock desk', scale: 'Credit desk and reorder planning', success: 'Wholesaler desk serving many shops', significance: 'Brand distribution across cities', sixxab: 'Agents run reorders, quotes and campaigns, the owner approves' },
  },
  {
    id: 'campus', line: 'SIXXAB Campus', name: 'SIXXAB Campus', path: '/campus', stage: 'demo',
    pitch: 'Education directory, campaign studio and agent desk for colleges and coaching, demo stage',
    events: ['campus.'],
    steps: {
      master: done,
      site: { state: 'part', note: 'Out of search. The request forms stay closed until every launch check on its desk is ticked.' },
      rules: done,
      server: { state: 'part', note: 'Its own desk runs on /api/campus and quick enquiries on the shared /api/sector route. The desk gates are in server code, not yet in database triggers.' },
      erasable: { state: 'part', note: 'The desk keeps emails and messages only in the erasable table, and people can erase them. The CRM copy of a quick enquiry still sits in the audit log.' },
      agents: { state: 'done', note: 'In core/agents.ts through core/sector-agents.ts, drafts only.' },
      dashboards: { state: 'part', note: 'My desk shows real records; the other dashboards are samples.' },
      growth: growthDone,
      languages: { state: 'todo', note: 'English only. Hindi and Marathi are not started.' },
      design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'todo', note: 'Not built. It may sell listings and campaigns to colleges. Student fees and success fees stay out until a lawyer clears them.' },
    },

    climbers: 'Colleges, universities and coaching centres',
    sixS: { startup: 'Free directory listing', struggle: 'Checked campaigns and fast replies to enquiries', scale: 'Campaign studio and agent desk', success: 'Admissions desk across campuses', significance: 'International partners where the fee rules allow', sixxab: 'Agents run admissions end to end with staff approval' },
  },
  {
    id: 'local', line: 'SIXXAB Local', name: 'Homsaya by SIXXAB', path: '/local', stage: 'demo',
    pitch: 'Neighbourhood services that start in west Pune: ironing, society water, waste, energy and office, home watch, careers, front desk, quotes and maker lab',
    events: ['local.'],
    steps: {
      master: done,
      site: { state: 'part', note: 'Pages are out of search. Every form stays shut until the India checks are ticked and the owner opens that service.' },
      rules: done,
      server: { state: 'part', note: 'Signed-in /api/local for customers, partners and SIXXAB; the job rules are in server code, not yet in Postgres.' },
      erasable: { state: 'part', note: 'Names and phones sit only in the shared erasable table, once migrations 0003 and 0009 run.' },
      agents: { state: 'done', note: 'Eight shared roles in core/pack-agents.ts, one pack for each service in core/packs.ts. Drafts only; a person approves every step.' },
      dashboards: done, growth: growthDone,
      languages: { state: 'part', note: 'Full pages in English, Hindi and Marathi and short pages in nine more languages, all written by Claude; native speakers still have to read them. The portal is in English, Hindi and Marathi.' },
      design: designCheck, data: done, launch: lawyer, sixs: SIXS_STEP,
      shop: { state: 'part', note: 'Twelve portals with catalogue, orders and payment are built. Prices wait on the owner, payment waits on the Razorpay keys and the launch checks.' },
    },

    climbers: 'Local service partners: pressers, plumbers, waste processors, installers and trainers',
    sixS: { startup: 'Free partner profile, checked by a person', struggle: 'First jobs in one society at a time', scale: 'Fixed routes across ten or more societies', success: 'Several services sold to the same society', significance: 'New cities with trained local partners', sixxab: 'Agents plan routes, quotes and follow-up, people approve' },
  },
  {
    id: 'energy', line: 'SIXXAB Energy', name: 'SIXXAB Energy', path: '/energy', stage: 'demo',
    pitch: 'Solar, EV charging, electric fleets and batteries with comparable quotes; fixed monthly plans, no fee on a subsidy',
    events: ['energy.'], steps: supplySteps('It never sells panels, holds project money or takes a fee on a subsidy.'),
    climbers: 'Installers, charging sites and energy suppliers',
    sixS: { startup: 'Supplier listing and a solar payback calculator at no charge', struggle: 'Installer desk: visits, quotes and follow-ups drafted', scale: 'Local solar campaign plus charging and battery listings', success: 'Factory and fleet projects across cities', significance: 'An installer network under one brand across states', sixxab: 'Agents run quotes, follow-up and campaigns, people approve' },
  },
  {
    id: 'labs', line: 'SIXXAB Labs', name: 'SIXXAB Labs', path: '/labs', stage: 'demo',
    pitch: 'Equipment, software and sample transport for diagnostic labs; fixed monthly plans, nothing from patients or referrals',
    events: ['labs.'], steps: supplySteps('It never charges for patients, tests, referrals or results.'),
    climbers: 'Diagnostic labs and the firms that supply them',
    sixS: { startup: 'Supplier listing and an analyser payback calculator at no charge', struggle: 'Lab buying desk with service dates remembered', scale: 'Equipment seller desk and campaigns to labs', success: 'Accreditation paperwork across branches', significance: 'A supply network for labs in several states', sixxab: 'Agents run buying, service and supplies, people approve' },
  },
  {
    id: 'freight', line: 'SIXXAB Freight', name: 'SIXXAB Freight', path: '/freight', stage: 'demo',
    pitch: 'Transport, storage and cold chain with quotes checked against average route costs; fixed monthly plans, no trip booking',
    events: ['freight.'], steps: supplySteps('It never books a trip, holds freight money or takes charge of goods.'),
    climbers: 'Shippers, transporters, warehouses and cold-chain firms',
    sixS: { startup: 'Warehouse listing and a route cost calculator at no charge', struggle: 'Shipper or transporter desk with quotes and reminders', scale: 'Transport campaign and cold chain desk', success: 'Yearly rate requests across many routes', significance: 'A carrier network across states', sixxab: 'Agents run quotes, papers and reminders, people approve' },
  },
  {
    id: 'skills', line: 'SIXXAB Skills', name: 'SIXXAB Skills', path: '/skills', stage: 'demo',
    pitch: 'Trainers, courses and learning tools for employers and colleges; fixed monthly plans, no job promises and no selling of learner contacts',
    events: ['skills.'], steps: supplySteps('It never sells learner contacts or takes a fee for steering a learner.'),
    climbers: 'Training firms, trainers, employers and colleges',
    sixS: { startup: 'Trainer listing and a batch break-even calculator at no charge', struggle: 'Training firm desk: enquiries, batches, attendance', scale: 'Batch campaigns that fill open seats', success: 'Employer and college contracts', significance: 'Training centres across cities under one brand', sixxab: 'Agents run enrolment, follow-up and testing, people approve' },
  },
  {
    id: 'kitchens', line: 'SIXXAB Kitchens', name: 'SIXXAB Kitchens', path: '/kitchens', stage: 'demo',
    pitch: 'Space, equipment, ingredients and packaging for cloud kitchens; fixed monthly plans, no food orders',
    events: ['kitchens.'], steps: supplySteps('It never takes food orders from diners or a share of a meal.'),
    climbers: 'Cloud kitchens, home chefs and their suppliers',
    sixS: { startup: 'Kitchen space listing and a profit-per-order calculator at no charge', struggle: 'Kitchen desk: dish costs, supplier orders, licence dates', scale: 'New kitchen planner and menu campaigns', success: 'Several kitchens run on one desk', significance: 'A kitchen brand across cities through SIXXAB Brands', sixxab: 'Agents run orders, supplies and campaigns, people approve' },
  },
  {
    id: 'junction', line: 'SIXXAB Junction', name: 'SIXXAB Junction', path: '/junction', stage: 'demo',
    pitch: 'One plan across energy, freight, kitchens, labs and skills, split into parts with partners for each; fixed monthly plans',
    events: ['junction.'], steps: supplySteps('It is never the main contractor and never holds project money.'),
    climbers: 'Project owners, developers, industrial parks and partners',
    sixS: { startup: 'Partner listing and a whole-plan calculator at no charge', struggle: 'Project desk: parts, quotes, dates and next steps', scale: 'Partner search for each part of a plan', success: 'Many-site desk for up to ten sites', significance: 'Industrial parks that share power, transport and training', sixxab: 'Agents run every part of a project, people approve' },
  },
];

/** Steps that must be done for every sector now (Wave 1). The rest may be "part" or "todo" with a note. */
export const REQUIRED_NOW: StepId[] = ['master', 'rules', 'data'];

export function sectorOf(line: string): Sector | undefined {
  return SECTORS.find((s) => s.line === line);
}

/** How far one sector is along the standard: done steps out of fourteen, and the open steps with their notes. */
export function standardProgress(s: Sector): { done: number; total: number; open: { step: string; state: StepState; note: string }[] } {
  const open = STANDARD.filter((x) => s.steps[x.id].state !== 'done').map((x) => ({ step: x.name, state: s.steps[x.id].state, note: s.steps[x.id].note ?? '' }));
  return { done: STANDARD.length - open.length, total: STANDARD.length, open };
}

/** The audit actions that belong to a sector (for the live dashboard). */
export function sectorOfAction(action: string): Sector | undefined {
  return SECTORS.find((s) => s.events.some((p) => action.startsWith(p)));
}
