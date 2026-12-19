// The CRM contacts table in memory, for tests and local runs: a MemoryStore that also keeps sixxab_crm_contacts and
// sixxab_crm_state the way SupabaseStore does over PostgREST. `missing` acts as if the migration had not run yet.
import { MemoryStore } from './store.js';
import { compareRows, CrmTableMissing, type CrmTableStore, type StatePart, type TableFilter, type TableRow, type TableState } from './crm-table.js';
import type { Contact } from './crm.js';
import type { AuditEvent } from './types.js';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export class MemoryTableStore extends MemoryStore implements CrmTableStore {
  missing = false;
  states = new Map<string, TableState>();
  rows = new Map<string, Map<string, TableRow>>();
  /** Requests made to the table, by kind, so tests can see what a page read. */
  reads = { lite: 0, rows: 0, query: 0, eventsByIds: 0, heads: 0, counts: 0 };

  private check() { if (this.missing) throw new CrmTableMissing(); }
  private org(orgId: string) {
    let m = this.rows.get(orgId);
    if (!m) this.rows.set(orgId, (m = new Map()));
    return m;
  }
  private match(r: TableRow, f: TableFilter) {
    return (!f.line || r.line === f.line) && (!f.stages || f.stages.includes(r.stage)) && (!f.researched || r.researched) && (!f.search || r.search.includes(f.search));
  }

  async crmTableState(orgId: string, part: StatePart = 'full') {
    this.check();
    const s = this.states.get(orgId);
    if (!s) return null;
    const out = clone(s);
    // As the database answers it: the parts not asked for are left out.
    if (part !== 'full') out.recent = [];
    if (part === 'cursor') { out.summary = null; out.summaryAt = null; out.summaryUntil = null; }
    return out;
  }
  async crmCountEvents(orgId: string, actions: string[], sinceIso: string) { this.check(); this.reads.counts++; return (await this.listAuditByActions(orgId, actions, sinceIso)).length; }
  async crmTableClaim(orgId: string, nowIso: string, untilIso: string) {
    this.check();
    const s = this.states.get(orgId) ?? { version: 0, upto: null, recent: [], seen: 0, changedAt: null, summary: null, summaryAt: null, summaryUntil: null, busyUntil: null };
    if (s.busyUntil && Date.parse(s.busyUntil) >= Date.parse(nowIso)) return null;
    s.busyUntil = untilIso;
    this.states.set(orgId, s);
    return { ...clone(s), summary: null, summaryAt: null, summaryUntil: null };
  }
  async crmTableSave(orgId: string, patch: Partial<TableState>) {
    this.check();
    const s = this.states.get(orgId);
    if (s) this.states.set(orgId, { ...s, ...clone(patch) });
  }
  async crmEventHeads(orgId: string, actions: string[], sinceIso: string) {
    this.check();
    this.reads.heads++;
    // The same order listAuditByActions reads them in, so the table applies events the way computeCrm does.
    return (await this.listAuditByActions(orgId, actions, sinceIso)).map((e) => ({ id: e.id, at: e.at }));
  }
  async crmEventsByIds(orgId: string, ids: string[]): Promise<AuditEvent[]> {
    this.check();
    this.reads.eventsByIds++;
    const want = new Set(ids);
    return this.auditLog.filter((e) => e.orgId === orgId && want.has(e.id)).map(clone);
  }
  async crmRows(orgId: string, ids: string[]) {
    this.check();
    this.reads.rows++;
    const m = this.org(orgId);
    return [...new Set(ids)].map((id) => m.get(id)).filter((r): r is TableRow => !!r).map(clone);
  }
  async crmRowsByKeys(orgId: string, keys: string[]) {
    this.check();
    const want = new Set(keys);
    return [...this.org(orgId).values()].filter((r) => want.has(r.dupKey)).map((r) => ({ id: r.id, dupKey: r.dupKey, card: clone(r.card) }));
  }
  async crmUpsertRows(orgId: string, rows: TableRow[]) { this.check(); const m = this.org(orgId); for (const r of rows) m.set(r.id, clone(r)); }
  async crmDeleteRows(orgId: string, ids: string[]) { this.check(); const m = this.org(orgId); for (const id of ids) m.delete(id); }
  async crmClearRows(orgId: string) { this.check(); this.rows.set(orgId, new Map()); }
  async crmLiteRows(orgId: string) { this.check(); this.reads.lite++; return [...this.org(orgId).values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((r) => clone(r.lite)); }
  async crmQueryRows(orgId: string, filter: TableFilter, offset: number, limit: number): Promise<Omit<Contact, 'history'>[]> {
    this.check();
    this.reads.query++;
    return [...this.org(orgId).values()].filter((r) => this.match(r, filter)).sort(compareRows).slice(offset, offset + limit).map((r) => clone(r.card));
  }
  async crmCountRows(orgId: string, filter: TableFilter) { this.check(); return [...this.org(orgId).values()].filter((r) => this.match(r, filter)).length; }
}
