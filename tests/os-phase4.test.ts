// Business OS phase 4 (Scale): Agent Studio job cards run through the one Studio role card, the workflow map, and the
// new industry editions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { AGENTS } from '../core/agents.js';
import { computeAccess, startTrial, loadAccess } from '../core/os-plans.js';
import { cleanCard, draftFromWords, goalFor, loadStudio, saveCard, STUDIO_AGENT_ID, switchCard, workflowMap } from '../core/os-studio.js';
import { applyEdition, EDITIONS } from '../core/os-editions.js';
import { loadFrontDesk, VERTICALS } from '../core/frontdesk.js';
import { osAction, osState } from '../server/routes/os.js';

const ORG = 'aaaaaaaa-0000-4000-8000-000000000001';
const noAdmin = () => { throw new Error('Admins only'); };

test('the Studio role card exists, can only draft messages for approval, and never spends', () => {
  const card = AGENTS.find((a) => a.id === STUDIO_AGENT_ID)!;
  assert.ok(card, 'studio-agent role card');
  assert.deepEqual(card.tools, ['recall', 'remember', 'write_note', 'send_message']);
  assert.ok(!card.tools.some((x) => ['spend_money', 'publish_post', 'send_email_campaign'].includes(x)));
  assert.match(card.instructions, /waits for the owner's approval/);
});

test('plain words become a job card the owner edits; the schedule is read from the words', () => {
  const d = draftFromWords('Every Monday, look at deals with no reply for a week, then draft a friendly follow-up for each.');
  assert.equal(d.trigger, 'weekly'); assert.match(d.name, /^Every Monday/); assert.ok(d.steps.length >= 2);
  assert.equal(draftFromWords('I want an agent that summarises new reviews each morning and suggests replies').trigger, 'daily');
  assert.equal(draftFromWords('Write a short thank-you note for customers who paid an invoice').trigger, 'manual');
  assert.throws(() => draftFromWords('help'), /sentence/);
  assert.throws(() => cleanCard({ name: 'ab', goal: 'x' }), /name/);
  const g = goalFor(cleanCard({ name: 'Follow-ups', goal: 'Draft follow-ups for quiet deals', steps: ['Find quiet deals', 'Draft a note'], trigger: 'weekly' }), 'Only deals over $1,000');
  assert.match(g, /^Job card: Follow-ups/); assert.match(g, /1\. Find quiet deals/); assert.match(g, /Approval rule/); assert.match(g, /This time: Only deals over \$1,000/);
});

test('custom agents are limited by plan, can be paused, and run through the Studio card', async () => {
  const s = new MemoryStore();
  await assert.rejects(osAction(s, ORG, 'me', { action: 'studio.save', card: { name: 'Follow-ups', goal: 'Draft follow-ups for quiet deals' } }, 'https://sixxab.ai', noAdmin), /free 14-day trial/);
  await startTrial(s, ORG, 'employee', 'me');
  const a = await loadAccess(s, ORG);
  for (let i = 0; i < 3; i++) await saveCard(s, ORG, a, { name: `Agent ${i}`, goal: 'Draft follow-ups for quiet deals' }, 'me');
  await assert.rejects(saveCard(s, ORG, a, { name: 'Agent 4', goal: 'Draft follow-ups for quiet deals' }, 'me'), /includes 3 custom agents/);
  const [first] = await loadStudio(s, ORG);
  await saveCard(s, ORG, a, { id: first.id, name: 'Renamed', goal: first.goal }, 'me');
  await switchCard(s, ORG, first.id, false, 'me');
  const st = await osState(s, ORG, 'https://sixxab.ai');
  const renamed = st.studio.find((c) => c.id === first.id)!;
  assert.equal(renamed.name, 'Renamed'); assert.equal(renamed.on, false); assert.match(renamed.task, /^Job card: Renamed/);
  const flow = st.workflows.find((f) => f.id === `studio-${first.id}`)!;
  assert.equal(flow.status, 'setup'); assert.equal(flow.steps[1].agent, STUDIO_AGENT_ID);
  const draft = await osAction(s, ORG, 'me', { action: 'studio.draft', words: 'Every day, list new enquiries that have no reply yet' }, 'https://sixxab.ai', noAdmin) as { card: { trigger: string } };
  assert.equal(draft.card.trigger, 'daily');
  assert.equal((await loadStudio(s, ORG)).length, 3, 'a draft is not saved');
});

test('the workflow map shows each workflow\'s trigger, agents, approval gate and outcome, and what is missing', () => {
  const free = computeAccess([]);
  const team = computeAccess([{ action: 'os.plan', at: '2027-01-01T00:00:00Z', detail: { plan: 'team', on: true } }]);
  const ctx = { phoneReady: false, bookingReady: true, reviewLink: false, pagesLive: 0, payReady: false };
  const f = workflowMap(free, ctx);
  assert.equal(f.find((x) => x.id === 'lead')!.status, 'plan');
  assert.equal(f.find((x) => x.id === 'presence')!.status, 'setup');
  const t = workflowMap(team, { ...ctx, phoneReady: true, reviewLink: true, pagesLive: 1 });
  assert.equal(t.find((x) => x.id === 'lead')!.status, 'on');
  assert.equal(t.find((x) => x.id === 'partner')!.status, 'plan', 'reselling needs the Partner plan');
  for (const w of t) {
    assert.equal(w.steps[0].kind, 'trigger'); assert.equal(w.steps.at(-1)!.kind, 'outcome');
    assert.ok(w.steps.some((x) => x.kind === 'gate'), `${w.id} has an approval gate`);
    for (const st of w.steps.filter((x) => x.agent)) assert.ok(AGENTS.some((a) => a.id === st.agent), `${st.agent} is a real agent`);
  }
});

test('the new editions set up the front desk and a page, and only name agents that exist', async () => {
  for (const e of EDITIONS) {
    assert.ok(VERTICALS[e.vertical], `${e.id} uses a real front desk vertical`);
    for (const a of e.agents) assert.ok(AGENTS.some((x) => x.id === a.id), `${e.id}: ${a.id}`);
    const p = e.page('Acme', 'Dallas');
    assert.ok(p.title.length <= 80 && p.description.length <= 160 && p.sections.length >= 4, e.id);
  }
  const s = new MemoryStore();
  const r = await applyEdition(s, ORG, 'itservices', 'Acme Tech', 'Austin', 'me', 5);
  assert.equal((await loadFrontDesk(s, ORG)).settings.vertical, 'agency');
  assert.match(r.pageDraft.title, /Acme Tech/);
  await assert.rejects(applyEdition(s, ORG, 'nope', 'Acme', '', 'me', 5), /industry edition/);
});

test('Studio agents always ask before any outside action, even after the task type earned autonomy', async () => {
  const { agentGate, DEFAULT_TASK_TYPES: TASK_TYPES } = await import('../core/policy.js');
  const send = { ...TASK_TYPES.find((x) => x.key === 'send_message')!, level: 3 };
  const note = TASK_TYPES.find((x) => x.key === 'internal_note')!;
  assert.equal(agentGate('front-desk', send), 'auto_execute');
  assert.equal(agentGate('studio-agent', send), 'await_approval');
  assert.equal(agentGate('studio-agent', note), 'auto_execute', 'its own notes still save');
});
