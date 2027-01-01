// /api/flow: the workflow board (core/workflow.ts holds the rules; docs/workflow.md). SIXXAB admins run Homsaya's packs in the home
// workspace; anyone else signed in is a small business and only ever reaches its own workspace, once SIXXAB has switched it on.
// GET  ?bills=all → every invoice of the caller's own business, for the accountant's file.
// GET  → open cases (late ones first), jobs with no case yet, agents' budgets and stop switches.
// POST → { action: 'start', jobId } or { action: 'start', pack, area, lines? } for a practice case; 'prepare' runs the step's agent;
//        'approve' | 'back' | 'stop' move a case; 'switch' | 'budget' control the agents. A business: 'join', 'items' (its price list)
//        and 'start' with an item, then 'tax', 'invoice', 'paid', 'credit', 'advance' and 'refund' for its bills (core/bills.ts),
//        'renew' for a membership and 'staff_*' for its people (core/staff.ts); an admin: 'pilot' lets a business in or pauses it. Nothing here sends, publishes or pays.
import { BILL_ACTIONS, BillError, actBills, loadBills } from '../../core/bills.js';
import { isAdmin } from '../../core/automation.js';
import { LocalError, computeLocal, loadLocal } from '../../core/local-desk.js';
import { stepGoal } from '../../core/packs.js';
import { createTask, runTask, type RuntimeDeps } from '../../core/runtime.js';
import { STAFF_ACTIONS, StaffError, actStaff } from '../../core/staff.js';
import type { Store } from '../../core/store.js';
import { FlowError, REASONS, actFlow, dayLimit, joinPilot, loadFlow, memberCode, pilotOn, packBlocked, packSpend, prepareStep, startCase, viewFlow, type FlowWho } from '../../core/workflow.js';
import { HttpError, depsFor, handle, json, readJson, requireUser } from '../context.js';
import { claimHome, findHome } from './network.js';
import { sectorStore } from './sector.js';

type Body = Record<string, unknown>;
/** `org` is the small business's own workspace; without it the caller is a SIXXAB admin working in `home`. */
export interface FlowDeps { store: Store; home: string; label: string; org?: string; live?: boolean; settleMs?: number; runtime: () => Promise<RuntimeDeps> }
/** What the caller may see: SIXXAB the home workspace, a business its own. */
export async function seenFlow({ store, home, org, live = false }: Omit<FlowDeps, 'runtime' | 'label'>) {
  if (!org) return viewFlow(store, home, await loadLocal(store, home));
  return viewFlow(store, org, NO_JOBS, new Date(), { on: await pilotOn(store, org), live, code: memberCode(org) });
}
/** Long enough for claims sent in the same moment to reach the database. */
const SETTLE_MS = 500;
const NO_JOBS = computeLocal([]);

/** Every invoice of a business, for its accountant's file. The screen holds only the newest and the unpaid. */
export async function allBills({ store, org }: Pick<FlowDeps, 'store' | 'org'>) {
  if (!org) throw new HttpError(409, 'Invoices are for a small business in its own workspace');
  const { invoices, advances } = await loadBills(store, org);
  return { ok: true, invoices, advances };
}
/** Everything a POST does, apart from finding out who is asking. Tests run this with a store and a model in memory. */
export async function postFlow(deps: FlowDeps, b: Body) {
  const { store, label, runtime, org, live = false } = deps, home = org ?? deps.home; // from here on, `home` is the workspace being changed
  try {
    const who: FlowWho = { label, ...(org ? { business: { on: await pilotOn(store, org), live } } : {}) }, local = org ? NO_JOBS : await loadLocal(store, home);
    if (org) await dayLimit(store, org);
    if (b.action === 'join') { if (!org) throw new FlowError('This is the SIXXAB workspace'); await joinPilot(store, deps.home, org, who, b); }
    else if (b.action === 'start') await startCase(store, home, who, b, local);
    else if (b.action === 'prepare') {
      await prepareStep(store, home, who, b, deps.settleMs ?? 0, async (agentId, started, c, p) => {
        const task = await createTask(store, home, agentId, stepGoal(p, c.step, c, c.back.map((r) => REASONS[r])));
        await started(task.id);
        const stopWhen = async () => { const s = await loadFlow(store, home); return packBlocked({ ...s, cases: [] }, p, await packSpend(store, home, s)); };
        const { task: done } = await runTask({ ...(await runtime()), stopWhen }, task.id);
        if (done.status !== 'done') throw new Error(done.output ?? 'The task did not finish');
        return { taskId: task.id, text: done.output ?? '' };
      });
    } else if (BILL_ACTIONS.includes(String(b.action))) {
      if (!who.business?.on) throw new FlowError(org ? 'Your workspace is not switched on yet' : 'Invoices are for a small business in its own workspace', 409);
      const s = await loadFlow(store, home); await actBills(store, home, label, b, s.cases, s.items);
    } else if (STAFF_ACTIONS.includes(String(b.action))) {
      if (!who.business?.on) throw new FlowError(org ? 'Your workspace is not switched on yet' : 'Staff is for a small business in its own workspace', 409);
      await actStaff(store, home, label, b, (await loadFlow(store, home)).cases.filter((c) => c.step !== 'closed' && c.step !== 'stopped').map((c) => c.id));
    } else await actFlow(store, home, who, b, local);
  } catch (e) { if (e instanceof FlowError || e instanceof BillError || e instanceof StaffError || e instanceof LocalError) throw new HttpError(e.status, e.message); throw e; }
  return { ok: true, state: await seenFlow(deps) };
}

async function caller(request: Request): Promise<Omit<FlowDeps, 'runtime'> & { runtime: () => Promise<RuntimeDeps> }> {
  const { store, orgId, label } = await requireUser(request);
  if (isAdmin(label, process.env.ADMIN_EMAILS)) { const home = await claimHome(store, orgId, label); return { store, home, label, runtime: () => depsFor(store, home, label) }; }
  const home = await findHome(store); if (!home || home === orgId) throw new HttpError(503, 'Homsaya opens soon');
  const live = (await sectorStore().regions('local').catch(() => [])).some((r) => r.open);
  return { store, home, label, org: orgId, live, runtime: () => depsFor(store, orgId, label) };
}
export const GET = handle(async (request) => { const who = await caller(request); return json(new URL(request.url).searchParams.get('bills') === 'all' ? await allBills(who) : await seenFlow(who)); });
export const POST = handle(async (request) => {
  const b = await readJson<Body>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  return json(await postFlow({ ...(await caller(request)), settleMs: SETTLE_MS }, b));
});
