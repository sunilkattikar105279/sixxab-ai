// Zabby, the first-level support chat on every portal: answers from the portal's facts, hands off to a person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkHandoff, checkHelpChat, handoffTicket, helpAnswer, helpRules, HELP_TURNS, PERSON_TOKEN, portalById, portalFor, PORTALS } from '../core/helpdesk.js';
import type { ModelClient, ModelRequest, ModelResponse } from '../core/types.js';

test('every portal is found from its host or path', () => {
  assert.equal(portalFor('cxo.sixxab.com', '/').id, 'cxo');
  assert.equal(portalFor('sixxab.ai', '/cxo/doors').id, 'cxo');
  assert.equal(portalFor('brands.sixxab.ai', '/brands').id, 'brands');
  assert.equal(portalFor('school.sixxab.com', '/pathways').id, 'school');
  assert.equal(portalFor('sixxab.ai', '/estates/pune.html').id, 'estates');
  assert.equal(portalFor('sixxab.ai', '/relaunch').id, 'relaunch');
  assert.equal(portalFor('sixxab.ai', '/modernize').id, 'modernize');
  assert.equal(portalFor('sixxab.ai', '/workforce/check').id, 'workforce');
  assert.equal(portalFor('sixxab.ai', '/local/hi').id, 'local');
  assert.equal(portalFor('algo.sixxab.com', '/').id, 'algo');
  assert.equal(portalFor('sixxab.ai', '/algo').id, 'algo');
  assert.equal(portalFor('sixxab.ai', '/login').id, 'app');
  assert.equal(portalFor('www.sixxab.ai', '/').id, 'home');
  assert.equal(portalById('nope').id, 'home', 'an unknown id falls back to the home portal');
  assert.equal(new Set(PORTALS.map((p) => p.id)).size, PORTALS.length);
});

test('the rules keep it to the facts, never ask for secrets, and mark young-learner and health pages', () => {
  const home = helpRules(portalById('home'));
  assert.match(home, /never claim to be a person/);
  assert.match(home, /Never invent prices/);
  assert.match(home, /Never ask for or repeat passwords, one-time codes, card or bank numbers/);
  assert.ok(home.includes(PERSON_TOKEN));
  assert.doesNotMatch(home, /young learner/);
  assert.match(helpRules(portalById('school')), /young learner may be reading[\s\S]*Never ask for a name, age, school/);
  assert.match(helpRules(portalById('health')), /Never ask about or discuss symptoms/);
});

test('the conversation is checked and capped', () => {
  const ok = checkHelpChat({ portal: 'brands', messages: [{ role: 'user', text: '  What do plans cost? ' }] });
  assert.ok(ok.ok && ok.portal.id === 'brands' && ok.messages[0].content === 'What do plans cost?');
  assert.equal(checkHelpChat({ messages: [] }).ok, false);
  assert.equal(checkHelpChat({ messages: [{ role: 'assistant', text: 'hi' }] }).ok, false);
  const many = Array.from({ length: HELP_TURNS * 2 + 1 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'q' }));
  const full = checkHelpChat({ messages: many });
  assert.ok(!full.ok && full.status === 402);
});

test('answers come from the small model with no tools; the person token becomes a hand-off flag', async () => {
  let seen: ModelRequest | undefined;
  const model = (text: string): ModelClient => ({ async complete(req): Promise<ModelResponse> { seen = req; return { content: [{ type: 'text', text }], stopReason: 'end_turn' }; } });
  const a = await helpAnswer(model('**Yes!** It is free to join.'), [{ role: 'user', content: 'Free?' }], portalById('cxo'));
  assert.deepEqual(a, { answer: 'Yes! It is free to join.', handoff: false });
  assert.equal(seen!.tier, 'router');
  assert.equal(seen!.tools, undefined);
  const b = await helpAnswer(model(`A person from the team can sort your refund.\n${PERSON_TOKEN}`), [{ role: 'user', content: 'Refund?' }], portalById('brands'));
  assert.deepEqual(b, { answer: 'A person from the team can sort your refund.', handoff: true });
});

test('a hand-off needs a name, a way to reply, a message and consent; school wants a guardian email; health keeps no chat', () => {
  const base = { name: 'Asha', contact: 'asha@example.com', message: 'My payment failed', page: 'sixxab.ai/brands?x=1', transcript: ['Visitor: hi', 'Zabby: hello'], contactOk: true };
  const ok = checkHandoff({ ...base, portal: 'brands' });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.handoff.page, 'sixxab.ai/brands', 'query strings are dropped');
    const t = handoffTicket(ok.handoff);
    assert.equal(t.channel, 'website');
    assert.match(t.subject, /hand-off: SIXXAB Brands/);
    assert.match(t.message, /My payment failed[\s\S]*Visitor: hi/);
  }
  assert.equal(checkHandoff({ ...base, portal: 'brands', contactOk: false }).ok, false);
  assert.equal(checkHandoff({ ...base, portal: 'brands', contact: 'nope' }).ok, false);
  assert.ok(checkHandoff({ ...base, portal: 'home', contact: '+91 98765 43210' }).ok, 'a WhatsApp number works on most portals');
  assert.equal(checkHandoff({ ...base, portal: 'school', contact: '+91 98765 43210' }).ok, false, 'school wants a parent or guardian email');
  const health = checkHandoff({ ...base, portal: 'health' });
  assert.ok(health.ok && health.handoff.transcript.length === 0);
  if (health.ok) assert.match(handoffTicket(health.handoff).message, /no health details are kept/);
});

test('without the model, the answer is the portal\'s own short description and a way to a person', async () => {
  const { fallbackAnswer } = await import('../core/helpdesk.js');
  const f = fallbackAnswer(portalById('cxo'));
  assert.equal(f.handoff, true);
  assert.match(f.answer, /^I can't answer in full just now[\s\S]*CxO Network \(cxo\.sixxab\.com\) is free to join[\s\S]*Talk to a person/);
  assert.doesNotMatch(f.answer, /support@sunilkattikar\.com\. The SIXXAB/);
});

test('the other SIXXAB sites map to their portals, and only SIXXAB origins and team previews may call in', async () => {
  const { helpOriginAllowed } = await import('../core/helpdesk.js');
  assert.equal(portalFor('money.sixxab.com', '/journey').id, 'money');
  assert.equal(portalFor('library.sixxab.com', '/').id, 'library');
  assert.equal(portalFor('sunilkattikar.com', '/publish').id, 'library');
  assert.equal(portalFor('www.sunilkattikar.com', '/makerlab').id, 'school');
  assert.ok(portalById('money').minors, 'SIXXAB Money starts from age 11');
  assert.match(helpRules(portalById('money')), /Never recommend a stock/);
  assert.ok(helpOriginAllowed('https://school.sixxab.com'));
  assert.ok(helpOriginAllowed('https://algo.sixxab.com'));
  assert.ok(helpOriginAllowed('https://sixxab-money-abc123-sunil-kattikar-s-projects.vercel.app'));
  assert.equal(helpOriginAllowed('https://evil.example.com'), false);
  assert.equal(helpOriginAllowed('https://x-sunil-kattikar-s-projects.vercel.app.evil.com'), false);
});
