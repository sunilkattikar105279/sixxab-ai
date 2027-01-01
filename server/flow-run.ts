// Runs a workflow step's agent (core/workflow.ts holds the rules): when a person taps, when the app asks right after an approval, and
// in the morning run. The morning run only drafts. Nothing here sends, publishes, pays or approves.
import { stepGoal } from '../core/packs.js';
import { createTask, runTask, type RuntimeDeps } from '../core/runtime.js';
import type { Store } from '../core/store.js';
import { REASONS, loadFlow, morningQueue, packBlocked, packSpend, pilotOn, prepareStep, type FlowCase, type FlowWho } from '../core/workflow.js';

type Body = Record<string, unknown>;
export async function draftStep(store: Store, home: string, who: FlowWho, b: Body, runtime: () => Promise<RuntimeDeps>, settleMs = 0): Promise<void> {
  await prepareStep(store, home, who, b, settleMs, async (agentId, started, c, p, lang) => {
    const task = await createTask(store, home, agentId, stepGoal(p, c.step, c, c.back.map((r) => REASONS[r]), lang));
    await started(task.id);
    const stopWhen = async () => { const s = await loadFlow(store, home); return packBlocked({ ...s, cases: [] }, p, await packSpend(store, home, s)); };
    const { task: done } = await runTask({ ...(await runtime()), stopWhen }, task.id);
    if (done.status !== 'done') throw new Error(done.output ?? 'The task did not finish');
    return { taskId: task.id, text: done.output ?? '' };
  });
}

export interface MorningOpts { store: Store; home: string; runtimeFor: (org: string) => Promise<RuntimeDeps>; budgetMs: number; now?: () => number; settleMs?: number }
/**
 * Drafts what is due today, in Homsaya's own workspace and in every business SIXXAB has let in. Workspaces take turns, one case
 * each, so a busy one never uses up the time of the rest. A case that cannot be drafted, or a workspace in trouble, is passed over.
 */
export async function runMorning({ store, home, runtimeFor, budgetMs, now = Date.now, settleMs = 0 }: MorningOpts): Promise<{ workspaces: number; drafted: number; failed: number; outOfTime: boolean }> {
  const until = now() + budgetMs, label = 'Morning run', out = { workspaces: 0, drafted: 0, failed: 0, outOfTime: false };
  const queues: { org: string; who: FlowWho; cases: FlowCase[] }[] = [];
  for (const org of [home, ...(await loadFlow(store, home)).members.filter((m) => m.on).map((m) => m.orgId)]) {
    try {
      const who: FlowWho = org === home ? { label } : { label, business: { on: await pilotOn(store, org), live: true } }; if (who.business && !who.business.on) continue;
      const s = await loadFlow(store, org); out.workspaces += 1; if (!s.stopped.includes('all')) queues.push({ org, who, cases: morningQueue(s, now()) });
    } catch (e) { out.failed += 1; console.error('morning run failed', org, e); }
  }
  for (let turn = 0; queues.some((q) => q.cases.length > turn); turn += 1) {
    for (const { org, who, cases } of queues) {
      const c = cases[turn]; if (!c) continue;
      if (now() >= until) return { ...out, outOfTime: true };
      try { await draftStep(store, org, who, { id: c.id, step: c.step, auto: true }, () => runtimeFor(org), settleMs); out.drafted += 1; }
      catch (e) { out.failed += 1; if ((e as { status?: number }).status !== 409) console.error('morning draft failed', org, c.id, e); }
    }
  }
  return out;
}
