// Production Store over Supabase's REST API (PostgREST) using the service role key, server-side only.
import type { Store } from './store.js';
import { DEFAULT_TASK_TYPES } from './policy.js';
import type { Approval, AuditEvent, Briefing, Feedback, Memory, Task, TaskType } from './types.js';
import { CrmTableMissing, type CrmTableStore, type StatePart, type TableFilter, type TableRow, type TableState } from './crm-table.js';
import { DEAL_STAGES, type Contact } from './crm.js';
import type { SlimCrmEvent } from './pulse.js';
import type { ErasePerson } from './erase.js';

type Row = Record<string, unknown>;

/** Turns a free-text search into "word or word or …" so memory matches any word, not all of them. */
export function toOrQuery(query: string): string {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && w !== 'and' && w !== 'the' && w !== 'for').slice(0, 12);
  return [...new Set(words)].join(' or ');
}

/** Legacy anon/service_role keys are JWTs; new publishable/secret keys (sb_…) are not. */
export const isLegacyJwt = (key: string): boolean => key.startsWith('eyJ') && key.split('.').length === 3;

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const toRow = (o: object): Row => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [snake(k), v]));
const fromRow = <T>(r: Row): T => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'tsv').map(([k, v]) => [camel(k), v])) as T;

export class SupabaseStore implements Store, CrmTableStore {
  constructor(private readonly url: string, private readonly serviceKey: string, private readonly fetchImpl: typeof fetch = fetch) {
    if (!url || !serviceKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  }

  private async req<T = Row[]>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchImpl(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        // New Supabase secret keys (sb_secret_…) go only in the apikey header; legacy service_role JWTs also go in Authorization.
        apikey: this.serviceKey,
        ...(isLegacyJwt(this.serviceKey) ? { authorization: `Bearer ${this.serviceKey}` } : {}),
        'content-type': 'application/json',
        prefer: 'return=representation',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status} on ${path.split('?')[0]}: ${(await res.text()).slice(0, 300)}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : []) as T;
  }

  private one<T>(rows: Row[], what: string): T {
    if (!rows[0]) throw new Error(`${what} not found`);
    return fromRow<T>(rows[0]);
  }

  /** Reads a company's action types, first adding any newer default types it lacks (existing levels are never changed). */
  async getTaskTypes(orgId: string) {
    const have = (await this.req(`task_types?org_id=eq.${orgId}`)).map((r) => fromRow<TaskType & { orgId: string }>(r));
    const missing = DEFAULT_TASK_TYPES.filter((d) => !have.some((t) => t.key === d.key));
    if (!missing.length) return have;
    await this.req('task_types', {
      method: 'POST',
      body: JSON.stringify(missing.map((t) => taskTypeRow(orgId, t))),
      headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
    });
    return [...have, ...missing.map((t) => ({ ...t, orgId }))];
  }
  async setTaskTypeLevel(orgId: string, key: string, level: TaskType['level']) {
    await this.req(`task_types?org_id=eq.${orgId}&key=eq.${encodeURIComponent(key)}`, { method: 'PATCH', body: JSON.stringify({ level }) });
  }
  async createTask(task: Task) {
    return this.one<Task>(await this.req('tasks', { method: 'POST', body: JSON.stringify(toRow(task)) }), 'Task');
  }
  async updateTask(id: string, patch: Partial<Task>) {
    const { id: _id, orgId: _org, createdAt: _c, updatedAt: _u, ...rest } = patch;
    return this.one<Task>(await this.req(`tasks?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(toRow(rest)) }), 'Task');
  }
  async getTask(id: string) {
    const rows = await this.req(`tasks?id=eq.${id}`);
    return rows[0] ? fromRow<Task>(rows[0]) : null;
  }
  async listTasks(orgId: string, sinceIso?: string) {
    const since = sinceIso ? `&updated_at=gte.${encodeURIComponent(sinceIso)}` : '';
    return (await this.req(`tasks?org_id=eq.${orgId}${since}&order=updated_at.desc&limit=200`)).map((r) => fromRow<Task>(r));
  }
  async createApproval(a: Approval) {
    return this.one<Approval>(await this.req('approvals', { method: 'POST', body: JSON.stringify(toRow(a)) }), 'Approval');
  }
  async updateApproval(id: string, patch: Partial<Approval>) {
    return this.one<Approval>(await this.req(`approvals?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(toRow(patch)) }), 'Approval');
  }
  async getApproval(id: string) {
    const rows = await this.req(`approvals?id=eq.${id}`);
    return rows[0] ? fromRow<Approval>(rows[0]) : null;
  }
  async listApprovals(orgId: string, status?: Approval['status']) {
    const s = status ? `&status=eq.${status}` : '';
    return (await this.req(`approvals?org_id=eq.${orgId}${s}&order=created_at.desc&limit=200`)).map((r) => fromRow<Approval>(r));
  }
  async audit(e: AuditEvent) {
    await this.req('audit_log', { method: 'POST', body: JSON.stringify(toRow(e)), headers: { prefer: 'return=minimal' } });
  }
  /** The primary key refuses a second row with the same id, so two requests at once cannot both win. */
  async auditOnce(e: AuditEvent) {
    try { await this.audit(e); return true; } catch (err) {
      if (err instanceof Error && /^Supabase 409 /.test(err.message) && /23505|duplicate key/.test(err.message)) return false;
      throw err;
    }
  }
  async auditMany(events: AuditEvent[]) {
    // One request per 100 rows: a 500-row list import is five writes, not five hundred.
    for (let i = 0; i < events.length; i += 100) {
      await this.req('audit_log', { method: 'POST', body: JSON.stringify(events.slice(i, i + 100).map(toRow)), headers: { prefer: 'return=minimal' } });
    }
  }
  async auditById(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const rows = await this.req(`audit_log?id=eq.${id}&limit=1`);
    return rows[0] ? fromRow<AuditEvent>(rows[0]) : null;
  }
  async listAudit(orgId: string, sinceIso?: string) {
    const since = sinceIso ? `&at=gte.${encodeURIComponent(sinceIso)}` : '';
    return (await this.req(`audit_log?org_id=eq.${orgId}${since}&order=at.desc&limit=500`)).map((r) => fromRow<AuditEvent>(r));
  }
  async listAuditByActions(orgId: string, actions: string[], sinceIso?: string) {
    const list = actions.map((a) => `"${a.replace(/[^a-z_.]/gi, '')}"`).join(',');
    const since = sinceIso ? `&at=gte.${encodeURIComponent(sinceIso)}` : '';
    // The API returns at most 1,000 rows per request, so read page by page, oldest first, four pages at a time.
    // A CRM of 20,000 imported leads is over 20,000 events, so the reader goes up to 200,000 before it stops.
    const PAGE = 1000;
    const AT_ONCE = 4;
    const MAX_PAGES = 200;
    const rows: Row[] = [];
    const path = (offset: number) => `audit_log?org_id=eq.${orgId}&action=in.(${encodeURIComponent(list)})${since}&order=at.asc,id.asc&limit=${PAGE}&offset=${offset}`;
    for (let first = 0; first < MAX_PAGES; first += AT_ONCE) {
      const pages = await Promise.all(Array.from({ length: AT_ONCE }, (_, i) => this.req(path((first + i) * PAGE))));
      let done = false;
      for (const page of pages) {
        rows.push(...page);
        if (page.length < PAGE) { done = true; break; }
      }
      if (done) break;
    }
    return rows.map((r) => fromRow<AuditEvent>(r));
  }
  async addFeedback(f: Feedback) {
    await this.req('feedback', { method: 'POST', body: JSON.stringify(toRow(f)), headers: { prefer: 'return=minimal' } });
  }
  async listFeedback(orgId: string, taskType?: string) {
    const t = taskType ? `&task_type=eq.${encodeURIComponent(taskType)}` : '';
    return (await this.req(`feedback?org_id=eq.${orgId}${t}&order=at.desc&limit=500`)).map((r) => fromRow<Feedback>(r));
  }
  async remember(m: Memory) {
    await this.req('memories', { method: 'POST', body: JSON.stringify(toRow(m)), headers: { prefer: 'return=minimal' } });
  }
  async recall(orgId: string, query: string, limit = 5) {
    const q = toOrQuery(query);
    if (!q) return [];
    const rows = await this.req('rpc/recall_memories', { method: 'POST', body: JSON.stringify({ p_org: orgId, p_query: q, p_limit: limit }) });
    return rows.map((r) => fromRow<Memory>(r));
  }
  async latestMemoryWithPrefix(orgId: string, prefix: string) {
    const like = encodeURIComponent(`${prefix}*`);
    const rows = await this.req(`memories?org_id=eq.${orgId}&text=like.${like}&order=at.desc&limit=1`);
    return rows[0] ? fromRow<Memory>(rows[0]) : null;
  }
  async orgWithMemoryText(text: string) {
    const rows = await this.req(`memories?text=eq.${encodeURIComponent(text)}&select=org_id&order=at.desc&limit=1`);
    return rows[0] ? String(rows[0].org_id) : null;
  }
  async saveBriefing(b: Briefing) {
    await this.req('briefings?on_conflict=org_id,date', {
      method: 'POST',
      body: JSON.stringify(toRow(b)),
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    });
  }

  /** One call to the database (supabase/migrations/0007_sixxab_erase_person.sql), so a half-done erase can never happen. */
  async erasePerson(orgId: string, person: ErasePerson, by: string): Promise<number> {
    const n = await this.req<unknown>('rpc/sixxab_erase_person', { method: 'POST', body: JSON.stringify({ p_org: orgId, p_contact: person.contactId ?? '', p_need: person.needId ?? '', p_by: by }) });
    return Number(n) || 0;
  }

  // ---- The CRM contacts table (core/crm-table.ts, supabase/migrations/0002_sixxab_crm_contacts.sql) ----

  private async crmReq<T = Row[]>(path: string, init: RequestInit = {}): Promise<T> {
    try {
      return await this.req<T>(path, init);
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      // Before the migration runs, PostgREST answers 404 with PGRST205 (or 42P01 on older versions).
      if (/^Supabase 404/.test(m) && /PGRST205|42P01|schema cache|does not exist/.test(m)) throw new CrmTableMissing();
      throw e;
    }
  }
  /** Reads every page of a query (the API answers at most 1,000 rows at a time), four pages at a time. */
  private async allPages(path: (offset: number) => string, max = 200): Promise<Row[]> {
    const PAGE = 1000;
    const rows: Row[] = [];
    for (let first = 0; first < max; first += 4) {
      const pages = await Promise.all(Array.from({ length: 4 }, (_, i) => this.crmReq(path((first + i) * PAGE))));
      let done = false;
      for (const page of pages) {
        rows.push(...page);
        if (page.length < PAGE) { done = true; break; }
      }
      if (done) break;
    }
    return rows;
  }
  private crmFilter(orgId: string, f: TableFilter): string {
    const parts = [`org_id=eq.${orgId}`];
    if (f.line) parts.push(`line=eq.${encodeURIComponent(f.line)}`);
    // By stage_order, which the order indexes hold, so a board column reads straight off the index.
    if (f.stages) parts.push(`stage_order=in.(${f.stages.map((st) => DEAL_STAGES.indexOf(st)).join(',')})`);
    if (f.researched) parts.push('researched=is.true');
    // like is case-sensitive and the search column is lower case already; % _ and \ in the words are taken literally.
    if (f.search) parts.push(`search=like.${encodeURIComponent(`*${f.search.replace(/[\\%_]/g, '\\$&')}*`)}`);
    return parts.join('&');
  }
  private static readonly CRM_ORDER = 'order=stage_order.asc,rank.asc.nullsfirst,updated_at.desc,created_at.asc,id.asc';
  private static readonly ROW_COLS = 'select=id,line,stage,stage_order,rank,updated_at,created_at,researched,search,dup_key,last_at,recent,card,history,lite';
  private static inList(ids: string[]): string {
    return encodeURIComponent(`(${ids.map((id) => `"${id.replace(/["\\]/g, '\\$&')}"`).join(',')})`);
  }
  private static chunks<T>(list: T[], n: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
    return out;
  }
  private static stateFrom(r: Row): TableState {
    return {
      version: Number(r.version ?? 0), upto: (r.upto as string | null) ?? null, recent: (r.recent as TableState['recent']) ?? [], seen: Number(r.seen ?? 0),
      changedAt: (r.changed_at as string | null) ?? null, summary: (r.summary as TableState['summary']) ?? null,
      summaryAt: (r.summary_at as string | null) ?? null, summaryUntil: (r.summary_until as string | null) ?? null, busyUntil: (r.busy_until as string | null) ?? null,
    };
  }
  async crmTableState(orgId: string, part: StatePart = 'full'): Promise<TableState | null> {
    const cursor = 'org_id,version,upto,seen,changed_at,busy_until';
    const cols = part === 'full' ? '*' : part === 'page' ? `${cursor},summary,summary_at,summary_until` : cursor;
    const rows = await this.crmReq(`sixxab_crm_state?org_id=eq.${orgId}&select=${cols}`);
    return rows[0] ? SupabaseStore.stateFrom(rows[0]) : null;
  }
  async crmCountEvents(orgId: string, actions: string[], sinceIso: string): Promise<number> {
    const list = actions.map((a) => `"${a.replace(/[^a-z_.]/gi, '')}"`).join(',');
    const res = await this.fetchImpl(`${this.url}/rest/v1/audit_log?select=id&org_id=eq.${orgId}&action=in.(${encodeURIComponent(list)})&at=gte.${encodeURIComponent(sinceIso)}&limit=1`, {
      method: 'HEAD',
      headers: { apikey: this.serviceKey, ...(isLegacyJwt(this.serviceKey) ? { authorization: `Bearer ${this.serviceKey}` } : {}), prefer: 'count=exact' },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status} counting CRM events`);
    const n = Number((res.headers.get('content-range') ?? '').split('/')[1]);
    if (!Number.isFinite(n)) throw new Error('Supabase gave no count of CRM events');
    return n;
  }
  async crmTableClaim(orgId: string, nowIso: string, untilIso: string): Promise<TableState | null> {
    await this.crmReq('sixxab_crm_state?on_conflict=org_id', { method: 'POST', body: JSON.stringify({ org_id: orgId }), headers: { prefer: 'resolution=ignore-duplicates,return=minimal' } });
    // The claim answers with the cursor and the recent ids, not the summary (catchUp keeps the one it read).
    const rows = await this.crmReq(`sixxab_crm_state?org_id=eq.${orgId}&or=(busy_until.is.null,busy_until.lt.${encodeURIComponent(nowIso)})&select=org_id,version,upto,recent,seen,changed_at,busy_until`, { method: 'PATCH', body: JSON.stringify({ busy_until: untilIso }) });
    return rows[0] ? SupabaseStore.stateFrom(rows[0]) : null;
  }
  async crmTableSave(orgId: string, patch: Partial<TableState>): Promise<void> {
    await this.crmReq(`sixxab_crm_state?org_id=eq.${orgId}`, { method: 'PATCH', body: JSON.stringify(toRow(patch)), headers: { prefer: 'return=minimal' } });
  }
  async crmEventHeads(orgId: string, actions: string[], sinceIso: string): Promise<{ id: string; at: string }[]> {
    const list = actions.map((a) => `"${a.replace(/[^a-z_.]/gi, '')}"`).join(',');
    const rows = await this.allPages((offset) => `audit_log?select=id,at&org_id=eq.${orgId}&action=in.(${encodeURIComponent(list)})&at=gte.${encodeURIComponent(sinceIso)}&order=at.asc,id.asc&limit=1000&offset=${offset}`);
    return rows.map((r) => ({ id: String(r.id), at: String(r.at) }));
  }
  async crmEventsByIds(orgId: string, ids: string[]): Promise<AuditEvent[]> {
    const parts = await Promise.all(SupabaseStore.chunks(ids, 100).map((c) => this.crmReq(`audit_log?org_id=eq.${orgId}&id=in.${SupabaseStore.inList(c)}`)));
    return parts.flat().map((r) => fromRow<AuditEvent>(r));
  }
  private static rowFrom(r: Row): TableRow {
    return {
      id: String(r.id), line: String(r.line), stage: r.stage as TableRow['stage'], stageOrder: Number(r.stage_order), rank: r.rank === null || r.rank === undefined ? null : Number(r.rank),
      updatedAt: String(r.updated_at), createdAt: String(r.created_at), researched: Boolean(r.researched), search: String(r.search ?? ''), dupKey: String(r.dup_key ?? ''),
      lastAt: String(r.last_at), recent: (r.recent as TableRow['recent']) ?? [], card: r.card as TableRow['card'], history: (r.history as TableRow['history']) ?? [], lite: (r.lite as TableRow['lite']) ?? {},
    };
  }
  async crmRows(orgId: string, ids: string[]): Promise<TableRow[]> {
    const parts = await Promise.all(SupabaseStore.chunks([...new Set(ids)], 100).map((c) => this.crmReq(`sixxab_crm_contacts?${SupabaseStore.ROW_COLS}&org_id=eq.${orgId}&id=in.${SupabaseStore.inList(c)}`)));
    return parts.flat().map(SupabaseStore.rowFrom);
  }
  async crmRowsByKeys(orgId: string, keys: string[]): Promise<{ id: string; dupKey: string; card: Omit<Contact, 'history'> }[]> {
    const parts: Row[][] = [];
    // A name and company run to 240 characters, so a few dozen keys per request keep the address short.
    for (const batch of SupabaseStore.chunks(SupabaseStore.chunks([...new Set(keys)], 25), 5)) {
      parts.push(...(await Promise.all(batch.map((c) => this.crmReq(`sixxab_crm_contacts?select=id,dup_key,card&org_id=eq.${orgId}&dup_key=in.${SupabaseStore.inList(c)}`)))));
    }
    return parts.flat().map((r) => ({ id: String(r.id), dupKey: String(r.dup_key), card: r.card as Omit<Contact, 'history'> }));
  }
  async crmUpsertRows(orgId: string, rows: TableRow[]): Promise<void> {
    // About 250 rows a request keeps each one near a megabyte; four at a time.
    const batches = SupabaseStore.chunks(SupabaseStore.chunks(rows, 250), 4);
    for (const group of batches) {
      await Promise.all(group.map((b) => this.crmReq('sixxab_crm_contacts?on_conflict=org_id,id', {
        method: 'POST',
        body: JSON.stringify(b.map((r) => ({ org_id: orgId, ...toRow(r) }))),
        headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      })));
    }
  }
  async crmDeleteRows(orgId: string, ids: string[]): Promise<void> {
    for (const c of SupabaseStore.chunks(ids, 100)) await this.crmReq(`sixxab_crm_contacts?org_id=eq.${orgId}&id=in.${SupabaseStore.inList(c)}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  }
  async crmClearRows(orgId: string): Promise<void> {
    await this.crmReq(`sixxab_crm_contacts?org_id=eq.${orgId}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  }
  async crmLiteRows(orgId: string): Promise<Record<string, unknown>[]> {
    const rows = await this.allPages((offset) => `sixxab_crm_contacts?select=lite&org_id=eq.${orgId}&order=id.asc&limit=1000&offset=${offset}`);
    return rows.map((r) => r.lite as Record<string, unknown>);
  }
  async crmQueryRows(orgId: string, filter: TableFilter, offset: number, limit: number): Promise<Omit<Contact, 'history'>[]> {
    if (limit <= 0) return [];
    const rows = await this.crmReq(`sixxab_crm_contacts?select=card&${this.crmFilter(orgId, filter)}&${SupabaseStore.CRM_ORDER}&offset=${offset}&limit=${limit}`);
    return rows.map((r) => r.card as Omit<Contact, 'history'>);
  }
  async crmCountRows(orgId: string, filter: TableFilter): Promise<number> {
    const res = await this.fetchImpl(`${this.url}/rest/v1/sixxab_crm_contacts?select=id&${this.crmFilter(orgId, filter)}&limit=1`, {
      method: 'HEAD',
      headers: { apikey: this.serviceKey, ...(isLegacyJwt(this.serviceKey) ? { authorization: `Bearer ${this.serviceKey}` } : {}), prefer: 'count=exact' },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status} counting CRM contacts`);
    const n = Number((res.headers.get('content-range') ?? '').split('/')[1]);
    return Number.isFinite(n) ? n : 0;
  }

  /** Returns the org a signed-in user belongs to (first one), or null. */
  async orgForUser(userId: string): Promise<string | null> {
    const rows = await this.req(`org_members?user_id=eq.${userId}&select=org_id&order=created_at.asc&limit=1`);
    return rows[0] ? String(rows[0].org_id) : null;
  }

  /**
   * Creates a workspace for a user who has none (for example, an account made before the database
   * trigger existed). Mirrors handle_new_user() in the migration: org, owner membership, default autonomy.
   */
  async provisionWorkspace(userId: string, label: string): Promise<string> {
    const org = this.one<{ id: string }>(await this.req('orgs', { method: 'POST', body: JSON.stringify({ name: label.slice(0, 200) || 'My company' }) }), 'Org');
    await this.req('org_members', { method: 'POST', body: JSON.stringify({ org_id: org.id, user_id: userId, role: 'owner' }), headers: { prefer: 'return=minimal' } });
    const types = DEFAULT_TASK_TYPES.map((t) => taskTypeRow(org.id, t));
    await this.req('task_types', { method: 'POST', body: JSON.stringify(types), headers: { prefer: 'return=minimal' } });
    await this.req('audit_log', {
      method: 'POST',
      body: JSON.stringify({ org_id: org.id, actor: 'platform', action: 'org.created', detail: { user: userId, via: 'first-sign-in' } }),
      headers: { prefer: 'return=minimal' },
    });
    return org.id;
  }

  /** Exact row count of a table (platform-wide; admin governance only). */
  async countRows(table: string): Promise<number> {
    if (!/^[a-z_]+$/.test(table)) throw new Error('Invalid table');
    const res = await this.fetchImpl(`${this.url}/rest/v1/${table}?select=*&limit=1`, {
      method: 'HEAD',
      headers: { apikey: this.serviceKey, ...(isLegacyJwt(this.serviceKey) ? { authorization: `Bearer ${this.serviceKey}` } : {}), prefer: 'count=exact' },
    });
    const range = res.headers.get('content-range') ?? '';
    const n = Number(range.split('/')[1]);
    return Number.isFinite(n) ? n : 0;
  }
  async listOrgIds(): Promise<string[]> {
    return (await this.req('orgs?select=id')).map((r) => String(r.id));
  }
  /** The org that recorded an action first, across the platform (the CxO Network's home org, for one). */
  async firstOrgWithAction(action: string): Promise<string | null> {
    if (!/^[a-z_.]+$/.test(action)) throw new Error('Invalid action');
    const rows = await this.req(`audit_log?select=org_id&action=eq.${encodeURIComponent(action)}&order=at.asc,id.asc&limit=1`);
    return rows[0] ? String(rows[0].org_id) : null;
  }

  /** The live dashboard's CRM read: only each contact's id, niche and value and each stage change, never the whole
   * contact. About 100 bytes a lead instead of about 2.7 KB, so 20,000 leads are a few MB. */
  async crmSlim(orgId: string): Promise<SlimCrmEvent[]> {
    const select = 'action,at,cid:detail->contact->>id,niche:detail->contact->>niche,value:detail->contact->>value,contactId:detail->>contactId,stage:detail->>stage';
    const actions = encodeURIComponent('"crm.contact","crm.stage","crm.removed"');
    const rows = await this.allPages((o) => `audit_log?select=${select}&org_id=eq.${orgId}&action=in.(${actions})&order=at.asc,id.asc&limit=1000&offset=${o}`);
    return rows.map((r) => ({ action: String(r.action), at: String(r.at), id: (r.cid as string | null) ?? null, niche: (r.niche as string | null) ?? null, value: (r.value as string | null) ?? null, contactId: (r.contactId as string | null) ?? null, stage: (r.stage as string | null) ?? null }));
  }

  /** Events of these kinds across every business, oldest first (the live dashboard's light events). */
  async listAuditAcrossOrgs(actions: string[], maxPages = 30): Promise<AuditEvent[]> {
    const list = encodeURIComponent(actions.map((a) => `"${a.replace(/[^a-z_.]/gi, '')}"`).join(','));
    const rows = await this.allPages((o) => `audit_log?action=in.(${list})&order=at.asc,id.asc&limit=1000&offset=${o}`, maxPages);
    return rows.map((r) => fromRow<AuditEvent>(r));
  }

  /** The live dashboard: contacts in the CRM table added or changed since `sinceIso` (line and times only). */
  async crmRecentRows(orgId: string, sinceIso: string): Promise<{ line: string; createdAt: number; movedAt: number }[]> {
    const rows = await this.allPages((o) => `sixxab_crm_contacts?select=line,created_at,updated_at&org_id=eq.${orgId}&updated_at=gte.${encodeURIComponent(sinceIso)}&order=id.asc&limit=1000&offset=${o}`);
    return rows.map((r) => {
      const createdAt = Date.parse(String(r.created_at));
      const updatedAt = Date.parse(String(r.updated_at));
      return { line: String(r.line), createdAt, movedAt: updatedAt > createdAt ? updatedAt : 0 };
    });
  }
}

/** Verifies a user's access token with Supabase Auth and returns the user id. */
export async function verifyUser(url: string, anonKey: string, accessToken: string, fetchImpl: typeof fetch = fetch): Promise<{ id: string; email?: string; phone?: string } | null> {
  if (!accessToken) return null;
  const res = await fetchImpl(`${url}/auth/v1/user`, { headers: { apikey: anonKey, authorization: `Bearer ${accessToken}` } });
  if (!res.ok) return null;
  const u = (await res.json()) as { id?: string; email?: string; phone?: string };
  return u.id ? { id: u.id, email: u.email, phone: u.phone } : null;
}

function taskTypeRow(orgId: string, t: TaskType) {
  return {
    org_id: orgId, key: t.key, label: t.label, level: t.level, risk: t.risk,
    approvals_to_promote: t.approvalsToPromote, max_level: t.maxLevel, spend_cap_minor: t.spendCapMinor ?? null,
  };
}
