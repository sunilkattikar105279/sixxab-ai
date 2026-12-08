// SIXXAB Brands: the 18 brand agents are real, runnable and safe. Contact goes through approval;
// nothing spends, orders, refunds, files or publishes on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { DEFAULT_TASK_TYPES } from '../core/policy.js';
import { createTask, runTask } from '../core/runtime.js';
import { AGENTS, BRAND_AGENTS, getAgent } from '../core/agents.js';
import type { ContentBlock, ModelClient, ModelRequest, ModelResponse } from '../core/types.js';

const ORG = 'org-1';
const BRAND_IDS = ['brand-cofounder', 'category-economist', 'supplier-scout', 'sample-qc', 'compliance-navigator', 'packaging-label', 'store-builder', 'catalog-listing', 'influencer-ugc', 'logistics-export', 'retention-loyalty', 'inventory-planner', 'fulfilment-returns', 'retail-location-scout', 'store-launch-ops', 'shelf-ready', 'quick-commerce', 'supply-network'];

test('all 18 brand agents exist, run on the model and have a safe first task', () => {
  assert.deepEqual(BRAND_AGENTS.map((a) => a.id).sort(), [...BRAND_IDS].sort());
  assert.equal(new Set(AGENTS.map((a) => a.id)).size, AGENTS.length, 'ids stay unique');
  for (const id of BRAND_IDS) {
    const a = getAgent(id)!;
    assert.ok(a.usesModel, id);
    assert.ok(a.starter && /Save it as a note titled/.test(a.starter), `${id} starter saves a note`);
    if (a.reportsTo) assert.ok(getAgent(a.reportsTo), `${id} reports to ${a.reportsTo}`);
  }
});

test('brand agents never spend, and only the three outreach agents can message anyone', () => {
  const MAY_SEND = new Set(['supplier-scout', 'influencer-ugc', 'retention-loyalty']);
  for (const a of BRAND_AGENTS) {
    assert.ok(!a.tools.includes('spend_money'), `${a.id} must not spend`);
    for (const t of ['publish_post', 'reply_comment', 'send_email_campaign']) assert.ok(!a.tools.includes(t), `${a.id} must not use ${t}`);
    assert.equal(a.tools.includes('send_message'), MAY_SEND.has(a.id), `${a.id} send_message`);
    if (MAY_SEND.has(a.id)) assert.match(a.instructions, /founder approves every one/);
  }
  for (const id of ['inventory-planner', 'fulfilment-returns']) assert.match(getAgent(id)!.instructions, /you never (order|refund)/);
  assert.match(getAgent('compliance-navigator')!.instructions, /You advise only/);
  assert.match(getAgent('shelf-ready')!.instructions, /You prepare only/);
  assert.match(getAgent('supply-network')!.instructions, /you never contact, agree prices, place orders or pay/);
  assert.match(getAgent('quick-commerce')!.instructions, /are the founder's decisions/);
  assert.match(getAgent('supplier-scout')!.instructions, /never guess an email or phone number/);
  assert.match(getAgent('influencer-ugc')!.instructions, /never guess contact details/);
  for (const id of ['brand-cofounder', 'category-economist', 'supplier-scout', 'compliance-navigator', 'catalog-listing', 'logistics-export', 'retail-location-scout']) {
    assert.ok(getAgent(id)!.tools.includes('web_search'), `${id} researches the web`);
  }
});

class Model implements ModelClient {
  constructor(private readonly replies: { content: ContentBlock[]; stopReason: string }[]) {}
  async complete(_req: ModelRequest): Promise<ModelResponse> {
    return { ...(this.replies.shift() ?? { content: [{ type: 'text', text: 'Done.' }], stopReason: 'end_turn' }), model: 'claude-sonnet-5-5' };
  }
}

test('a supplier request for quote waits for the founder before it goes out', async () => {
  const store = new MemoryStore({ orgId: ORG, taskTypes: DEFAULT_TASK_TYPES });
  const sent: string[] = [];
  const model = new Model([
    { content: [{ type: 'tool_use', id: 't1', name: 'send_message', input: { channel: 'email', to: 'sales@maker.example', text: 'Request for quote: 500 pairs' } }], stopReason: 'tool_use' },
  ]);
  const task = await createTask(store, ORG, 'supplier-scout', 'Ask the shortlisted maker for a quote');
  const res = await runTask({ store, model, integrations: { dispatch: async (tool) => { sent.push(tool); return 'ok'; } } }, task.id);
  assert.equal(res.approvals?.length, 1, 'one request queued');
  assert.equal(res.approvals![0].kind, 'approve', 'queued for the founder to approve');
  assert.deepEqual(sent, [], 'nothing sent before approval');
});
