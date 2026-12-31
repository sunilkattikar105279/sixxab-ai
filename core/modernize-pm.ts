// SIXXAB Modernize: Project Desk. The same eight gates, records and weekly health score for every modernization
// project, so one engagement lead can oversee many pods. Pure functions shared by the browser tool and the tests.
// Only a person passes a gate: canPass() lists what still blocks it; it never moves a project by itself.

export type GateId = 'G0' | 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7';
export type Rag = 'green' | 'amber' | 'red';

export const GATES: { id: GateId; name: string; needs: string[] }[] = [
  { id: 'G0', name: 'Intake', needs: ['Fit checked', 'Client sponsor named', 'Budget range known'] },
  { id: 'G1', name: 'Assessment signed off', needs: ['Inventory complete', 'Every system scored', 'Client agrees the findings'] },
  { id: 'G2', name: 'Business case approved', needs: ['Cost today and after agreed', 'Payback accepted by the sponsor'] },
  { id: 'G3', name: 'Roadmap approved', needs: ['A move for every system', 'Waves dated', 'Security and governance baseline agreed'] },
  { id: 'G4', name: 'Build complete', needs: ['Code reviewed by a person', 'Security scan clean', 'Data migration rehearsed'] },
  { id: 'G5', name: 'Tests passed', needs: ['Every Test Lab experiment meets its threshold', 'No guardrail broken'] },
  { id: 'G6', name: 'Cut-over go', needs: ['Rollback plan tested', 'Client sign-off', 'Support rota set'] },
  { id: 'G7', name: 'Closed', needs: ['30 days stable after switch-over', 'Savings measured against the business case', 'Case study asked for'] },
];

export interface Raid { type: 'risk' | 'assumption' | 'issue' | 'dependency'; text: string; owner: string; severity: 'low' | 'medium' | 'high'; open: boolean }
export interface Change { text: string; costUsd: number; days: number; approvedByClient: boolean }

export interface Project {
  id: string;
  name: string;
  client: string;
  tracks: string[];
  lead: string;
  /** The last gate a person passed, or null before intake. */
  gate: GateId | null;
  start: string;
  due: string;
  budget: number;
  spent: number;
  /** Share of planned work done, 0..100, as the pod lead reports it. */
  done: number;
  /** Ticked needs for the next gate, by need text. */
  ticks: Record<string, boolean>;
  raid: Raid[];
  changes: Change[];
  /** Latest Test Lab decision, if any. */
  lab?: 'go' | 'no-go' | 'not enough data';
}

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export function nextGate(p: Project): (typeof GATES)[number] | null {
  const i = p.gate ? GATES.findIndex((g) => g.id === p.gate) + 1 : 0;
  return GATES[i] ?? null;
}

/** What still stops a person from passing the next gate. Empty means it can be passed. */
export function canPass(p: Project): string[] {
  const g = nextGate(p);
  if (!g) return ['The project is closed.'];
  const out = g.needs.filter((n) => !p.ticks[n]).map((n) => `Not ticked: ${n}`);
  const ownerless = p.raid.filter((r) => r.open && r.severity === 'high' && !r.owner.trim());
  if (ownerless.length) out.push(`${ownerless.length} open high risk or issue has no owner`);
  if (g.id === 'G5' && p.lab !== 'go') out.push('The Test Lab decision is not "go"');
  if (p.changes.some((c) => !c.approvedByClient)) out.push('A scope change waits for client approval');
  return out;
}

/** Passes the next gate when nothing blocks it. The caller is a person pressing a button. */
export function passGate(p: Project): Project {
  const g = nextGate(p);
  if (!g) throw new Error('The project is closed.');
  const blockers = canPass(p);
  if (blockers.length) throw new Error(blockers.join('; '));
  return { ...p, gate: g.id, ticks: {} };
}

export interface Health { rag: Rag; score: number; reasons: string[] }

/** Weekly health from schedule, budget burn, open high risks and the Test Lab. */
export function health(p: Project, today: string): Health {
  const reasons: string[] = [];
  let score = 100;
  const total = Math.max(1, days(p.start, p.due));
  const elapsed = Math.min(100, Math.max(0, (days(p.start, today) / total) * 100));
  const behind = elapsed - p.done;
  if (behind > 25) { score -= 35; reasons.push(`Work is ${Math.round(behind)} points behind the calendar`); }
  else if (behind > 10) { score -= 15; reasons.push(`Work is ${Math.round(behind)} points behind the calendar`); }
  if (p.gate !== 'G7' && days(today, p.due) < 0) { score -= 30; reasons.push(`Past its due date by ${-days(today, p.due)} days`); }
  const burn = p.budget > 0 ? (p.spent / p.budget) * 100 : 0;
  if (p.budget > 0 && burn > p.done + 20) { score -= 30; reasons.push(`Spent ${Math.round(burn)}% of budget for ${p.done}% of the work`); }
  else if (p.budget > 0 && burn > p.done + 10) { score -= 12; reasons.push(`Spent ${Math.round(burn)}% of budget for ${p.done}% of the work`); }
  const high = p.raid.filter((r) => r.open && r.severity === 'high').length;
  if (high >= 3) { score -= 25; reasons.push(`${high} open high risks or issues`); }
  else if (high) { score -= 10 * high; reasons.push(`${high} open high risk${high > 1 ? 's' : ''} or issue${high > 1 ? 's' : ''}`); }
  if (p.lab === 'no-go') { score -= 20; reasons.push('The last Test Lab run was "no-go"'); }
  if (p.changes.some((c) => !c.approvedByClient)) { score -= 5; reasons.push('A scope change waits for client approval'); }
  score = Math.max(0, score);
  return { rag: score >= 75 ? 'green' : score >= 50 ? 'amber' : 'red', score, reasons: reasons.length ? reasons : ['On track'] };
}

/** A weekly status note a pod lead can edit before the client sees it. */
export function weeklyStatus(p: Project, today: string): string {
  const h = health(p, today); const g = nextGate(p);
  const open = p.raid.filter((r) => r.open);
  return [
    `${p.name} for ${p.client}: ${h.rag.toUpperCase()} (${h.score}/100), week of ${today}`,
    `Last gate passed: ${p.gate ? GATES.find((x) => x.id === p.gate)?.name : 'none yet'}. Next: ${g ? `${g.id} ${g.name}` : 'closed'}.`,
    `Work done: ${p.done}%. Budget used: ${p.budget ? Math.round((p.spent / p.budget) * 100) : 0}% of $${p.budget.toLocaleString('en-US')}. Due ${p.due}.`,
    `Why: ${h.reasons.join('; ')}.`,
    open.length ? `Open risks and issues: ${open.map((r) => `${r.text} (${r.severity}, ${r.owner || 'no owner'})`).join('; ')}.` : 'No open risks or issues.',
    g ? `To pass ${g.id}: ${canPass(p).join('; ') || 'ready for sign-off'}.` : '',
  ].filter(Boolean).join('\n');
}

/** The portfolio view for the monthly review: red projects first. */
export function portfolio(projects: Project[], today: string): { project: Project; health: Health }[] {
  const order: Record<Rag, number> = { red: 0, amber: 1, green: 2 };
  return projects.map((project) => ({ project, health: health(project, today) }))
    .sort((a, b) => order[a.health.rag] - order[b.health.rag] || a.health.score - b.health.score);
}

export function newProject(name: string, client: string, today: string): Project {
  const due = new Date(Date.parse(today) + 56 * DAY).toISOString().slice(0, 10);
  return { id: `p${Date.parse(today).toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: name.slice(0, 80) || 'New project', client: client.slice(0, 80) || 'Client', tracks: [], lead: '', gate: null, start: today, due, budget: 0, spent: 0, done: 0, ticks: {}, raid: [], changes: [] };
}
