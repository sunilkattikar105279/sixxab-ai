// Where SIXXAB Health keeps its records: the health_ tables (supabase/health/0001_health.sql). Which project holds them: server/routes/care.ts.
// The database is the last word on every rule. This file only carries requests to it and its refusals back.
import { isLegacyJwt } from './supabase-store.js';

export type Table = 'countries' | 'desks' | 'members' | 'contacts' | 'requests' | 'rfqs' | 'quotes' | 'posts' | 'log';
export type Row = Record<string, unknown>;
export type Where = Record<string, string | string[]>;
export interface HealthStore {
  list(table: Table, where: Where, opts?: { order?: string; limit?: number; cols?: string }): Promise<Row[]>;
  add(table: Table, row: Row): Promise<Row>;
  /** Changes the rows that match and returns them; an empty list means nothing matched (someone else got there first). */
  change(table: Table, where: Where, patch: Row): Promise<Row[]>;
  erase(contactId: string, by: string): Promise<void>;
  /** Closes a desk and erases its people in one step. */
  closeDesk(deskId: string, by: string): Promise<void>;
  removeMember(deskId: string, email: string): Promise<Row[]>;
}

/** A refusal the person may read. Never holds a name, phone or message. */
export class HealthError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const COLUMN = /^[a-z_]{1,40}$/;
const value = (v: string) => `"${v.replace(/["\\]/g, '\\$&')}"`;

export class HealthRestStore implements HealthStore {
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
    if (e.code === 'P0001' && e.message) throw new HealthError(e.message, 409);
    if (e.code === '23505') throw new HealthError('That was already sent', 409);
    if (e.code === '23514' || e.code === '22P02') throw new HealthError('Some details are not valid');
    if (e.code === 'PGRST205' || e.code === '42P01') throw new HealthError('The SIXXAB Health database is not set up yet', 503);
    throw new Error(`Health database ${res.status} ${String(e.code ?? '').slice(0, 10)}`);
  }
  private query(where: Where): string[] {
    return Object.entries(where).map(([k, v]) => {
      if (!COLUMN.test(k)) throw new Error('Bad column');
      return Array.isArray(v) ? `${k}=in.(${encodeURIComponent(v.map(value).join(','))})` : `${k}=eq.${encodeURIComponent(v)}`;
    });
  }
  async list(table: Table, where: Where, o: { order?: string; limit?: number; cols?: string } = {}) {
    if (Object.values(where).some((v) => Array.isArray(v) && !v.length)) return [];
    const q = [...this.query(where), `select=${o.cols ?? '*'}`, `limit=${o.limit ?? 200}`];
    if (o.order) q.push(`order=${o.order}`);
    return this.req(`health_${table}?${q.join('&')}`);
  }
  async add(table: Table, row: Row) { return (await this.req(`health_${table}`, { method: 'POST', body: JSON.stringify(row) }))[0] ?? {}; }
  async change(table: Table, where: Where, patch: Row) {
    if (!Object.keys(where).length) throw new Error('A change needs a filter');
    return this.req(`health_${table}?${this.query(where).join('&')}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async erase(contactId: string, by: string) { await this.req('rpc/health_erase', { method: 'POST', body: JSON.stringify({ p_contact: contactId, p_by: by }) }); }
  async closeDesk(deskId: string, by: string) { await this.req('rpc/health_close_desk', { method: 'POST', body: JSON.stringify({ p_desk: deskId, p_by: by }) }); }
  async removeMember(deskId: string, email: string) { return this.req(`health_members?${this.query({ desk_id: deskId, email }).join('&')}`, { method: 'DELETE' }); }
}
