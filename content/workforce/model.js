// SIXXAB Workforce AI: the scoring and business-case model shared by the assessment tool (check.html)
// and the client portal (portal.html). Tasks are scored, never people: nothing here holds a person's name.
// Every money figure is an estimate built from the client's own inputs and the default factors below.

/** Share of a task's hours that an autonomous team frees, by class. */
export const FACTORS = { autonomous: 0.8, assisted: 0.4, 'human-led': 0.1, 'human-only': 0 };
export const CLASSES = ['autonomous', 'assisted', 'human-led', 'human-only'];
export const CLASS_LABEL = { autonomous: 'Autonomous', assisted: 'Assisted', 'human-led': 'Human-led', 'human-only': 'Human-only' };
export const CLASS_NOTE = {
  autonomous: 'An agent does it; a person samples the output.',
  assisted: 'An agent drafts; a person approves before it goes out.',
  'human-led': 'A person does it with agent support.',
  'human-only': 'Stays with people.',
};
/** Autonomy level on the SIXXAB platform for each class (L3 runs alone, L2 waits for approval, L1 drafts). */
export const LEVEL = { autonomous: 'L3', assisted: 'L2', 'human-led': 'L1', 'human-only': '-' };

const RANK = { autonomous: 0, assisted: 1, 'human-led': 2, 'human-only': 3 };

/**
 * Class for one task from six 1-5 scores: v volume and repetition, r clarity of rules, d data in digital systems,
 * m cost of a mistake, j need for human judgment or empathy, x customer or money exposure.
 * A floor keeps legally sensitive tasks (hiring, discipline, payments) at or above a class.
 */
export function classify(s, floor) {
  const clamp = (n) => Math.min(5, Math.max(1, Number(n) || 1));
  const a = (clamp(s.v) + clamp(s.r) + clamp(s.d)) / 15;
  const risk = (clamp(s.m) + clamp(s.j) + clamp(s.x)) / 15;
  let c;
  if (risk >= 0.9 || a < 0.35) c = 'human-only';
  else if (a < 0.55) c = 'human-led';
  else if (a >= 0.7 && risk <= 0.4 && clamp(s.x) < 4) c = 'autonomous';
  else c = 'assisted';
  if (floor && RANK[floor] > RANK[c]) c = floor;
  return c;
}

const t = (name, share, v, r, d, m, j, x, floor) => ({ name, share, s: { v, r, d, m, j, x }, ...(floor ? { floor } : {}) });

/** Starting map per function: roles, typical tasks (share of the role's week, %), and the platform agents that form the team. */
export const FUNCTIONS = [
  { key: 'support', name: 'Customer support', supervisor: 'Support lead', agents: ['Support Desk', 'Front Desk', 'Comment Responder'], roles: [
    { name: 'Support agent', fte: 6, cost: 58000, tasks: [t('Answer common questions by email and chat', 35, 5, 4, 5, 2, 2, 4), t('Triage and route tickets', 15, 5, 5, 5, 1, 1, 1), t('Look up order and account status', 20, 5, 5, 5, 1, 1, 3), t('Refunds and credits', 10, 3, 4, 5, 4, 3, 5), t('Upset customers and escalations', 10, 2, 2, 4, 4, 5, 5), t('Update help articles', 10, 3, 4, 5, 2, 2, 1)] },
    { name: 'Support lead', fte: 1, cost: 72000, tasks: [t('Review reply quality', 30, 4, 4, 5, 2, 3, 2), t('Plan shifts and staffing', 20, 4, 4, 5, 2, 2, 1), t('Coach the team', 30, 1, 2, 3, 2, 5, 1), t('Weekly support report', 20, 5, 5, 5, 1, 1, 1)] },
  ] },
  { key: 'finance', name: 'Finance and accounting', supervisor: 'Controller', agents: ['Accounting', 'CFO agent'], roles: [
    { name: 'AP/AR clerk', fte: 2, cost: 58000, tasks: [t('Enter and code supplier invoices', 35, 5, 5, 5, 2, 1, 2), t('Reconcile bank accounts', 20, 5, 5, 5, 2, 1, 1), t('Send payment reminders', 20, 4, 4, 5, 2, 2, 4), t('Review expense claims', 15, 4, 4, 5, 2, 2, 2), t('Approve and release payments', 10, 2, 4, 5, 5, 4, 5, 'human-only')] },
    { name: 'Accountant', fte: 1, cost: 85000, tasks: [t('Month-end close', 40, 3, 4, 5, 3, 3, 2), t('Management reports', 25, 5, 5, 5, 1, 1, 1), t('Negotiate with vendors', 15, 1, 2, 3, 3, 5, 4), t('Tax and audit preparation', 20, 3, 4, 5, 4, 3, 3)] },
  ] },
  { key: 'sales', name: 'Sales operations', supervisor: 'Sales manager', agents: ['Sales CRM', 'CRM Sync', 'Lead Scorer', 'Follow-up Writer', 'Proposal Writer'], roles: [
    { name: 'Sales coordinator', fte: 2, cost: 55000, tasks: [t('Enter and clean CRM data', 30, 5, 5, 5, 1, 1, 1), t('Research and enrich leads', 25, 5, 4, 5, 1, 2, 1), t('Follow-up emails', 25, 4, 4, 5, 2, 2, 4), t('Pipeline reports', 20, 5, 5, 5, 1, 1, 1)] },
    { name: 'Account executive', fte: 2, cost: 95000, tasks: [t('Proposals and quotes', 25, 3, 3, 4, 3, 3, 4), t('Discovery and closing calls', 50, 2, 2, 3, 3, 5, 5), t('Update the CRM after calls', 15, 5, 5, 5, 1, 1, 1), t('Research before calls', 10, 5, 4, 5, 1, 2, 1)] },
  ] },
  { key: 'marketing', name: 'Marketing', supervisor: 'Marketing lead', agents: ['CMO agent', 'Ad Creative Producer', 'Social Publisher', 'Ads Manager'], roles: [
    { name: 'Marketing coordinator', fte: 1, cost: 60000, tasks: [t('Draft social posts', 30, 4, 3, 5, 2, 2, 4), t('Ad and channel reports', 20, 5, 5, 5, 1, 1, 1), t('Set up campaigns', 25, 3, 3, 5, 3, 3, 4), t('Write content and emails', 25, 4, 3, 4, 2, 3, 4)] },
    { name: 'Marketing manager', fte: 1, cost: 90000, tasks: [t('Brand and growth strategy', 40, 1, 1, 3, 3, 5, 3), t('Approve campaigns and creative', 30, 3, 3, 4, 2, 4, 4, 'human-led'), t('Plan the budget', 30, 3, 4, 5, 3, 3, 3)] },
  ] },
  { key: 'hr', name: 'HR administration', supervisor: 'HR manager', agents: ['CHRO agent', 'Onboarding Guide'], roles: [
    { name: 'HR coordinator', fte: 1, cost: 60000, tasks: [t('Onboarding paperwork and checklists', 30, 4, 5, 5, 2, 1, 2), t('Benefits and policy questions', 25, 4, 4, 4, 2, 3, 3), t('Schedule interviews', 20, 4, 5, 5, 1, 1, 2), t('Prepare payroll inputs', 15, 4, 5, 5, 4, 2, 4), t('Screen applications', 10, 4, 3, 4, 4, 4, 3, 'human-led')] },
    { name: 'HR manager', fte: 1, cost: 90000, tasks: [t('Hiring and termination decisions', 30, 1, 2, 3, 5, 5, 5, 'human-only'), t('Employee relations', 40, 1, 1, 2, 4, 5, 3, 'human-only'), t('Update policies', 30, 3, 3, 4, 3, 3, 2)] },
  ] },
  { key: 'ops', name: 'Operations and scheduling', supervisor: 'Operations manager', agents: ['COO agent', 'Milestone Tracker'], roles: [
    { name: 'Operations coordinator', fte: 2, cost: 55000, tasks: [t('Schedule jobs and dispatch', 35, 5, 4, 5, 3, 2, 3), t('Purchase orders and stock', 25, 4, 4, 5, 3, 2, 4), t('Status reports', 20, 5, 5, 5, 1, 1, 1), t('Chase vendors', 20, 4, 4, 5, 2, 2, 3)] },
    { name: 'Site supervisor', fte: 2, cost: 70000, tasks: [t('On-site quality checks', 50, 2, 3, 2, 3, 4, 3), t('Lead the crews', 50, 2, 2, 3, 3, 5, 2)] },
  ] },
  { key: 'it', name: 'IT service desk', supervisor: 'IT lead', agents: ['CTO agent', 'CISO agent'], roles: [
    { name: 'IT support specialist', fte: 1, cost: 70000, tasks: [t('Password resets and access requests', 30, 5, 5, 5, 3, 1, 1, 'assisted'), t('Set up devices', 20, 4, 5, 4, 2, 1, 1), t('Track software licenses', 15, 4, 5, 5, 2, 1, 1), t('Triage incidents', 25, 4, 4, 5, 3, 3, 2), t('Security reviews', 10, 2, 3, 4, 5, 5, 2, 'human-led')] },
  ] },
];

/** A fresh, editable copy of one function template, with each task's class computed. */
export function startFunction(key) {
  const f = FUNCTIONS.find((x) => x.key === key);
  if (!f) throw new Error(`unknown function ${key}`);
  return { key: f.key, name: f.name, supervisor: f.supervisor, agents: [...f.agents], roles: f.roles.map((r) => ({ name: r.name, fte: r.fte, cost: r.cost, tasks: r.tasks.map((x) => ({ name: x.name, share: x.share, s: { ...x.s }, floor: x.floor ?? null, cls: classify(x.s, x.floor) })) })) };
}

const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/** Capacity freed for one role: FTE and yearly value, with the hours mix by class. */
export function roleResult(role) {
  const total = role.tasks.reduce((a, x) => a + Math.max(0, Number(x.share) || 0), 0) || 1;
  const mix = { autonomous: 0, assisted: 0, 'human-led': 0, 'human-only': 0 };
  for (const x of role.tasks) mix[x.cls] += Math.max(0, Number(x.share) || 0) / total;
  const share = CLASSES.reduce((a, c) => a + mix[c] * FACTORS[c], 0);
  const fte = Math.max(0, Number(role.fte) || 0), cost = Math.max(0, Number(role.cost) || 0);
  return { mix, share, fteFreed: fte * share, valueFreed: fte * cost * share, cost: fte * cost, fte };
}

export function functionResult(fn) {
  const roles = fn.roles.map((r) => ({ name: r.name, ...roleResult(r) }));
  const sum = (k) => roles.reduce((a, r) => a + r[k], 0);
  const cost = sum('cost'), fte = sum('fte');
  const mix = {};
  for (const c of CLASSES) mix[c] = fte ? roles.reduce((a, r) => a + r.mix[c] * r.fte, 0) / fte : 0;
  return { key: fn.key, name: fn.name, roles, cost, fte, fteFreed: sum('fteFreed'), valueFreed: sum('valueFreed'), mix };
}

/**
 * SIXXAB prices, Sunil's pick (Dec 30, 2026): a lower fixed fee plus a share of value saved. Awaiting his accountant's and
 * lawyer's check before it is offered. Assessment by size; build = pilot fee for one function, else 60% of the fixed
 * rollout fee; value share = 15% of first-year value the portal shows as realized and the client signs off, with the
 * pilot's total (fee plus share) capped at $25,000. Managed teams are a monthly fee per function.
 */
export const PRICES = { assessSmall: 2500, assessMid: 6000, pilotFee: 9000, pilotCap: 25000, rollout3: 45000, rolloutPerExtra: 25000, rolloutMax: 120000, rolloutShare: 0.6, valueShare: 0.15, managedPerFunction: 3000, toolsPerFunction: 500 };

export function oneTimeCost(nFunctions, staff) {
  const assess = staff > 50 ? PRICES.assessMid : PRICES.assessSmall;
  const n = Math.max(0, nFunctions);
  const fixedRollout = n === 2 ? 30000 : Math.min(PRICES.rolloutMax, PRICES.rollout3 + (n - 3) * PRICES.rolloutPerExtra);
  const build = n === 0 ? 0 : n === 1 ? PRICES.pilotFee : Math.round(fixedRollout * PRICES.rolloutShare);
  return { assess, build, total: assess + build };
}

/** SIXXAB's share of first-year realized value; for a one-function pilot, fee plus share stops at the cap. */
export function valueShareFee(realizedValue, nFunctions) {
  const share = Math.max(0, realizedValue) * PRICES.valueShare;
  return nFunctions === 1 ? Math.min(share, PRICES.pilotCap - PRICES.pilotFee) : share;
}

/**
 * The business case for a set of functions. realize = share of freed capacity that turns into savings or revenue in
 * year 1 (0-1). Payback assumes nothing is realized in months 1-3 and half in months 4-6; the value share is paid on
 * value as it is realized in year 1.
 */
export function businessCase(functions, { staff = 50, realize = 0.6 } = {}) {
  const fns = functions.map(functionResult);
  const valueFreed = fns.reduce((a, f) => a + f.valueFreed, 0);
  const cost = fns.reduce((a, f) => a + f.cost, 0);
  const n = fns.length;
  const run = n * (PRICES.managedPerFunction + PRICES.toolsPerFunction) * 12;
  const one = oneTimeCost(n, staff);
  const shareRealized = valueShareFee(valueFreed * realize, n), shareFull = valueShareFee(valueFreed, n);
  const monthly = valueFreed / 12, runM = run / 12;
  let cum = -one.total, payback = null, shareSoFar = 0;
  for (let m = 1; m <= 36; m++) {
    const f = m <= 3 ? 0 : m <= 6 ? 0.5 : 1;
    const gained = monthly * f;
    let share = 0;
    if (m <= 12) { share = Math.max(0, valueShareFee(shareSoFar / PRICES.valueShare + gained, n) - shareSoFar); shareSoFar += share; }
    cum += gained - share - (m > 3 ? runM : 0);
    if (cum >= 0) { payback = m; break; }
  }
  return {
    functions: fns, cost, valueFreed, sharePct: cost ? round((valueFreed / cost) * 100, 1) : 0,
    fteFreed: round(fns.reduce((a, f) => a + f.fteFreed, 0), 1), run, oneTime: one, shareRealized: round(shareRealized), shareFull: round(shareFull),
    year1Full: round(valueFreed - run - one.total - shareFull), year1Realized: round(valueFreed * realize - run - one.total - shareRealized),
    year2: round(valueFreed - run), payback,
  };
}

/** People options for a role, most preferred first, given how much of the role's week agents free. Never names a person. */
export function peopleOptions(r) {
  const out = [];
  if (r.fte >= 1) out.push('Elevate: one person becomes the autonomous team\'s supervisor or AI operations owner.');
  if (r.share >= 0.15) out.push('Redeploy: move freed hours to growth work such as sales, service upsell or new offers.');
  if (r.share >= 0.25) out.push('Reskill: a SIXXAB School path toward a new role inside the company.');
  if (r.share >= 0.35) out.push('Stop backfilling: leave the role open when someone leaves.');
  if (r.share >= 0.5 && r.fte >= 2) out.push('Reduce: only as the company\'s own decision, with its employment lawyer (WARN notice, age-waiver rules and state law can apply).');
  if (!out.length) out.push('Keep the role as it is; agents support the work.');
  return out;
}

/** Whether the client's systems are ready for agents, or the AI modernization service should come first. */
export function systemsRoute(answer) {
  return answer === 'apis' ? 'ready' : answer === 'exports' ? 'partial' : 'modernize';
}

export const BOOK = 'https://calendar.app.google/NoUzn3rFzoXdmwSh9';
export const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
