// The agent teams of the sector platforms (SIXXAB platform standard, step 6). Each sector keeps its team in its own rules
// file (core/tech.ts, core/health.ts, core/agri.ts, core/finserv.ts, core/bazaar.ts, core/campus.ts, and the six supply platforms on core/supply-kit.ts); this turns them
// into role cards so the same agents can run inside a workspace. Like every SIXXAB agent they only draft: they read,
// remember and write notes, and a person sends, posts, pays or signs. Each card carries its sector's own "never" rules.
import type { RoleCard } from './types.js';
import { AGENTS as TECH } from './tech.js';
import { AGENTS as HEALTH } from './health.js';
import { AGENTS as AGRI } from './agri.js';
import { AGENTS as FINSERV } from './finserv.js';
import { AGENTS as BAZAAR } from './bazaar.js';
import { AGENTS as CAMPUS } from './campus.js';
import { AGENTS as ENERGY } from './energy.js';
import { AGENTS as LABS } from './labs.js';
import { AGENTS as FREIGHT } from './freight.js';
import { AGENTS as SKILLS } from './skills.js';
import { AGENTS as KITCHENS } from './kitchens.js';
import { AGENTS as JUNCTION } from './junction.js';

export type SectorProduct = 'tech' | 'health' | 'agri' | 'finserv' | 'bazaar' | 'campus' | 'energy' | 'labs' | 'freight' | 'skills' | 'kitchens' | 'junction';

const SHARED = `Be specific and brief. Use the company profile above and "recall" before asking for facts.
Give the source and date for every figure or rule you find; if you cannot find an official source, say so. Where a fact is missing write [CHECK] and say who can confirm it.
Never invent offers, prices, discounts, free trials, guarantees, customer names or statistics, nor reviews, registrations or approvals.
You only draft: you never message, post, pay or sign, and a person sends anything after their own approval. Draft only for people who gave consent.
Legal opinions, tax advice, signatures and payments belong to a qualified person. Finish with a short summary and what is still open.`;

const HOUSE: Record<SectorProduct, { name: string; rules: string }> = {
  tech: { name: 'SIXXAB Tech, an IT services marketplace in India and the US', rules: 'The fee is 5 to 10% of paid milestones only, and none on government work. Never rank a company by what it pays us, never show a rival\'s proposal, and never share an engineer\'s name without consent.' },
  health: { name: 'SIXXAB Health, a healthcare marketplace, India first', rules: 'Never ask for, store or repeat symptoms, diagnoses, test results or health records, and never give medical advice. No commission, lead fee or ranking for patients: fees apply only to supplies sold to hospitals. Medical adverts are informational only, with no claims of outcomes.' },
  agri: { name: 'SIXXAB Agri, an agriculture marketplace for India', rules: 'Nothing is ever taken from a farmer\'s payment: the buyer pays any commission. Never name a pesticide or a dose, never forecast a price and never tell anyone to hold or sell. SIXXAB introduces buyers and sellers; it is not a licensed trading platform.' },
  finserv: { name: 'SIXXAB Finserv, a banking and insurance platform, India first', rules: 'The bank or NBFC pays, never the borrower, and loan money never passes through us. Order offers by yearly cost only. No insurance quotes or sales without a registered partner. Never ask for Aadhaar, PAN, OTPs, passwords or account numbers, and make no decision about a person.' },
  bazaar: { name: 'SIXXAB Bazaar, a retail and wholesale trade platform, India first', rules: 'Sellers pay fixed monthly fees. SIXXAB holds no stock and collects no payment. Matching goes by category, distance and checked papers, never by who pays. Never promise profit or invent a discount.' },
  campus: { name: 'SIXXAB Campus, an education marketplace', rules: 'Never promise admission, a job or a placement, and never quote a ranking we have not checked. Anyone under 18 needs a parent contact. Success fees apply only where the country\'s rules allow them.' },
  energy: { name: 'SIXXAB Energy, a solar, EV charging and battery platform, India first', rules: 'We sell fixed monthly plans. We do not install, sell power or hold project money. Never promise a saving or a subsidy, and never take a fee on a subsidy: say a home may qualify and point to the official scheme.' },
  labs: { name: 'SIXXAB Labs, a supply platform for diagnostic labs, India first', rules: 'Business supplies only. Never ask for, store or repeat patient names, samples, results or referrals, and never give medical advice. No commission, lead fee or paid ranking on patients or tests.' },
  freight: { name: 'SIXXAB Freight, a transport, storage and cold-chain platform, India first', rules: 'We compare quotes and do not book trips, hold freight money or take charge of goods. Shipper and carrier contract with each other. Never promise a delivery time; give the carrier\'s usual transit time.' },
  skills: { name: 'SIXXAB Skills, a training platform for employers, colleges and adult learners, India first', rules: 'Never promise a job, selection or rank. Never pass on a learner\'s phone number or steer a learner for a fee. Anyone under 18 is handled through a parent or the college.' },
  kitchens: { name: 'SIXXAB Kitchens, a supply platform for cloud kitchens, India first', rules: 'We take no food orders. Every food seller must show a valid FSSAI number. Never make a health claim for food and never promise a profit.' },
  junction: { name: 'SIXXAB Junction, which plans projects that need several SIXXAB platforms', rules: 'Split a plan into parts and pass each part to its own platform, under that platform\'s rules. Each supplier signs with and is paid by the customer directly. SIXXAB is never the main contractor and never holds project money.' },
};

interface Source { id: string; name: string; job: string; starter: string; never?: string }

const card = (p: SectorProduct, a: Source, director: string): RoleCard => {
  const id = `${p}-${a.id}`;
  const lead = id === director;
  return {
    id, name: `${a.name} (${p === 'finserv' ? 'Finserv' : p[0].toUpperCase() + p.slice(1)})`, layer: 'department', stage: 1,
    reportsTo: lead ? 'coo' : director, product: p, job: a.job, modelTier: 'worker', tools: ['recall', 'remember', 'write_note'], usesModel: true,
    starter: `${a.starter} Save it as a note.`,
    instructions: `You are the ${a.name} for ${HOUSE[p].name}. ${a.job}${a.never ? ` You never: ${a.never.charAt(0).toLowerCase()}${a.never.slice(1)}.` : ''} ${HOUSE[p].rules}\n${SHARED}`,
  };
};

const team = (p: SectorProduct, list: Source[], lead: string): RoleCard[] => list.map((a) => card(p, a, `${p}-${lead}`));
const fromA = (list: { id: string; name: string; does: string; never: string; ask: string }[]): Source[] => list.map((a) => ({ id: a.id, name: a.name, job: a.does, starter: a.ask, never: a.never }));

export const SECTOR_AGENTS: RoleCard[] = [
  ...team('tech', fromA(TECH), 'director'),
  ...team('health', fromA(HEALTH), 'director'),
  ...team('agri', fromA(AGRI), 'director'),
  ...team('finserv', fromA(FINSERV), 'director'),
  ...team('bazaar', BAZAAR.map((a) => ({ id: String(a.id), name: String(a.name), job: String(a.job), starter: String(a.starter) })), 'desk'),
  ...team('campus', CAMPUS.map((a) => ({ id: a.id, name: a.name, job: a.job, starter: a.starter })), 'desk'),
  ...team('energy', ENERGY, 'desk'),
  ...team('labs', LABS, 'desk'),
  ...team('freight', FREIGHT, 'desk'),
  ...team('skills', SKILLS, 'desk'),
  ...team('kitchens', KITCHENS, 'desk'),
  ...team('junction', JUNCTION, 'desk'),
];
