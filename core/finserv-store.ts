// Where the SIXXAB Finserv adviser desk keeps its records: supabase/finserv/0001_finserv.sql, never the main project.
// The database is the last word on every rule. This file only carries requests to it and its refusals back.
import { isLegacyJwt } from './supabase-store.js';

export type Table = 'countries' | 'desks' | 'members' | 'contacts' | 'requests' | 'papers' | 'renewals' | 'log';
export type Row = Record<string, unknown>;
export type Where = Record<string, string | string[]>;
export interface ListOptions { order?: string; limit?: number; cols?: string }
export interface FinservStore {
  list(table: Table, where: Where, opts?: ListOptions): Promise<Row[]>;
  add(table: Table, row: Row): Promise<Row>;
  /** Changes the rows that match and returns them; an empty list means nothing matched (someone else got there first). */
  change(table: Table, where: Where, patch: Row): Promise<Row[]>;
  erase(contactId: string, by: string): Promise<void>;
  /** Closes a desk and erases its people in one step. */
  closeDesk(deskId: string, by: string): Promise<void>;
  removeMember(deskId: string, email: string): Promise<Row[]>;
}

/** A refusal the person may read. Never holds a name, phone or message. */
export class FinservError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const COLUMN = /^[a-z_]{1,40}$/;
const quoted = (v: string) => `"${v.replace(/["\\]/g, '\\$&')}"`;

/** Turns a database refusal into words for the person. Only our own rules (P0001) are worded for people; anything else may quote the row. */
function refusal(status: number, body: string): Error {
  let e: { code?: string; message?: string } = {};
  try { e = JSON.parse(body); } catch { /* not JSON: use the status alone */ }
  if (e.code === 'P0001' && e.message) return new FinservError(e.message, 409);
  if (e.code === '23505') return new FinservError('That is already there', 409);
  if (e.code === '23514' || e.code === '22P02') return new FinservError('Some details are not valid');
  if (e.code === 'PGRST205' || e.code === '42P01') return new FinservError('The SIXXAB Finserv database is not set up yet', 503);
  return new Error(`Finserv database ${status} ${String(e.code ?? '').slice(0, 10)}`);
}

export class FinservRestStore implements FinservStore {
  constructor(private readonly url: string, private readonly key: string, private readonly fetchImpl: typeof fetch = fetch) {}

  private async req(path: string, init: RequestInit = {}): Promise<Row[]> {
    const headers = { apikey: this.key, ...(isLegacyJwt(this.key) ? { authorization: `Bearer ${this.key}` } : {}), 'content-type': 'application/json', prefer: 'return=representation' };
    const res = await this.fetchImpl(`${this.url}/rest/v1/${path}`, { ...init, headers }), text = await res.text();
    if (!res.ok) throw refusal(res.status, text);
    const out = text ? JSON.parse(text) : [];
    return Array.isArray(out) ? out : [];
  }
  private query(where: Where): string[] {
    return Object.entries(where).map(([k, v]) => {
      if (!COLUMN.test(k)) throw new Error('Bad column');
      return Array.isArray(v) ? `${k}=in.(${encodeURIComponent(v.map(quoted).join(','))})` : `${k}=eq.${encodeURIComponent(v)}`;
    });
  }
  async list(table: Table, where: Where, o: ListOptions = {}) {
    if (Object.values(where).some((v) => Array.isArray(v) && !v.length)) return [];
    return this.req(`finserv_${table}?${[...this.query(where), `select=${o.cols ?? '*'}`, `limit=${o.limit ?? 200}`, ...(o.order ? [`order=${o.order}`] : [])].join('&')}`);
  }
  async add(table: Table, row: Row) { return (await this.req(`finserv_${table}`, { method: 'POST', body: JSON.stringify(row) }))[0] ?? {}; }
  async change(table: Table, where: Where, patch: Row) {
    if (!Object.keys(where).length) throw new Error('A change needs a filter');
    return this.req(`finserv_${table}?${this.query(where).join('&')}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }
  async erase(contactId: string, by: string) { await this.req('rpc/finserv_erase', { method: 'POST', body: JSON.stringify({ p_contact: contactId, p_by: by }) }); }
  async closeDesk(deskId: string, by: string) { await this.req('rpc/finserv_close_desk', { method: 'POST', body: JSON.stringify({ p_desk: deskId, p_by: by }) }); }
  async removeMember(deskId: string, email: string) { return this.req(`finserv_members?${this.query({ desk_id: deskId, email }).join('&')}`, { method: 'DELETE' }); }
}
