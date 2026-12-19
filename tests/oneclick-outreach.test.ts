import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUSINESS_LINES } from '../core/business-line.js';
import { cleanSteps } from '../core/leadgen-state.js';
import { firstName, inboundLine, inboundSequence, outboundSequence, OUTREACH_PRESETS, painClause, pickInbound, pickOutbound, sampleLead, waitingEnquiries } from '../core/oneclick-outreach.js';
import { runOutreach } from '../core/oneclick-outreach-run.js';
import { MemoryStore } from '../core/store.js';
import { loadCrm, saveContact } from '../core/crm.js';

test('every business line has outreach words', () => {
  assert.deepEqual(OUTREACH_PRESETS.map((p) => p.line).sort(), [...BUSINESS_LINES].sort());
});

test('every sample sequence passes the sequence rules, with no dashes or exclamation marks in the emails', () => {
  for (const p of OUTREACH_PRESETS) {
    const lead = sampleLead(p.line);
    for (const steps of [outboundSequence(p.line, lead), inboundSequence(p.line, lead), outboundSequence(p.line, { ...lead, email: '' }), inboundSequence(p.line, { ...lead, email: '' })]) {
      const clean = cleanSteps(steps);
      assert.ok(clean.length >= 2, p.line);
      for (const s of clean.filter((x) => x.channel === 'email')) {
        assert.ok(!/[—–!]/.test(s.text), `${p.line}: ${s.text}`);
        assert.ok(s.subject, p.line);
      }
    }
    const first = outboundSequence(p.line, lead)[0];
    assert.match(first.text, /^Hi Priya,/);
    assert.match(first.text, /reply "no"/);
    assert.match(first.text, /utm_source=outreach/);
  }
});

test('first names only for people, and the pain point comes from the research', () => {
  assert.equal(firstName({ name: 'kara Sherritt', company: 'Creative Energy Candles' }), 'Kara');
  assert.equal(firstName({ name: 'Creative Energy Candles', company: 'Creative Energy Candles' }), 'there');
  assert.equal(firstName({ name: 'Owner or founder (name not on site)', company: 'X' }), 'there');
  assert.equal(firstName({ name: 'Smile Dental Clinic', company: '' }), 'there');
  assert.equal(painClause({ painPoints: 'Emergency calls go to voicemail; slow follow-up' }, 'x'), 'emergency calls go to voicemail');
  assert.equal(painClause({ painPoints: '' }, 'fallback'), 'fallback');
});

const lead = (over: Record<string, unknown>) => ({ ...sampleLead('SIXXAB Money'), ...over }) as ReturnType<typeof sampleLead>;

test('outbound picks new list leads in the line, best rank first, and skips enquiries, drafts and touched leads', () => {
  const cards = [
    lead({ id: 'a', rank: 5, niche: 'SIXXAB Money: firm' }),
    lead({ id: 'b', rank: 1, niche: 'SIXXAB Money: firm' }),
    lead({ id: 'c', rank: 2, niche: 'SIXXAB School: tutoring' }),
    lead({ id: 'd', rank: 3, niche: 'SIXXAB Money: firm', source: 'website' }),
    lead({ id: 'e', rank: 4, niche: 'SIXXAB Money: firm', lastTouch: '2026-12-02T00:00:00Z' }),
    lead({ id: 'f', rank: 6, niche: 'SIXXAB Money: firm', email: '', phone: '' }),
    lead({ id: 'g', rank: 7, niche: 'SIXXAB Money: firm', stage: 'contacted' }),
    lead({ id: 'h', rank: 8, niche: 'SIXXAB Money: firm' }),
  ];
  assert.deepEqual(pickOutbound(cards, 'SIXXAB Money', 10).map((c) => c.id), ['b', 'a', 'h']);
  assert.deepEqual(pickOutbound(cards, 'SIXXAB Money', 1).map((c) => c.id), ['b']);
  assert.deepEqual(pickOutbound(cards, 'SIXXAB Money', 10, new Set(['b'])).map((c) => c.id), ['a', 'h']);
});

test('inbound picks waiting enquiries, oldest first, and an enquiry with no line gets SIXXAB AI words', () => {
  const cards = [
    lead({ id: 'x', source: 'website', niche: '', createdAt: '2026-12-03T00:00:00Z' }),
    lead({ id: 'y', source: 'phone', niche: 'SIXXAB Library: reader', createdAt: '2026-12-01T00:00:00Z' }),
    lead({ id: 'z', source: 'apollo', createdAt: '2026-11-01T00:00:00Z' }),
  ];
  assert.deepEqual(waitingEnquiries(cards).map((c) => c.id), ['y', 'x']);
  assert.deepEqual(pickInbound(cards, 1).map((c) => c.id), ['y']);
  assert.equal(inboundLine(cards[0]), 'SIXXAB AI');
  assert.equal(inboundLine(cards[1]), 'SIXXAB Library');
});

test('one press saves drafts on the leads and sends nothing', async () => {
  const s = new MemoryStore();
  const org = 'org-1';
  for (let i = 0; i < 4; i++) await saveContact(s, org, { name: `Owner ${i}`, company: `Firm ${i}`, email: `o${i}@example.com`, niche: 'SIXXAB Money: Wealth firm', source: 'apollo' } as never, 'test');
  await saveContact(s, org, { name: 'Asha Rao', email: 'asha@example.com', source: 'website' } as never, 'test');
  const out = await runOutreach(s, org, 'outbound', 'SIXXAB Money', 2, 'admin');
  assert.equal(out.drafted, 2);
  const again = await runOutreach(s, org, 'outbound', 'SIXXAB Money', 10, 'admin');
  assert.equal(again.drafted, 2, 'the second press takes the next leads only');
  const inbound = await runOutreach(s, org, 'inbound', null, 10, 'admin');
  assert.equal(inbound.drafted, 1);
  const crm = await loadCrm(s, org);
  assert.equal(crm.contacts.filter((c) => c.sequence).length, 5);
  assert.ok(crm.contacts.every((c) => c.sequence?.steps.every((st) => st.sentAt === null)), 'nothing is marked sent');
  assert.ok(crm.contacts.every((c) => c.stage === 'lead'), 'no stage moves');
  await assert.rejects(() => runOutreach(s, org, 'outbound', 'Nope', 10, 'admin'), /business line/);
});
