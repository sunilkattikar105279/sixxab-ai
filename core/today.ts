// The list an owner opens the day with (docs/workflow.md): what is late, what is for today, what the AI has ready to check, which
// memberships end soon and who owes money. It is worked out from records already on the screen, so it costs no AI.
import type { FlowView } from './workflow.js';

export type TodayKind = 'late' | 'job' | 'draft' | 'renew' | 'money';
export interface TodayRow { kind: TodayKind; /** The case or, for money, the invoice. */ id: string; no: number; /** The draft to check is ready. */ ready: boolean; day: string | null }
/** Days ahead that a membership shows up, the same as its renewal step. */
const SOON = 7, RANK: Record<TodayKind, number> = { late: 0, job: 1, money: 2, renew: 3, draft: 4 };
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Every case appears once, under its most pressing reason. Practice records stay out unless there is nothing else. */
export function todayRows(f: Pick<FlowView, 'cases' | 'bills'>, today: string): TodayRow[] {
  const real = f.cases.filter((c) => !c.sample), cases = real.length ? real : f.cases;
  const why = (c: FlowView['cases'][number]): TodayKind | null => (c.late ? 'late' : c.on === today && ['enquiry', 'visit', 'quote', 'pay', 'deliver'].includes(c.step) ? 'job' : c.step === 'repeat' && c.renews && c.renews <= plus(today, SOON) ? 'renew' : c.draft ? 'draft' : null);
  const rows = cases.flatMap((c): TodayRow[] => { const kind = why(c); return kind ? [{ kind, id: c.id, no: c.no, ready: Boolean(c.draft), day: kind === 'renew' ? c.renews : c.on ?? null }] : []; });
  const money = (f.bills?.invoices ?? []).filter((i) => i.overdue && !i.credit && i.series === 'real').map((i): TodayRow => ({ kind: 'money', id: i.id, no: i.caseNo, ready: true, day: i.dueOn }));
  return [...rows, ...money].sort((a, b) => RANK[a.kind] - RANK[b.kind] || (a.day ?? '9').localeCompare(b.day ?? '9') || a.no - b.no);
}
