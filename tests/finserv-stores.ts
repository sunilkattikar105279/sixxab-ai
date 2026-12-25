// Two stores for the adviser desk tests: memory (every run) and a real Postgres reached through the real REST client
// (FINSERV_TEST_DB=1 with PG* set, after supabase/finserv/0001_finserv.sql). The second proves the client and the rules together.
import { execFileSync } from 'node:child_process';
import { FinservError, FinservRestStore, type FinservStore, type ListOptions, type Row, type Table, type Where } from '../core/finserv-store.js';

const DEFAULTS: Partial<Record<Table, Row>> = { requests: { stage: 'new', draft: null, approved_by: null, passed_to: null, agreed_by: null }, renewals: { stage: 'due', draft: null, approved_by: null }, papers: { ready: false }, contacts: { erased_at: null } };

export class MemoryFinservStore implements FinservStore {
  t: Record<Table, Row[]> = { countries: [{ id: 'in', open: false }], desks: [], members: [], contacts: [], requests: [], papers: [], renewals: [], log: [] };
  private hit(where: Where) { return (r: Row) => Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(String(r[k])) : String(r[k]) === v)); }
  async list(t: Table, where: Where, o: ListOptions = {}) { return this.t[t].filter(this.hit(where)).slice(0, o.limit ?? 200).map((r) => ({ ...r })); }
  async add(t: Table, row: Row) {
    const d = this.t.desks.find((x) => x.id === row.desk_id);
    if ((t === 'requests' && row.kind === 'cover') || t === 'renewals') { if (!d?.irdai_reg) throw new FinservError('This desk has no IRDAI registration, so it cannot do insurance work', 409); }
    if (t === 'requests' && row.kind === 'bank' && !d?.loan_ref) throw new FinservError('This desk has no lender agreement, so it cannot take loan or account requests', 409);
    if (t === 'desks' && !row.sample && !this.t.countries[0]!.open) throw new FinservError('This country is not open yet, so only sample desks can be added', 409);
    const r = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[t], ...row }; this.t[t].push(r); return { ...r };
  }
  async change(t: Table, where: Where, patch: Row) {
    const rows = this.t[t].filter(this.hit(where));
    if (['replied', 'reminded'].includes(String(patch.stage)) && rows.some((r) => r.draft !== patch.draft)) throw new FinservError(`Approve exactly the ${t === 'requests' ? 'reply' : 'reminder'} that was saved`, 409);
    for (const r of rows) Object.assign(r, patch);
    return rows.map((r) => ({ ...r }));
  }
  async erase(id: string, by: string) {
    for (const r of this.t.requests) if (r.contact_id === id) { Object.assign(r, { stage: 'withdrawn', draft: null, need: 'Erased', lang: '', passed_to: null }); this.t.papers = this.t.papers.filter((p) => p.request_id !== r.id); }
    for (const r of this.t.renewals) if (r.contact_id === id) Object.assign(r, { stage: 'withdrawn', draft: null, policy: 'Erased', lang: '' });
    for (const c of this.t.contacts) if (c.id === id) Object.assign(c, { name: null, phone: null, withdraw_hash: null, erased_at: 'now' });
    this.t.log.push({ actor: by, action: 'erased', ref: id });
  }
  async closeDesk(id: string, by: string) {
    for (const r of [...this.t.requests, ...this.t.renewals].filter((x) => x.desk_id === id && x.stage !== 'withdrawn')) await this.erase(String(r.contact_id), by);
    for (const d of this.t.desks) if (d.id === id) d.status = 'closed';
  }
  async removeMember(desk: string, email: string) { const hit = this.hit({ desk_id: desk, email }), gone = this.t.members.filter(hit); this.t.members = this.t.members.filter((m) => !hit(m)); return gone; }
}

const lit = (v: unknown): string => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
/** Just enough of PostgREST to answer the client: filters, select, limit, order, insert, update, delete and the two functions. */
export const postgres: typeof fetch = async (input, init) => {
  const u = new URL(String(input)), name = u.pathname.split('/').pop()!, body = init?.body ? (JSON.parse(String(init.body)) as Row) : {};
  const where: string[] = [], opt: Record<string, string> = {};
  for (const [k, v] of u.searchParams) {
    if (['select', 'limit', 'order'].includes(k)) { opt[k] = v; continue; }
    const [, op, rest] = v.match(/^(eq|in)\.(.*)$/s)!;
    where.push(op === 'in' ? `${k}::text in (${(JSON.parse(`[${rest!.slice(1, -1)}]`) as string[]).map(lit).join(',')})` : `${k}::text = ${lit(rest)}`);
  }
  const w = where.length ? `where ${where.join(' and ')}` : '', keys = Object.keys(body), rows = (sql: string) => `with x as (${sql} returning *) select coalesce(json_agg(x), '[]') from x`;
  const q = name === 'finserv_erase' ? `select public.finserv_erase(${lit(body.p_contact)}, ${lit(body.p_by)})`
    : name === 'finserv_close_desk' ? `select public.finserv_close_desk(${lit(body.p_desk)}, ${lit(body.p_by)})`
    : init?.method === 'DELETE' ? rows(`delete from ${name} ${w}`)
    : init?.method === 'POST' ? rows(`insert into ${name} (${keys}) values (${keys.map((k) => lit(body[k]))})`)
    : init?.method === 'PATCH' ? rows(`update ${name} set ${keys.map((k) => `${k} = ${lit(body[k])}`)} ${w}`)
    : `select coalesce(json_agg(x), '[]') from (select ${opt.select} from ${name} ${w} ${opt.order ? `order by ${opt.order.replace('.', ' ')}` : ''} limit ${opt.limit}) x`;
  try { return new Response(execFileSync('psql', ['-qtAX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', 'set role service_role', '-c', q], { encoding: 'utf8', stdio: 'pipe' }).trim() || '[]'); }
  catch (e) { const m = String((e as { stderr?: string }).stderr).match(/ERROR:\s+(\w{5}): (.*)/); return new Response(JSON.stringify({ code: m?.[1], message: m?.[2] }), { status: 400 }); }
};

export function freshStore(): FinservStore {
  if (!process.env.FINSERV_TEST_DB) return new MemoryFinservStore();
  // The tables protect themselves, so a clean start removes the rows with triggers off.
  execFileSync('psql', ['-qX', '-v', 'ON_ERROR_STOP=1', '-c', 'set session_replication_role = replica; delete from finserv_log; delete from finserv_papers; delete from finserv_requests; delete from finserv_renewals; delete from finserv_contacts; delete from finserv_members; delete from finserv_desks; update finserv_countries set law=false,entity=false,privacy=false,grievance=false,offers=false,pay=false,open=false;'], { stdio: 'pipe' });
  return new FinservRestStore('http://db.test', 'sb_secret_x', postgres);
}
