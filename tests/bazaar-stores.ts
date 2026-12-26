// Two stores for the SIXXAB Bazaar desk tests: memory (every run) and a real Postgres reached through the real REST client
// (BAZAAR_TEST_DB=1 with PG* set, after migrations 0003, 0004, 0006 and 0007). The second proves the client and the rules together.
import { isDeepStrictEqual } from 'node:util';
import { execFileSync } from 'node:child_process';
import { AI_LIMIT, BazaarError, BazaarRestStore, type BazaarStore, type Row, type Table, type Where } from '../core/bazaar-store.js';

const DEFAULTS: Partial<Record<Table, Row>> = { desks: { status: 'approved', papers_by: null }, needs: { stage: 'open', win: null, win_desk: null, cancelled_by: null, chosen_by: null, confirmed_by: null, received_by: null }, quotes: { declined_at: null }, records: { rev: 1 }, drafts: { status: 'waiting', final: null, edited: false, need_id: null, reason: null, decided_by: null, decided_at: null, qty: null, unit: null, by_date: null, budget_minor: null, lang: 'en', writer: 'rules', note: null, ai_id: null } };
let clock = 0;
/** Two events never share a moment, as in the database. */
const tick = () => new Date((clock = Math.max(clock + 1, Date.now()))).toISOString();
const DRAFT_OF: Record<string, string> = { stock: 'order', due: 'reminder', camp: 'campaign' };
const progress = ({ spent: _s, leads: _l, ...rest }: Row) => rest;

export class MemoryBazaarStore implements BazaarStore {
  t: Record<Table, Row[]> = { regions: [{ sector: 'bazaar', region: 'in', open: false }], desks: [], members: [], needs: [], quotes: [], log: [], records: [], drafts: [], ai: [] };
  private hit(where: Where) { return (r: Row) => Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(String(r[k])) : String(r[k]) === v)); }
  async list(t: Table, where: Where, o: { limit?: number } = {}) { return this.t[t].filter(this.hit(where)).slice(0, o.limit ?? 200).map((r) => ({ ...r })); }
  async add(t: Table, row: Row) {
    if (t === 'desks' && !row.sample && !this.t.regions[0].open) throw new BazaarError('SIXXAB Bazaar is not open yet, so only sample desks can be added', 409);
    if ((t === 'quotes' && this.t.quotes.some((q) => q.need_id === row.need_id && q.desk_id === row.desk_id))) throw new BazaarError('That was already sent', 409);
    const r = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[t], ...row };
    if (t === 'drafts') { const rec = this.t.records.find((x) => x.id === row.record_id && x.desk_id === row.desk_id && x.rev === row.rev); if (!rec || DRAFT_OF[String(rec.kind)] !== row.kind) throw new BazaarError('This record changed. Reload and prepare it again', 409); }
    if (t === 'records') r.counted_at = tick();
    this.t[t].push(r);
    if (t === 'records') this.note(row.updated_by, 'record_added', r.id);
    if (t === 'drafts') this.note(row.made_by, 'draft_prepared', r.id);
    if (t === 'needs') this.note(row.posted_by, 'need_posted', r.id);
    if (t === 'quotes') this.note(row.sent_by, 'quote_sent', r.id);
    return { ...r };
  }
  private note(actor: unknown, action: string, ref: unknown, about?: string) { this.t.log.push({ sector: 'bazaar', actor, action, ref, about }); }
  async change(t: Table, where: Where, patch: Row) {
    const rows = this.t[t].filter(this.hit(where));
    for (const r of rows) {
      if (t === 'records' && (r.name !== patch.name || !isDeepStrictEqual(progress(r.data as Row), progress(patch.data as Row)))) {
        r.rev = Number(r.rev) + 1;
        for (const d of this.t.drafts) if (d.record_id === r.id && d.status === 'waiting') d.status = 'withdrawn';
      }
      if (t === 'records' && r.kind === 'stock') {
        const [was, now] = [r.data as Row, patch.data as Row];
        if (was.unit !== now.unit && this.t.drafts.some((d) => d.record_id === r.id && this.t.needs.some((n) => n.id === d.need_id && ['open', 'chosen', 'ordered'].includes(String(n.stage))))) throw new BazaarError('An order for this item is still open, so its unit cannot change yet', 409);
        if (was.stock !== now.stock) r.counted_at = tick();
      }
      if (t === 'needs' && patch.stage === 'delivered') r.received_at = tick();
      if (t === 'drafts') this.decide(r, String(patch.decided_by), String(patch.status));
      if (t === 'records') this.note(patch.updated_by, 'record_changed', r.id);
      Object.assign(r, patch);
      if (t !== 'needs') continue;
      r.win_desk = this.t.quotes.find((q) => q.id === r.win)?.desk_id ?? null;
      const said = ({ chosen: [r.chosen_by, 'quote_chosen'], ordered: [r.confirmed_by, 'order_confirmed'], delivered: [r.received_by, 'order_received'], cancelled: [r.cancelled_by, 'need_cancelled'] } as Record<string, unknown[]>)[String(patch.stage)];
      if (said) this.note(said[0], String(said[1]), r.id);
    }
    return rows.map((r) => ({ ...r }));
  }
  async addDesk(d: Row, emails: string[], by: string) { const r = await this.add('desks', { ...d, approved_by: by }); this.note(by, 'desk_added', r.id); await this.addMembers(String(r.id), emails, by); }
  async addMembers(desk: string, emails: string[], by: string) {
    if (!this.t.desks.some((d) => d.id === desk && d.status === 'approved')) throw new BazaarError('This desk is closed', 409);
    for (const email of emails) if (!this.t.members.some((m) => m.email === email && m.desk_id === desk)) { this.t.members.push({ desk_id: desk, email }); this.note(by, 'member_added', desk, email); }
  }
  async removeMember(desk: string, email: string, by: string) {
    const hit = this.hit({ desk_id: desk, email });
    if (!this.t.members.some(hit)) throw new BazaarError('That person is not on this desk', 409);
    this.t.members = this.t.members.filter((m) => !hit(m)); this.note(by, 'member_removed', desk, email);
  }
  async decline(need: string, desk: string, by: string) {
    const n = this.t.needs.find((x) => x.id === need && x.stage === 'chosen'), q = this.t.quotes.find((x) => x.id === n?.win && x.desk_id === desk);
    if (!n || !q) throw new BazaarError('There is no order here to decline', 409);
    q.declined_at = 'now'; Object.assign(n, { stage: 'open', win: null, win_desk: null, cancelled_by: null, chosen_by: null });
    this.t.log.push({ sector: 'bazaar', actor: by, action: 'order_declined', ref: need });
  }
  private decide(d: Row, by: string, status: string) {
    const desk = this.t.desks.find((x) => x.id === d.desk_id);
    if (!desk?.sample && !this.t.members.some((m) => m.desk_id === d.desk_id && m.email === by)) throw new BazaarError('A named person of this desk must decide', 409);
    Object.assign(d, { status, decided_by: by, decided_at: new Date().toISOString() });
    this.note(by, status === 'approved' && d.edited ? 'draft_approved_edited' : `draft_${status}`, d.id);
  }
  async approve(draft: string, desk: string, by: string, a: { final: string | null; qty: number | null; by_date: string | null }) {
    const d = this.t.drafts.find((x) => x.id === draft && x.desk_id === desk);
    if (!d || d.status !== 'waiting') throw new BazaarError('This was already decided, or its record changed', 409);
    d.status = 'approved'; // the database holds the row while it works
    if (d.kind === 'order') {
      const home = this.t.desks.find((x) => x.id === desk)!, rec = this.t.records.find((x) => x.id === d.record_id)!;
      const n = await this.add('needs', { desk_id: desk, want: rec.name, grp: home.grp, qty: a.qty, unit: d.unit, city: home.city, state: home.state, by_date: a.by_date, posted_by: by });
      Object.assign(d, { need_id: n.id, edited: a.qty !== d.qty || a.by_date !== d.by_date }); rec.rev = Number(rec.rev) + 1;
    } else Object.assign(d, { final: a.final, edited: a.final !== d.body });
    this.decide(d, by, 'approved');
  }
  async eraseRecord(record: string, desk: string, by: string) {
    const at = this.t.records.findIndex((x) => x.id === record && x.desk_id === desk);
    if (at < 0) throw new BazaarError('That record was not found', 409);
    this.t.records.splice(at, 1);
    for (const d of this.t.drafts) if (d.record_id === record) Object.assign(d, { body: 'Erased', final: null, reason: null, status: d.status === 'waiting' ? 'withdrawn' : d.status });
    this.note(by, 'record_erased', record);
  }
  async aiStart(a: { id: string; desk: string; record: string; by: string; kind: string; lang: string; most: number; total: number }) {
    if (this.t.ai.some((x) => x.record_id === a.record && x.status === 'started')) throw new BazaarError('AI is already writing this draft. Please wait a minute', 409);
    const spent = this.t.ai.reduce((n, x) => n + Number(x.cost_micro), 0);
    if (this.t.ai.filter((x) => x.desk_id === a.desk).length >= 60 || spent + a.most > a.total) throw new BazaarError(AI_LIMIT, 409);
    this.t.ai.push({ id: a.id, desk_id: a.desk, record_id: a.record, kind: a.kind, lang: a.lang, status: 'started', cost_micro: a.most, asked_by: a.by, created_at: new Date().toISOString() });
  }
  async aiMonth() { return { drafts: this.t.ai.length, micro: this.t.ai.reduce((n, x) => n + Number(x.cost_micro), 0) }; }
  async aiEnd(id: string, a: { ok: boolean; cost: number | null; tokensIn: number | null; tokensOut: number | null; model: string | null }) {
    const x = this.t.ai.find((y) => y.id === id && y.status === 'started')!;
    Object.assign(x, { status: a.ok ? 'done' : 'failed', cost_micro: a.cost ?? x.cost_micro, tokens_in: a.tokensIn, tokens_out: a.tokensOut, model: a.model });
  }
  async closeDesk(desk: string, by: string) {
    for (const x of this.t.records.filter((y) => y.desk_id === desk)) await this.eraseRecord(String(x.id), desk, by);
    for (const n of this.t.needs.filter((x) => x.stage === 'chosen')) if (this.t.quotes.some((q) => q.id === n.win && q.desk_id === desk)) await this.decline(String(n.id), desk, by);
    for (const n of this.t.needs) if (n.desk_id === desk && ['open', 'chosen'].includes(String(n.stage))) n.stage = 'cancelled';
    this.t.members = this.t.members.filter((m) => m.desk_id !== desk);
    for (const d of this.t.desks) if (d.id === desk) d.status = 'closed';
  }
}

const lit = (v: unknown): string => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v === 'object' ? lit(JSON.stringify(v)) : `'${String(v).replace(/'/g, "''")}'`);
const psql = (sql: string[]) => execFileSync('psql', ['-qtAX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', ...sql.flatMap((q) => ['-c', q])], { encoding: 'utf8', stdio: 'pipe' }).trim();
/** Just enough of PostgREST to answer the client: filters, limit, order, insert, update, delete and our functions. */
export const postgres: typeof fetch = async (input, init) => {
  const u = new URL(String(input)), name = u.pathname.split('/').pop()!, body = init?.body ? (JSON.parse(String(init.body)) as Row) : {}, keys = Object.keys(body);
  const where: string[] = [], opt: Record<string, string> = {};
  for (const [k, v] of u.searchParams) {
    if (['select', 'limit', 'order'].includes(k)) { opt[k] = v; continue; }
    const [, op, rest] = v.match(/^(eq|in)\.(.*)$/s)!;
    where.push(op === 'in' ? `${k}::text in (${(JSON.parse(`[${rest.slice(1, -1)}]`) as string[]).map(lit).join(',')})` : `${k}::text = ${lit(rest)}`);
  }
  const w = where.length ? `where ${where.join(' and ')}` : '', all = (q: string) => `with x as (${q} returning *) select coalesce(json_agg(x), '[]') from x`;
  const q = name.endsWith('_ai_month') ? `select json_agg(x) from public.${name}() x`
    : u.pathname.includes('/rpc/') ? `select public.${name}(${keys.map((k) => `${k} => ${lit(body[k])}`)})`
    : init?.method === 'DELETE' ? all(`delete from ${name} ${w}`)
    : init?.method === 'POST' ? all(`insert into ${name} (${keys}) values (${keys.map((k) => lit(body[k]))})`)
    : init?.method === 'PATCH' ? all(`update ${name} set ${keys.map((k) => `${k} = ${lit(body[k])}`)} ${w}`)
    : `select coalesce(json_agg(x), '[]') from (select * from ${name} ${w} ${opt.order ? `order by ${opt.order.replace('.', ' ')}` : ''} limit ${opt.limit ?? 'all'}) x`;
  try { return new Response(psql(['set role service_role', q]) || '[]'); }
  catch (e) { const m = String((e as { stderr?: string }).stderr).match(/ERROR:\s+(\w{5}): (.*)/); return new Response(JSON.stringify({ code: m?.[1], message: m?.[2] }), { status: 400 }); }
};

export async function openRegion(s: BazaarStore): Promise<void> {
  await s.change('regions', { sector: 'bazaar', region: 'in' }, { law: true, privacy: true, grievance: true, data: true, ads: true, pay: true, open: true, changed_by: 'boss@x.com' });
}
export function freshStore(): BazaarStore {
  if (!process.env.BAZAAR_TEST_DB) return new MemoryBazaarStore();
  // The tables protect themselves, so a clean start empties them with triggers off.
  psql(["set session_replication_role = replica; update sixxab_bazaar_needs set win = null; delete from sixxab_bazaar_drafts; delete from sixxab_bazaar_ai; delete from sixxab_bazaar_records; delete from sixxab_bazaar_quotes; delete from sixxab_bazaar_needs; delete from sixxab_bazaar_members; delete from sixxab_bazaar_desks; delete from sixxab_sector_log; update sixxab_sector_regions set law=false,privacy=false,grievance=false,data=false,ads=false,pay=false,open=false;"]);
  return new BazaarRestStore('http://db.test', 'sb_secret_x', postgres);
}
