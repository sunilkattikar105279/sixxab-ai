// SIXXAB Modernize (working name): the Modernization Scan. Scores a client's apps, databases, servers and manual
// processes for technical debt, risk and running cost, picks one of seven moves for each, groups them into waves and
// works out the business case. Pure functions: the browser tool (src/entries/modernize.ts), the server and the tests
// share this file. It only reads what it is given (an inventory the visitor types or uploads); nothing is stored.
// Every estimate comes with the assumption behind it, so a person can check it before a client sees it.

export type AssetKind = 'app' | 'database' | 'infrastructure' | 'process';
export type Move = 'retain' | 'retire' | 'rehost' | 'replatform' | 'refactor' | 'rebuild' | 'replace';
export type Track = 'automation' | 'strategy' | 'cloud' | 'apps' | 'databases' | 'migrations' | 'security' | 'governance' | 'agents';

export interface Asset {
  name: string;
  kind: AssetKind;
  tech: string;
  /** What the business uses it for, in the client's words. */
  purpose: string;
  ageYears: number;
  users: number;
  /** All-in monthly cost to keep it running: hosting, licences, support people or contractors (USD). */
  monthlyCost: number;
  incidentsPerMonth: number;
  /** 1 = nice to have, 5 = the business stops without it. */
  criticality: number;
  customCode: boolean;
  /** Holds customer, payment or health data. */
  sensitiveData: boolean;
  /** Other systems that depend on this one. */
  dependents: number;
  /** Used rarely or duplicated by another system. */
  lowUse: boolean;
}

export interface Assumptions {
  /** Blended weekly cost of a SIXXAB pod (USD). */
  podWeekly: number;
  /** Share of running cost saved by each move (0..1). */
  saving: Record<Move, number>;
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  podWeekly: 4000,
  saving: { retain: 0, retire: 0.95, rehost: 0.2, replatform: 0.35, refactor: 0.4, rebuild: 0.5, replace: 0.45 },
};

export const MOVES: Record<Move, { label: string; does: string }> = {
  retain: { label: 'Keep', does: 'Keep as it is for now and review next year' },
  retire: { label: 'Retire', does: 'Switch it off and move its few users to a system you already have' },
  rehost: { label: 'Rehost', does: 'Move it to right-sized cloud as it is' },
  replatform: { label: 'Replatform', does: 'Move it with small changes, such as a managed database' },
  refactor: { label: 'Refactor', does: 'Clean up and upgrade the code it already has' },
  rebuild: { label: 'Rebuild', does: 'Rewrite it on a modern stack to do the same business functions, tested side by side' },
  replace: { label: 'Replace', does: 'Swap it for a ready-made service (SaaS) that does the same job' },
};

export const TRACKS: Record<Track, string> = {
  automation: 'AI Automation', strategy: 'AI Strategy', cloud: 'AI-Cloud and infrastructure', apps: 'AI-IT applications',
  databases: 'AI-databases', migrations: 'AI-migrations', security: 'AI-security', governance: 'AI governance', agents: 'Autonomous AI teams',
};

/** Technology that is old or commonly past its maker's support. A hint for the reviewer, never a final word. */
const AGING: [RegExp, string][] = [
  [/\bvb ?6\b|visual basic 6/i, 'Visual Basic 6'], [/classic asp|\basp 3\b/i, 'Classic ASP'], [/foxpro/i, 'FoxPro'],
  [/ms ?access|microsoft access/i, 'Microsoft Access'], [/cobol/i, 'COBOL'], [/as\/?400|\bibm i\b|rpg\b/i, 'AS/400'],
  [/coldfusion/i, 'ColdFusion'], [/silverlight/i, 'Silverlight'], [/\bflash\b/i, 'Flash'], [/angularjs|angular ?1\b/i, 'AngularJS'],
  [/php ?[4-7](\.\d)?\b/i, 'PHP 7 or older'], [/python ?2/i, 'Python 2'], [/java ?[5-8]\b|jdk ?1\.[5-8]/i, 'Java 8 or older'],
  [/\.net framework|\.net [1-4]\b/i, '.NET Framework'], [/windows server 20(0\d|1[0-6])\b/i, 'Windows Server 2016 or older'],
  [/sql server 20(0\d|1[0-6])\b/i, 'SQL Server 2016 or older'], [/oracle ?(8|9|10|11)g?\b/i, 'Oracle 11g or older'],
  [/mysql ?5\.[0-7]/i, 'MySQL 5.7 or older'], [/centos/i, 'CentOS'], [/windows (xp|7|8)\b/i, 'old Windows desktop'],
  [/sharepoint 20(0\d|1[0-6])/i, 'SharePoint 2016 or older'], [/excel|spreadsheet|google sheets/i, 'Spreadsheets'],
];

export function agingTech(tech: string): string | null {
  for (const [re, name] of AGING) if (re.test(tech)) return name;
  return null;
}

const clampNum = (v: unknown, lo: number, hi: number, dflt: number): number => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const yes = (v: unknown): boolean => /^(y|yes|true|1|x)$/i.test(String(v ?? '').trim());
const kindOf = (v: unknown): AssetKind => {
  const s = String(v ?? '').toLowerCase();
  if (/data|db|sql/.test(s)) return 'database';
  if (/infra|server|host|network|cloud|vm|storage/.test(s)) return 'infrastructure';
  if (/process|manual|workflow|spreadsheet/.test(s)) return 'process';
  return 'app';
};
const text = (v: unknown, max: number): string => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Builds a checked asset from loose input (a CSV row or a form). */
export function toAsset(raw: Record<string, unknown>): Asset {
  return {
    name: text(raw.name, 80) || 'Unnamed system',
    kind: kindOf(raw.kind ?? raw.type),
    tech: text(raw.tech ?? raw.technology, 120),
    purpose: text(raw.purpose ?? raw.function ?? raw.business_function, 160),
    ageYears: clampNum(raw.ageYears ?? raw.age ?? raw.age_years, 0, 60, 5),
    users: clampNum(raw.users, 0, 1_000_000, 10),
    monthlyCost: clampNum(raw.monthlyCost ?? raw.monthly_cost ?? raw.cost, 0, 10_000_000, 0),
    incidentsPerMonth: clampNum(raw.incidentsPerMonth ?? raw.incidents ?? raw.incidents_per_month, 0, 1000, 0),
    criticality: Math.round(clampNum(raw.criticality, 1, 5, 3)),
    customCode: yes(raw.customCode ?? raw.custom_code ?? raw.custom),
    sensitiveData: yes(raw.sensitiveData ?? raw.sensitive_data ?? raw.sensitive),
    dependents: clampNum(raw.dependents, 0, 500, 0),
    lowUse: yes(raw.lowUse ?? raw.low_use),
  };
}

export const CSV_HEADERS = ['name', 'kind', 'tech', 'purpose', 'age_years', 'users', 'monthly_cost', 'incidents_per_month', 'criticality', 'custom_code', 'sensitive_data', 'dependents', 'low_use'];

/** Splits one CSV line, honouring double quotes. */
function splitCsv(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** Reads an inventory CSV with a header row. Returns the assets and one line per row it could not use. */
export function parseInventory(csv: string, maxRows = 300): { assets: Asset[]; problems: string[] } {
  const lines = csv.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return { assets: [], problems: ['The file is empty.'] };
  const head = splitCsv(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  if (!head.includes('name')) return { assets: [], problems: ['The first row needs column names, with at least "name".'] };
  const assets: Asset[] = []; const problems: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (assets.length >= maxRows) { problems.push(`Only the first ${maxRows} rows were read.`); break; }
    const cells = splitCsv(lines[i]);
    const row: Record<string, unknown> = {};
    head.forEach((h, j) => { row[h] = cells[j] ?? ''; });
    if (!String(row.name ?? '').trim()) { problems.push(`Row ${i + 1} has no name, so it was skipped.`); continue; }
    assets.push(toAsset(row));
  }
  return { assets, problems };
}

export interface Scored extends Asset {
  debt: number;
  risk: number;
  move: Move;
  tracks: Track[];
  effortWeeks: number;
  savingMonthly: number;
  oneOff: number;
  aging: string | null;
  reasons: string[];
}

/** Scores one system. Debt and risk run 0 to 100; higher is worse. */
export function scoreAsset(a: Asset, as: Assumptions = DEFAULT_ASSUMPTIONS): Scored {
  const aging = agingTech(a.tech);
  const reasons: string[] = [];
  let debt = Math.min(35, a.ageYears * 2.5);
  if (aging === 'Spreadsheets') { debt += 30; reasons.push('Spreadsheets used as a system break easily, are hard to secure and depend on one person.'); }
  else if (aging) { debt += 30; reasons.push(`${aging} is old or commonly past its maker's support (check the exact version).`); }
  if (a.customCode) debt += 10;
  debt += Math.min(15, a.incidentsPerMonth * 3);
  if (a.kind === 'process') { debt += 15; reasons.push('Run by hand, so it is a candidate for automation.'); }
  debt = Math.round(Math.min(100, debt));
  let risk = a.criticality * 9 + Math.min(20, a.incidentsPerMonth * 4) + Math.min(10, a.dependents * 2);
  if (a.sensitiveData) { risk += 15; reasons.push('Holds sensitive data, so security and access checks come first.'); }
  if (aging) risk += 10;
  risk = Math.round(Math.min(100, risk));

  let move: Move;
  if (a.lowUse && a.criticality <= 2) { move = 'retire'; reasons.push('Low use and low importance: switching it off saves the most for the least work.'); }
  else if (debt < 30 && a.incidentsPerMonth <= 1) move = 'retain';
  else if (a.kind === 'process') move = 'rebuild';
  else if (a.kind === 'infrastructure') move = debt >= 60 || aging ? 'replatform' : 'rehost';
  else if (a.kind === 'database') move = aging || debt >= 60 ? 'replatform' : 'refactor';
  else if (!a.customCode) move = 'replace';
  else if (debt >= 60) move = 'rebuild';
  else move = 'refactor';
  if (move === 'replace') reasons.push('Off-the-shelf software: a ready-made service usually does the same job for less.');
  if (move === 'rebuild') reasons.push('Custom and deep in debt: rewriting it to the same business functions costs less over time than patching it.');

  const tracks = new Set<Track>(['strategy', 'governance']);
  if (a.kind === 'process') { tracks.add('automation'); tracks.add('agents'); }
  if (a.kind === 'app') tracks.add('apps');
  if (a.kind === 'database') tracks.add('databases');
  if (a.kind === 'infrastructure') tracks.add('cloud');
  if (['rehost', 'replatform', 'rebuild', 'replace'].includes(move)) tracks.add('migrations');
  if (a.sensitiveData || aging || risk >= 60) tracks.add('security');

  // Pod-weeks of work: a base per move, scaled a little by users and by the systems that depend on it.
  const size = 1 + Math.min(1, Math.log10(Math.max(1, a.users)) / 4) + Math.min(0.5, a.dependents * 0.1);
  const base: Record<Move, number> = { retain: 0, retire: 0.5, rehost: 1, replatform: 2, refactor: 3, rebuild: a.kind === 'process' ? 3 : 6, replace: 2 };
  const effortWeeks = Math.round(base[move] * size * 2) / 2;
  const savingMonthly = Math.round(a.monthlyCost * as.saving[move]);
  return { ...a, debt, risk, move, tracks: [...tracks], effortWeeks, savingMonthly, oneOff: Math.round(effortWeeks * as.podWeekly), aging, reasons };
}

export interface Wave { n: number; name: string; why: string; items: string[]; weeks: number; oneOff: number; savingMonthly: number }

export interface Portfolio {
  scored: Scored[];
  monthlyCostNow: number;
  monthlyCostAfter: number;
  savingMonthly: number;
  oneOff: number;
  /** Months until savings cover the one-off spend, or null when nothing is saved. */
  paybackMonths: number | null;
  avgDebt: number;
  avgRisk: number;
  waves: Wave[];
  tracks: { track: Track; label: string; count: number }[];
  flags: string[];
  assumptions: Assumptions;
}

/** Scores the whole inventory, groups it into three waves and works out the money. */
export function scanPortfolio(assets: Asset[], as: Assumptions = DEFAULT_ASSUMPTIONS): Portfolio {
  const scored = assets.map((a) => scoreAsset(a, as));
  const sum = (f: (s: Scored) => number, list = scored) => list.reduce((t, s) => t + f(s), 0);
  const monthlyCostNow = sum((s) => s.monthlyCost);
  const savingMonthly = sum((s) => s.savingMonthly);
  const oneOff = sum((s) => s.oneOff);
  const active = scored.filter((s) => s.move !== 'retain');
  const quick = active.filter((s) => s.move === 'retire' || ((s.move === 'rehost' || s.move === 'replace') && s.risk < 60));
  const urgent = active.filter((s) => !quick.includes(s) && (s.risk >= 60 || s.aging));
  const rest = active.filter((s) => !quick.includes(s) && !urgent.includes(s));
  const wave = (n: number, name: string, why: string, list: Scored[]): Wave => ({
    n, name, why, items: list.map((s) => s.name), weeks: Math.max(0, ...list.map((s) => s.effortWeeks)), oneOff: sum((s) => s.oneOff, list), savingMonthly: sum((s) => s.savingMonthly, list),
  });
  const waves = [
    wave(1, 'Quick wins', 'Low-risk moves that save money fast and pay for the next waves.', quick),
    wave(2, 'Reduce risk', 'High-risk or aging systems, tested side by side before they switch.', urgent),
    wave(3, 'Modernize the rest', 'The remaining rebuilds, refactors and moves.', rest),
  ].filter((w) => w.items.length);
  const counts = new Map<Track, number>();
  for (const s of scored) for (const t of s.tracks) counts.set(t, (counts.get(t) ?? 0) + 1);
  const flags: string[] = [];
  const sensitiveAging = scored.filter((s) => s.sensitiveData && s.aging).map((s) => s.name);
  if (sensitiveAging.length) flags.push(`Sensitive data on aging technology: ${sensitiveAging.join(', ')}. Review security before any other work.`);
  if (scored.some((s) => s.monthlyCost === 0)) flags.push('Some systems have no monthly cost entered, so savings are understated.');
  const single = scored.filter((s) => s.dependents >= 5).map((s) => s.name);
  if (single.length) flags.push(`Many systems depend on ${single.join(', ')}. Move these last or with extra rollback planning.`);
  return {
    scored, monthlyCostNow, monthlyCostAfter: monthlyCostNow - savingMonthly, savingMonthly, oneOff,
    paybackMonths: savingMonthly > 0 ? Math.round((oneOff / savingMonthly) * 10) / 10 : null,
    avgDebt: scored.length ? Math.round(sum((s) => s.debt) / scored.length) : 0,
    avgRisk: scored.length ? Math.round(sum((s) => s.risk) / scored.length) : 0,
    waves,
    tracks: [...counts].map(([track, count]) => ({ track, label: TRACKS[track], count })).sort((a, b) => b.count - a.count),
    flags, assumptions: as,
  };
}

/** A sample inventory for a 120-person firm, so a visitor can see the scan before typing their own. */
export const SAMPLE_CSV = `name,kind,tech,purpose,age_years,users,monthly_cost,incidents_per_month,criticality,custom_code,sensitive_data,dependents,low_use
Job scheduling app,app,Classic ASP and SQL Server 2012,Book and dispatch field crews,14,60,2800,3,5,yes,yes,3,no
Customer database,database,SQL Server 2012 on a local server,Customer and job history,14,80,1500,1,5,no,yes,5,no
Office file server,infrastructure,Windows Server 2012 in the back office,Shared files and backups,11,120,900,2,3,no,yes,1,no
Quotes spreadsheet,process,Excel workbook emailed around,Price and send quotes,8,12,2400,2,4,no,no,0,no
Accounting,app,QuickBooks Desktop,Invoices and payroll,6,6,600,0,4,no,yes,1,no
Old intranet,app,SharePoint 2013,News and forms,10,15,1400,1,1,no,no,0,yes
Website and hosting,infrastructure,Shared hosting with PHP 5.6,Company website,9,0,350,1,3,yes,no,0,no
Email,app,Microsoft 365,Email and calendars,4,120,2050,0,4,no,yes,2,no`;

export const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

/** A plain-text report a person can check, edit and send. Labelled as an estimate. */
export function reportText(p: Portfolio, client = 'your business'): string {
  const L: string[] = [];
  L.push(`Modernization Scan for ${client} (estimate, to be checked by a SIXXAB engineer)`);
  L.push('');
  L.push(`Systems scanned: ${p.scored.length}. Average debt ${p.avgDebt}/100, average risk ${p.avgRisk}/100.`);
  L.push(`Running cost now: ${usd(p.monthlyCostNow)} a month. After the moves: about ${usd(p.monthlyCostAfter)} a month (${usd(p.savingMonthly)} saved).`);
  L.push(`One-off work: about ${usd(p.oneOff)} at ${usd(p.assumptions.podWeekly)} a pod-week.${p.paybackMonths !== null ? ` Payback in about ${p.paybackMonths} months.` : ''}`);
  L.push('');
  for (const s of p.scored) L.push(`- ${s.name}: ${MOVES[s.move].label} (debt ${s.debt}, risk ${s.risk}). ${s.reasons[0] ?? MOVES[s.move].does}`);
  if (p.waves.length) { L.push(''); L.push('Waves:'); for (const w of p.waves) L.push(`${w.n}. ${w.name}: ${w.items.join(', ')} (about ${w.weeks} weeks, ${usd(w.oneOff)}, saves ${usd(w.savingMonthly)} a month)`); }
  if (p.flags.length) { L.push(''); for (const f of p.flags) L.push(`Note: ${f}`); }
  L.push('');
  L.push('These figures come from the inventory entered and the stated assumptions only. Nothing was read from your systems.');
  return L.join('\n');
}
