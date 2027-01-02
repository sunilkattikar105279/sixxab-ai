// Business lines in the CRM: every SIXXAB lead sits on one board, and its niche starts with the line it was found for,
// like "SIXXAB Money: Financial coaching". The filter reads that prefix so the owner can work one line at a time.
// Two older prefixes from the December prospect files mean the same lines: "AI agency:" is SIXXAB AI and
// "CxO Network:" is SIXXAB CxO. "Library:" is SIXXAB Library (library.sixxab.com) and "sunilkattikar.com:" is Sunil Kattikar,
// the founder site with the book writing and publishing service.
// "SIXXAB Relaunch:" is the audit-and-relaunch service for existing businesses (sixxab.ai/relaunch): search, AI answers,
// website, offer and reviews audited, then relaunched; "Relaunch:", "SEO:" and "AI search:" mean the same.
// "SIXXAB Automation:" is the AI automation projects service (sixxab.ai/automation), delivered by CxO Network pods; "AI automation:" means the same.
// "SIXXAB Modernize:" (working name) is the AI modernization service for US small and mid-size businesses (sixxab.ai/modernize):
// apps, databases, infrastructure, migrations, security, governance and agent teams; "Modernize:", "Modernization:" and "AI modernization:" mean the same.
// "SIXXAB Workforce:" is SIXXAB Workforce AI (sixxab.ai/workforce): supervised AI teams for back-office functions at US companies
// with 20 to 500 staff; "Workforce AI:", "SIXXAB Workforce AI:" and the earlier working name "Autonomous Org:" mean the same (a bare "Workforce:" is too common to mean the service).
// "SIXXAB Money Algo:" is the light algo trading app at algo.sixxab.com (sixxab.ai/algo), in a private pilot: education and
// tools only, orders through the user's own broker, no promised returns and no buy or sell tips.
// "SIXXAB Investing:" is Sunil Kattikar's angel investing arm for Indian consumer brands on SIXXAB Brands (brands.sixxab.ai/brands/backed);
// its working name "Backed by SIXXAB:" (and "Backed:", "Investing:") means the same.
// "SIXXAB Local:" is the west Pune desk for housing societies and homes (sixxab.ai/local); "Local:" means the same.
// The sector platforms built on the SIXXAB Estates model each have their own line (core/sectors.ts lists them): "SIXXAB Estates:",
// "SIXXAB Tech:", "SIXXAB Health:", "SIXXAB Agri:", "SIXXAB Finserv:", "SIXXAB Bazaar:" and "SIXXAB Campus:"; the bare words
// "Estates:", "Agri:", "Finserv:", "Bazaar:" and "Campus:" mean the same. Six supply platforms joined
// core/sectors.ts in January 2027: "SIXXAB Energy:", "SIXXAB Labs:", "SIXXAB Freight:", "SIXXAB Skills:", "SIXXAB Kitchens:"
// and "SIXXAB Junction:" (the joint portal across sectors), with the owner's own spellings ("Estate:", "Kitchen:",
// "Junctions:", "Frieght:", "Bazzar:") meaning the same lines. A lead with no line prefix (older leads, enquiries, contacts added by hand) is "Other".

export const BUSINESS_LINES = ['SIXXAB AI', 'SIXXAB Money', 'SIXXAB Brands', 'SIXXAB School', 'SIXXAB CxO', 'SIXXAB Library', 'Sunil Kattikar', 'SIXXAB Automation', 'SIXXAB Relaunch', 'SIXXAB Modernize', 'SIXXAB Workforce', 'SIXXAB Investing', 'SIXXAB Money Algo',
  'SIXXAB Estates', 'SIXXAB Tech', 'SIXXAB Health', 'SIXXAB Agri', 'SIXXAB Finserv', 'SIXXAB Bazaar', 'SIXXAB Campus', 'SIXXAB Local',
  'SIXXAB Energy', 'SIXXAB Labs', 'SIXXAB Freight', 'SIXXAB Skills', 'SIXXAB Kitchens', 'SIXXAB Junction'] as const;

/** Sector projects that are CRM masters with prospects and presets, before their platform pages join core/sectors.ts. None today: the last six
 *  (Energy, Labs, Freight, Skills, Kitchens, Junction) got their websites on Jan 2, 2027. */
export const PLANNED_SECTOR_LINES: readonly (typeof BUSINESS_LINES)[number][] = [];
export const OTHER_LINE = 'Other';
export const ALL_LINES = 'all';
export type BusinessLine = (typeof BUSINESS_LINES)[number] | typeof OTHER_LINE;

const ALIASES: Record<string, BusinessLine> = {
  'ai agency': 'SIXXAB AI',
  'cxo network': 'SIXXAB CxO',
  library: 'SIXXAB Library',
  'sunilkattikar.com': 'Sunil Kattikar',
  'ai automation': 'SIXXAB Automation',
  automation: 'SIXXAB Automation',
  modernize: 'SIXXAB Modernize',
  modernization: 'SIXXAB Modernize',
  'ai modernization': 'SIXXAB Modernize',
  'workforce ai': 'SIXXAB Workforce',
  'sixxab workforce ai': 'SIXXAB Workforce',
  'autonomous org': 'SIXXAB Workforce',
  'sixxab autonomous org': 'SIXXAB Workforce',
  'money algo': 'SIXXAB Money Algo',
  algo: 'SIXXAB Money Algo',
  'sixxab algo': 'SIXXAB Money Algo',
  investing: 'SIXXAB Investing',
  backed: 'SIXXAB Investing',
  'backed by sixxab': 'SIXXAB Investing',
  relaunch: 'SIXXAB Relaunch',
  seo: 'SIXXAB Relaunch',
  'ai search': 'SIXXAB Relaunch',
  estates: 'SIXXAB Estates',
  agri: 'SIXXAB Agri',
  finserv: 'SIXXAB Finserv',
  bazaar: 'SIXXAB Bazaar',
  campus: 'SIXXAB Campus',
  local: 'SIXXAB Local',
  estate: 'SIXXAB Estates',
  'sixxab estate': 'SIXXAB Estates',
  bazzar: 'SIXXAB Bazaar',
  energy: 'SIXXAB Energy',
  labs: 'SIXXAB Labs',
  freight: 'SIXXAB Freight',
  frieght: 'SIXXAB Freight',
  skills: 'SIXXAB Skills',
  kitchens: 'SIXXAB Kitchens',
  kitchen: 'SIXXAB Kitchens',
  'sixxab kitchen': 'SIXXAB Kitchens',
  junction: 'SIXXAB Junction',
  junctions: 'SIXXAB Junction',
  'sixxab junctions': 'SIXXAB Junction',
};
for (const l of BUSINESS_LINES) ALIASES[l.toLowerCase()] = l;

/** The business line a lead belongs to, from the prefix of its niche ("SIXXAB Money: …"). */
export function businessLineOf(niche: string | null | undefined): BusinessLine {
  const s = (niche ?? '').trim();
  const colon = s.indexOf(':');
  if (colon < 1) return OTHER_LINE;
  const prefix = s.slice(0, colon).trim().replace(/\s+/g, ' ').toLowerCase();
  return ALIASES[prefix] ?? OTHER_LINE;
}

/** True when a lead is in the chosen line; ALL_LINES keeps every lead. */
export function inBusinessLine(c: { niche?: string | null }, line: string): boolean {
  return line === ALL_LINES || businessLineOf(c.niche) === line;
}

/** How many leads each line holds, in the order the filter lists them; Other only when it has leads. */
export function businessLineCounts(contacts: { niche?: string | null }[]): { line: BusinessLine; count: number }[] {
  const n = new Map<BusinessLine, number>();
  for (const c of contacts) {
    const l = businessLineOf(c.niche);
    n.set(l, (n.get(l) ?? 0) + 1);
  }
  const rows: { line: BusinessLine; count: number }[] = BUSINESS_LINES.map((line) => ({ line, count: n.get(line) ?? 0 }));
  if (n.get(OTHER_LINE)) rows.push({ line: OTHER_LINE, count: n.get(OTHER_LINE)! });
  return rows;
}
