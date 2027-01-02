// Persistence boundary. MemoryStore backs tests and local runs; SupabaseStore backs production.
import type { Approval, AuditEvent, Briefing, Feedback, Memory, Task, TaskType } from './types.js';
import { aboutPerson, blankPii, type ErasePerson } from './erase.js';

export interface Store {
  getTaskTypes(orgId: string): Promise<TaskType[]>;
  setTaskTypeLevel(orgId: string, key: string, level: TaskType['level']): Promise<void>;

  createTask(task: Task): Promise<Task>;
  updateTask(id: string, patch: Partial<Task>): Promise<Task>;
  getTask(id: string): Promise<Task | null>;
  listTasks(orgId: string, sinceIso?: string): Promise<Task[]>;

  createApproval(a: Approval): Promise<Approval>;
  updateApproval(id: string, patch: Partial<Approval>): Promise<Approval>;
  getApproval(id: string): Promise<Approval | null>;
  listApprovals(orgId: string, status?: Approval['status']): Promise<Approval[]>;

  audit(e: AuditEvent): Promise<void>;
  /** Saves an event whose id may exist only once. Says false, and saves nothing, when that id is already taken. */
  auditOnce(e: AuditEvent): Promise<boolean>;
  /** Writes many audit events in one go (a list import); stores without it write them one by one. */
  auditMany?(events: AuditEvent[]): Promise<void>;
  listAudit(orgId: string, sinceIso?: string): Promise<AuditEvent[]>;
  /** One event by its id, in any business (a claim whose id is derived from what it claims, like a page address). */
  auditById?(id: string): Promise<AuditEvent | null>;
  /** Events of these kinds, oldest first (journey progress, revenue, milestones). */
  listAuditByActions(orgId: string, actions: string[], sinceIso?: string): Promise<AuditEvent[]>;
  /** Blanks one person's details in every event about them, drops their CRM copy and records the erase (core/erase.ts). Returns events blanked. */
  erasePerson?(orgId: string, person: ErasePerson, by: string): Promise<number>;

  addFeedback(f: Feedback): Promise<void>;
  listFeedback(orgId: string, taskType?: string): Promise<Feedback[]>;

  remember(m: Memory): Promise<void>;
  recall(orgId: string, query: string, limit?: number): Promise<Memory[]>;
  latestMemoryWithPrefix(orgId: string, prefix: string): Promise<Memory | null>;
  /** The org whose memory with exactly this text is newest, across all businesses (a store link claim). */
  orgWithMemoryText(text: string): Promise<string | null>;

  saveBriefing(b: Briefing): Promise<void>;
}

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export class MemoryStore implements Store {
  taskTypes = new Map<string, TaskType[]>();
  tasks = new Map<string, Task>();
  approvals = new Map<string, Approval>();
  auditLog: AuditEvent[] = [];
  feedback: Feedback[] = [];
  memories: Memory[] = [];
  briefings: Briefing[] = [];

  constructor(seed?: { orgId: string; taskTypes: TaskType[] }) {
    if (seed) this.taskTypes.set(seed.orgId, seed.taskTypes.map((t) => ({ ...t })));
  }

  async getTaskTypes(orgId: string) {
    return (this.taskTypes.get(orgId) ?? []).map((t) => ({ ...t }));
  }
  async setTaskTypeLevel(orgId: string, key: string, level: TaskType['level']) {
    const list = this.taskTypes.get(orgId) ?? [];
    this.taskTypes.set(orgId, list.map((t) => (t.key === key ? { ...t, level } : t)));
  }
  async createTask(task: Task) {
    this.tasks.set(task.id, { ...task });
    return { ...task };
  }
  async updateTask(id: string, patch: Partial<Task>) {
    const cur = this.tasks.get(id);
    if (!cur) throw new Error(`Task ${id} not found`);
    const next = { ...cur, ...patch, updatedAt: nowIso() };
    this.tasks.set(id, next);
    return { ...next };
  }
  async getTask(id: string) {
    const t = this.tasks.get(id);
    return t ? { ...t } : null;
  }
  async listTasks(orgId: string, sinceIso?: string) {
    return [...this.tasks.values()].filter((t) => t.orgId === orgId && (!sinceIso || t.updatedAt >= sinceIso));
  }
  async createApproval(a: Approval) {
    this.approvals.set(a.id, { ...a });
    return { ...a };
  }
  async updateApproval(id: string, patch: Partial<Approval>) {
    const cur = this.approvals.get(id);
    if (!cur) throw new Error(`Approval ${id} not found`);
    const next = { ...cur, ...patch };
    this.approvals.set(id, next);
    return { ...next };
  }
  async getApproval(id: string) {
    const a = this.approvals.get(id);
    return a ? { ...a } : null;
  }
  async listApprovals(orgId: string, status?: Approval['status']) {
    return [...this.approvals.values()].filter((a) => a.orgId === orgId && (!status || a.status === status));
  }
  async audit(e: AuditEvent) {
    this.auditLog.push({ ...e });
  }
  async auditOnce(e: AuditEvent) {
    if (this.auditLog.some((x) => x.id === e.id)) return false;
    this.auditLog.push({ ...e });
    return true;
  }
  async auditMany(events: AuditEvent[]) {
    for (const e of events) this.auditLog.push({ ...e });
  }
  async auditById(id: string) {
    const e = this.auditLog.find((x) => x.id === id);
    return e ? { ...e } : null;
  }
  async listAudit(orgId: string, sinceIso?: string) {
    return this.auditLog.filter((e) => e.orgId === orgId && (!sinceIso || e.at >= sinceIso));
  }
  async erasePerson(orgId: string, person: ErasePerson, by: string) {
    if (by.trim().length < 3) throw new Error('A named person must erase details');
    if (!person.contactId && !person.needId) throw new Error('Say whose details to erase');
    let n = 0;
    for (const e of this.auditLog) if (e.orgId === orgId && aboutPerson(e, person)) { e.detail = { ...(blankPii(e.detail) as Record<string, unknown>), redacted: true }; n++; }
    if (person.contactId && n) this.auditLog.push({ id: crypto.randomUUID(), orgId, at: new Date().toISOString(), actor: by, action: 'crm.removed', taskId: null, detail: { contactId: person.contactId, erased: true, summary: 'Personal details erased' } });
    return n;
  }
  async listAuditByActions(orgId: string, actions: string[], sinceIso?: string) {
    return this.auditLog.filter((e) => e.orgId === orgId && actions.includes(e.action) && (!sinceIso || e.at >= sinceIso)).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }
  async addFeedback(f: Feedback) {
    this.feedback.push({ ...f });
  }
  async listFeedback(orgId: string, taskType?: string) {
    return this.feedback.filter((f) => f.orgId === orgId && (!taskType || f.taskType === taskType));
  }
  async remember(m: Memory) {
    this.memories.push({ ...m });
  }
  async recall(orgId: string, query: string, limit = 5) {
    const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    return this.memories
      .filter((m) => m.orgId === orgId)
      .map((m) => ({ m, score: words.filter((w) => m.text.toLowerCase().includes(w)).length }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.m);
  }
  async latestMemoryWithPrefix(orgId: string, prefix: string) {
    // Newest first; on a tie the one saved last wins.
    let best: Memory | null = null;
    for (const m of this.memories) if (m.orgId === orgId && m.text.startsWith(prefix) && (!best || m.at >= best.at)) best = m;
    return best ? { ...best } : null;
  }
  async orgWithMemoryText(text: string) {
    let best: Memory | null = null;
    for (const m of this.memories) if (m.text === text && (!best || m.at >= best.at)) best = m;
    return best?.orgId ?? null;
  }
  async saveBriefing(b: Briefing) {
    this.briefings.push({ ...b });
  }
}
