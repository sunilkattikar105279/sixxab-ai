// Two stores for the SIXXAB Health tests: memory (every run) and a real Postgres reached through the real REST client
// (HEALTH_TEST_DB=1 with PG* set, after supabase/health/0001_health.sql). The second proves the client and the rules together.
import { execFileSync } from 'node:child_process';
import { HealthError, HealthRestStore, type HealthStore, type Row, type Table, type Where } from '../core/health-store.js';
import { COUNTRIES } from '../core/health.js';

const DEFAULTS: Partial<Record<Table, Row>> = { requests: { stage: 'new', draft: null, approved_by: null }, rfqs: { stage: 'open', win: null, fee_minor: null, ordered_by: null }, posts: { status: 'waiting', decided_by: null }, contacts: { erased_at: null } };

export class MemoryHealthStore implements HealthStore {
  t: Record<Table, Row[]> = { countries: COUNTRIES.map((c) => ({ id: c.id, open: false })), desks: [], members: [], contacts: [], requests: [], rfqs: [], quotes: [], posts: [], log: [] };
  private hit(where: Where) { return (r: Row) => Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(String(r[k])) : String(r[k]) === v)); }
  async list(t: Table, where: Where, o: { limit?: number } = {}) { return this.t[t].filter(this.hit(where)).slice(0, o.limit ?? 200).map((r) => ({ ...r })); }
  async add(t: Table, row: Row) {
    if (t === 'quotes' && this.t.quotes.some((q) => q.rfq_id === row.rfq_id && q.desk_id === row.desk_id)) throw new HealthError('That was already sent', 409);
    const r = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[t], ...row }; this.t[t].push(r); return { ...r };
  }
  async change(t: Table, where: Where, patch: Row) {
    const rows = this.t[t].filter(this.hit(where));
    if (t === 'requests' && patch.stage === 'replied' && rows.some((r) => r.draft !== patch.draft)) throw new HealthError('Approve exactly the reply that was saved', 409);
    for (const r of rows) { Object.assign(r, patch); if (patch.stage === 'ordered') r.fee_minor = Math.round(Number(this.t.quotes.find((q) => q.id === r.win)?.price_minor) * Number(r.pct) / 100); }
    return rows.map((r) => ({ ...r }));
  }
  async erase(id: string, by: string) {
    for (const r of this.t.requests) if (r.contact_id === id) Object.assign(r, { stage: 'withdrawn', draft: null, need: 'Erased', lang: '' });
    for (const c of this.t.contacts) if (c.id === id) Object.assign(c, { name: null, phone: null, withdraw_hash: null, erased_at: 'now' });
    this.t.log.push({ actor: by, action: 'erased', ref: id });
  }
  async closeDesk(id: string, by: string) { for (const r of this.t.requests.filter((x) => x.desk_id === id)) await this.erase(String(r.contact_id), by); for (const d of this.t.desks) if (d.id === id) d.status = 'closed'; }
  async removeMember(desk: string, email: string) { const hit = this.hit({ desk_id: desk, email }), gone = this.t.members.filter(hit); this.t.members = this.t.members.filter((m) => !hit(m)); return gone; }
}

const lit = (v: unknown): string => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
/** Just enough of PostgREST to answer the client: filters, select, limit, order, insert, update and the erase function. */
const postgres: typeof fetch = async (input, init) => {
  const u = new URL(String(input)), name = u.pathname.split('/').pop()!, body = init?.body ? (JSON.parse(String(init.body)) as Row) : {};
  const where: string[] = [], opt: Record<string, string> = {};
  for (const [k, v] of u.searchParams) {
    if (['select', 'limit', 'order'].includes(k)) { opt[k] = v; continue; }
    const [, op, rest] = v.match(/^(eq|in)\.(.*)$/s)!;
    where.push(op === 'in' ? `${k}::text in (${(JSON.parse(`[${rest.slice(1, -1)}]`) as string[]).map(lit).join(',')})` : `${k}::text = ${lit(rest)}`);
  }
  const w = where.length ? `where ${where.join(' and ')}` : '', keys = Object.keys(body);
  const q = name === 'health_erase' ? `select public.health_erase(${lit(body.p_contact)}, ${lit(body.p_by)})`
    : name === 'health_close_desk' ? `select public.health_close_desk(${lit(body.p_desk)}, ${lit(body.p_by)})`
    : init?.method === 'DELETE' ? `with x as (delete from ${name} ${w} returning *) select coalesce(json_agg(x), '[]') from x`
    : init?.method === 'POST' ? `with x as (insert into ${name} (${keys}) values (${keys.map((k) => lit(body[k]))}) returning *) select coalesce(json_agg(x), '[]') from x`
    : init?.method === 'PATCH' ? `with x as (update ${name} set ${keys.map((k) => `${k} = ${lit(body[k])}`)} ${w} returning *) select coalesce(json_agg(x), '[]') from x`
    : `select coalesce(json_agg(x), '[]') from (select ${opt.select} from ${name} ${w} ${opt.order ? `order by ${opt.order.replace('.', ' ')}` : ''} limit ${opt.limit}) x`;
  try { return new Response(execFileSync('psql', ['-qtAX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', 'set role service_role', '-c', q], { encoding: 'utf8', stdio: 'pipe' }).trim() || '[]'); }
  catch (e) { const m = String((e as { stderr?: string }).stderr).match(/ERROR:\s+(\w{5}): (.*)/); return new Response(JSON.stringify({ code: m?.[1], message: m?.[2] }), { status: 400 }); }
};

export function freshStore(): HealthStore {
  if (!process.env.HEALTH_TEST_DB) return new MemoryHealthStore();
  // The tables protect themselves, so a clean start removes the schema's rows with triggers off.
  execFileSync('psql', ['-qX', '-v', 'ON_ERROR_STOP=1', '-c', "set session_replication_role = replica; delete from health_log; delete from health_posts; update health_rfqs set win = null; delete from health_quotes; delete from health_rfqs; delete from health_requests; delete from health_contacts; delete from health_members; delete from health_desks; update health_countries set law=false,privacy=false,grievance=false,data=false,ads=false,pay=false,open=false;"], { stdio: 'pipe' });
  return new HealthRestStore('http://db.test', 'sb_secret_x', postgres);
}
