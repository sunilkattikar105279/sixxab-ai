// Where SIXXAB Bazaar keeps desks, requests and quotes (supabase/migrations/0004_sixxab_bazaar_desks.sql), and their books and drafts (0006). The database is the
// last word on every rule. This file only carries requests to it and its refusals back.
import { isLegacyJwt } from './supabase-store.js';

const TABLES = { desks: 'sixxab_bazaar_desks', members: 'sixxab_bazaar_members', needs: 'sixxab_bazaar_needs', quotes: 'sixxab_bazaar_quotes', records: 'sixxab_bazaar_records', drafts: 'sixxab_bazaar_drafts', ai: 'sixxab_bazaar_ai', regions: 'sixxab_sector_regions', log: 'sixxab_sector_log' } as const;
/** The refusal in migration 0007 when a monthly AI limit is reached. */
export const AI_LIMIT = 'The AI limit for this month is reached';
export type Table = keyof typeof TABLES;
export type Row = Record<string, unknown>;
export type Where = Record<string, string | string[]>;
export interface BazaarStore {
  list(table: Table, where: Where, opts?: { order?: string; limit?: number }): Promise<Row[]>;
  add(table: Table, row: Row): Promise<Row>;
  /** Changes the rows that match and returns them; an empty list means someone else got there first. */
  change(table: Table, where: Where, patch: Row): Promise<Row[]>;
  /** These run whole or not at all in the database, and write the log themselves. */
  addDesk(d: { kind: string; name: string; city: string; state: string; grp: number; sample: boolean }, emails: string[], by: string): Promise<void>;
  addMembers(desk: string, emails: string[], by: string): Promise<void>;
  removeMember(desk: string, email: string, by: string): Promise<void>;
  decline(need: string, desk: string, by: string): Promise<void>;
  closeDesk(desk: string, by: string): Promise<void>;
  /** Approves a waiting draft. A stock order's buying request is posted in the same step. */
  approve(draft: string, desk: string, by: string, a: { final: string | null; qty: number | null; by_date: string | null }): Promise<void>;
  /** Sets aside the most an AI call can cost, or refuses with AI_LIMIT (migration 0007). */
  aiStart(a: { id: string; desk: string; record: string; by: string; kind: string; lang: string; most: number; total: number }): Promise<void>;
  aiEnd(id: string, a: { ok: boolean; cost: number | null; tokensIn: number | null; tokensOut: number | null; model: string | null }): Promise<void>;
  /** AI drafts asked for this month by every desk, and what they cost. */
  aiMonth(): Promise<{ drafts: number; micro: number }>;
  /** Erases a record and the words of every draft made from it. */
  eraseRecord(record: string, desk: string, by: string): Promise<void>;
}

/** A refusal the person may read. Never holds a private detail. */
export class BazaarError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const CHUNK = 100;
const COLUMN = /^[a-z_]{1,40}$/;
const quoted = (v: string) => `"${v.replace(/["\\]/g, '\\$&')}"`;

export class BazaarRestStore implements BazaarStore {
  constructor(private readonly url: string, private readonly key: string, private readonly fetchImpl: typeof fetch = fetch) {}

  private async req(path: string, init: RequestInit = {}): Promise<Row[]> {
    const res = await this.fetchImpl(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: this.key, ...(isLegacyJwt(this.key) ? { authorization: `Bearer ${this.key}` } : {}), 'content-type': 'application/json', prefer: 'return=representation' },
    });
    const text = await res.text();
    if (res.ok) { const out = text ? JSON.parse(text) : []; return Array.isArray(out) ? out : []; }
    let e: { code?: string; message?: string } = {};
    try { e = JSON.parse(text); } catch { /* not JSON: use the status alone */ }
    // P0001 is a rule in our own migration, worded for people. Anything else may quote the row, so only its code is kept.
    if (e.code === 'P0001' && e.message) throw new BazaarError(e.message, 409);
    if (e.code === '23505') throw new BazaarError('That was already sent', 409);
    if (['23514', '22P02', '22003', '22007', '22008', '23503'].includes(e.code ?? '')) throw new BazaarError('Some details are not valid');
    if (['PGRST205', '42P01', 'PGRST202'].includes(e.code ?? '')) throw new BazaarError('The SIXXAB Bazaar database is not set up yet', 503);
    throw new Error(`Bazaar database ${res.status} ${String(e.code ?? '').slice(0, 10)}`);
  }
  private query(where: Where): string[] {
    return Object.entries(where).map(([k, v]) => {
      if (!COLUMN.test(k)) throw new Error('Bad column');
      return Array.isArray(v) ? `${k}=in.(${encodeURIComponent(v.map(quoted).join(','))})` : `${k}=eq.${encodeURIComponent(v)}`;
    });
  }
  async list(table: Table, where: Where, o: { order?: string; limit?: number } = {}) {
    if (Object.values(where).some((v) => Array.isArray(v) && !v.length)) return [];
    // A long list of ids would make the address too long for the database's gateway, so it is asked for in parts.
    const long = Object.entries(where).find(([, v]) => Array.isArray(v) && v.length > CHUNK);
    if (long) {
      const ids = long[1] as string[], parts: string[][] = [];
      for (let i = 0; i < ids.length; i += CHUNK) parts.push(ids.slice(i, i + CHUNK));
      const rows: Row[] = (await Promise.all(parts.map((p) => this.list(table, { ...where, [long[0]]: p }, o)))).flat();
      const [key, dir] = (o.order ?? '').split('.');
      return (key ? rows.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (dir === 'desc' ? -1 : 1)) : rows).slice(0, o.limit ?? 200);
    }
    return this.req(`${TABLES[table]}?${[...this.query(where), 'select=*', `limit=${o.limit ?? 200}`, ...(o.order ? [`order=${o.order}`] : [])].join('&')}`);
  }
  async add(table: Table, row: Row) { return (await this.req(TABLES[table], { method: 'POST', body: JSON.stringify(row) }))[0] ?? {}; }
  async change(table: Table, where: Where, patch: Row) {
    if (!Object.keys(where).length) throw new Error('A change needs a filter');
    return this.req(`${TABLES[table]}?${this.query(where).join('&')}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  private async run(fn: string, args: Row) { await this.req(`rpc/sixxab_bazaar_${fn}`, { method: 'POST', body: JSON.stringify(args) }); }
  async addDesk(d: { kind: string; name: string; city: string; state: string; grp: number; sample: boolean }, emails: string[], by: string) { await this.run('desk_add', { p_kind: d.kind, p_name: d.name, p_city: d.city, p_state: d.state, p_grp: d.grp, p_sample: d.sample, p_emails: emails.join(' '), p_by: by }); }
  async addMembers(desk: string, emails: string[], by: string) { await this.run('members_add', { p_desk: desk, p_emails: emails.join(' '), p_by: by }); }
  async removeMember(desk: string, email: string, by: string) { await this.run('member_remove', { p_desk: desk, p_email: email, p_by: by }); }
  async decline(need: string, desk: string, by: string) { await this.run('decline', { p_need: need, p_desk: desk, p_by: by }); }
  async closeDesk(desk: string, by: string) { await this.run('close', { p_desk: desk, p_by: by }); }
  async approve(draft: string, desk: string, by: string, a: { final: string | null; qty: number | null; by_date: string | null }) { await this.run('approve', { p_draft: draft, p_desk: desk, p_by: by, p_final: a.final, p_qty: a.qty, p_by_date: a.by_date }); }
  async eraseRecord(record: string, desk: string, by: string) { await this.run('record_erase', { p_record: record, p_desk: desk, p_by: by }); }
  async aiStart(a: { id: string; desk: string; record: string; by: string; kind: string; lang: string; most: number; total: number }) { await this.run('ai_start', { p_id: a.id, p_desk: a.desk, p_record: a.record, p_by: a.by, p_kind: a.kind, p_lang: a.lang, p_most: a.most, p_total: a.total }); }
  async aiMonth() { const [m] = await this.req('rpc/sixxab_bazaar_ai_month', { method: 'POST', body: '{}' }); return { drafts: Number(m?.drafts ?? 0), micro: Number(m?.micro ?? 0) }; }
  async aiEnd(id: string, a: { ok: boolean; cost: number | null; tokensIn: number | null; tokensOut: number | null; model: string | null }) { await this.run('ai_end', { p_id: id, p_ok: a.ok, p_cost: a.cost, p_in: a.tokensIn, p_out: a.tokensOut, p_model: a.model }); }
}
