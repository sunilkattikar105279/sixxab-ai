// Staff and attendance for a small business (docs/workflow.md). The server knows each person only as a number and a kind of work.
// Names stay on the owner's phone. There is no score, no ranking and no reason for an absence: the owner decides what it means.
import { indiaDay } from './bills.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export class StaffError extends Error { constructor(message: string, public status = 400) { super(message); } }
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new StaffError(message, status); }

export const STAFF_EVENTS = ['staff.add', 'staff.off', 'staff.day', 'staff.assign'] as const;
export const WORK = ['manager', 'frontdesk', 'sales', 'service', 'technician', 'kitchen', 'driver', 'trainer', 'accounts', 'helper'] as const;
export const MARKS = ['present', 'half', 'absent', 'leave'] as const;
export type Mark = (typeof MARKS)[number];
export const MAX_STAFF = 50, EDIT_DAYS = 7;
export interface Person { no: number; work: (typeof WORK)[number]; on: boolean; from: string }
export interface StaffState { people: Person[]; days: Record<string, Record<number, Mark>>; jobs: Record<string, number> }

export function computeStaff(events: AuditEvent[]): StaffState {
  let people: Person[] = [], days: StaffState['days'] = {}, jobs: StaffState['jobs'] = {};
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    if (e.action === 'staff.add') people = [...people, { no: people.length + 1, work: d.work, on: true, from: indiaDay(e.at) }];
    else if (e.action === 'staff.off') people = people.map((p) => (p.no === d.no ? { ...p, on: d.on } : p));
    else if (e.action === 'staff.day') days = { ...days, [d.day]: { ...days[d.day], ...d.marks } };
    else if (e.action === 'staff.assign') jobs = { ...jobs, [d.caseId]: d.no };
  }
  return { people, days, jobs };
}
export const loadStaff = async (store: Store, org: string): Promise<StaffState> => computeStaff(await store.listAuditByActions(org, [...STAFF_EVENTS]));
const daysBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

type Input = Record<string, unknown>;
export async function actStaff(store: Store, org: string, label: string, b: Input, openCases: string[], today = indiaDay(Date.now())): Promise<void> {
  const s = await loadStaff(store, org), write = (action: (typeof STAFF_EVENTS)[number], detail: Input) => store.audit({ id: newId(), orgId: org, at: nowIso(), actor: label, action, taskId: null, detail });
  const who = (): Person => { const p = s.people.find((x) => x.no === Number(b.no)); need(p, 'That person was not found', 404); return p; };
  if (b.action === 'staff_add') {
    const work = WORK.find((w) => w === b.work); need(work, 'Pick the kind of work'); need(s.people.filter((p) => p.on).length < MAX_STAFF, `You can have ${MAX_STAFF} people for now`, 409);
    await write('staff.add', { work, summary: 'Staff member added' });
  } else if (b.action === 'staff_off') {
    const p = who(); need(typeof b.on === 'boolean', 'Say working or left'); need(!b.on || p.on || s.people.filter((x) => x.on).length < MAX_STAFF, `You can have ${MAX_STAFF} people for now`, 409); await write('staff.off', { no: p.no, on: b.on, summary: `Staff ${p.no} ${b.on ? 'is back' : 'left'}` });
  } else if (b.action === 'staff_day') {
    const day = String(b.day ?? ''); need(/^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today && day > daysBefore(today, EDIT_DAYS), `You can mark today and the last ${EDIT_DAYS - 1} days`);
    const marks = Object.entries((b.marks && typeof b.marks === 'object' && !Array.isArray(b.marks) ? b.marks : {}) as Input); need(marks.length && marks.length <= MAX_STAFF * 2, 'Mark at least one person');
    for (const [no, m] of marks) { need(s.people.some((p) => String(p.no) === no && p.on), 'That person was not found', 404); need((MARKS as readonly unknown[]).includes(m), 'Pick present, half day, absent or leave'); }
    await write('staff.day', { day, marks: Object.fromEntries(marks), summary: `Attendance saved for ${day}` });
  } else if (b.action === 'staff_assign') {
    const p = who(); need(p.on, 'That person has left', 409); need(openCases.includes(String(b.id)), 'That case was not found', 404);
    await write('staff.assign', { caseId: b.id, no: p.no, summary: `Case given to staff ${p.no}` });
  } else throw new StaffError('Unknown action');
}
export const STAFF_ACTIONS: readonly string[] = ['staff_add', 'staff_off', 'staff_day', 'staff_assign'];

export function viewStaff(s: StaffState, today = indiaDay(Date.now())) {
  const month = today.slice(0, 7), before = daysBefore(`${month}-01`, 1).slice(0, 7);
  const count = (no: number, m: string) => Object.entries(s.days).filter(([d]) => d.startsWith(m)).reduce((n, [, x]) => (x[no] ? { ...n, [x[no]]: n[x[no]] + 1 } : n), { present: 0, half: 0, absent: 0, leave: 0 } as Record<Mark, number>);
  return {
    today, month, before, people: s.people.map((p) => ({ ...p, count: count(p.no, month), last: count(p.no, before) })), jobs: s.jobs,
    days: Object.fromEntries(Array.from({ length: EDIT_DAYS }, (_, n) => daysBefore(today, n)).map((d) => [d, s.days[d] ?? {}])),
  };
}
export type StaffView = ReturnType<typeof viewStaff>;
