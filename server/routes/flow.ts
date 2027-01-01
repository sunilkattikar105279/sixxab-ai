// /api/flow: the owner's workflow board for every business pack (core/workflow.ts holds the rules; docs/workflow.md). SIXXAB admins only.
// GET  → open cases (late ones first), jobs with no case yet, agents' budgets and stop switches.
// POST → { action: 'start', jobId } or { action: 'start', pack, area, lines? } for a practice case; 'prepare' runs the step's agent;
//        'approve' | 'back' | 'stop' move a case; 'switch' | 'budget' control the agents. Nothing here sends, publishes or pays.
import { isAdmin } from '../../core/automation.js';
import { LocalError, loadLocal } from '../../core/local-desk.js';
import { stepGoal } from '../../core/packs.js';
import { createTask, runTask, type RuntimeDeps } from '../../core/runtime.js';
import type { Store } from '../../core/store.js';
import { FlowError, REASONS, actFlow, loadFlow, packBlocked, packSpend, prepareStep, startCase, viewFlow } from '../../core/workflow.js';
import { HttpError, depsFor, handle, json, readJson, requireUser } from '../context.js';
import { claimHome } from './network.js';

type Body = Record<string, unknown>;
export interface FlowDeps { store: Store; home: string; label: string; runtime: () => Promise<RuntimeDeps> }

/** Everything a POST does, apart from finding out who is asking. Tests run this with a store and a model in memory. */
export async function postFlow({ store, home, label, runtime }: FlowDeps, b: Body) {
  const who = { label };
  try {
    const local = await loadLocal(store, home);
    if (b.action === 'start') await startCase(store, home, who, b, local);
    else if (b.action === 'prepare') {
      await prepareStep(store, home, who, b, async (agentId, started, c, p) => {
        const task = await createTask(store, home, agentId, stepGoal(p, c.step, c, c.back.map((r) => REASONS[r])));
        await started(task.id);
        const stopWhen = async () => { const s = await loadFlow(store, home); return packBlocked(s, p, (await packSpend(store, home, s))[p.id] ?? 0); };
        const { task: done } = await runTask({ ...(await runtime()), stopWhen }, task.id);
        if (done.status !== 'done') throw new Error(done.output ?? 'The task did not finish');
        return { taskId: task.id, text: done.output ?? '' };
      });
    } else await actFlow(store, home, who, b, local);
  } catch (e) { if (e instanceof FlowError || e instanceof LocalError) throw new HttpError(e.status, e.message); throw e; }
  return { ok: true, state: await viewFlow(store, home, await loadLocal(store, home)) };
}

async function owner(request: Request) {
  const { store, orgId, label } = await requireUser(request);
  if (!isAdmin(label, process.env.ADMIN_EMAILS)) throw new HttpError(403, 'Only SIXXAB admins can do that');
  return { store, label, home: await claimHome(store, orgId, label) };
}
export const GET = handle(async (request) => { const { store, home } = await owner(request); return json(await viewFlow(store, home, await loadLocal(store, home))); });
export const POST = handle(async (request) => {
  const b = await readJson<Body>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  const { store, home, label } = await owner(request);
  return json(await postFlow({ store, home, label, runtime: () => depsFor(store, home, label) }, b));
});
