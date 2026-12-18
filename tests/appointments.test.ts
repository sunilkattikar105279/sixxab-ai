// Qualified appointments: the funnel's settings and scoring, open times across time zones, the public funnel page (no
// scripts, escaped names, bot traps), qualified prospects booking and filtered ones never booking, manage links that
// confirm, move and cancel, reminders that go only when switched on, the board and the four numbers, and the Meta
// feedback loop sending only qualified conversions (never for healthcare, never without the pixel and token).
// Nothing real is sent: every email and Meta call goes to a fake fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../core/store.js';
import { loadCrm, setDealStage } from '../core/crm.js';
import { loadLeads } from '../core/leads.js';
import { saveBusinessProfile } from '../core/profile.js';
import {
  board, cleanFunnel, computeMetrics, defaultFunnel, dueReminders, ensureFunnel, linkKey, loadAppt, openSlots, parseLocal, saveFunnel,
  saveSpend, scoreAnswers, setHome, setOutcome, thisMonth, videoFor, zonedToUtc, apptActions, type ApptState,
} from '../core/appointments.js';
import { buildEvent, flushSignals, metaBody, metaConfig, pendingSignals } from '../core/meta-capi.js';
import { showFunnel, submitFunnel } from '../server/routes/funnel.js';
import { senderFor } from '../server/appointments-send.js';

const ORG = '3f2a9c1e-7b4d-4e8a-9c0f-1a2b3c4d5e6f';
const SITE = 'https://sixxab.ai';
const SECRET = 'test-link-secret-0123456789';
const ENV = { APPT_LINK_SECRET: SECRET } as Record<string, string | undefined>;

interface Call { url: string; body: Record<string, unknown> }
function fakeFetch(status = 200, reply: unknown = { id: 'm1', events_received: 1 }) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify(reply), { status });
  }) as typeof fetch;
  return { calls, impl };
}

async function setup(industry = 'Marketing agency') {
  const s = new MemoryStore();
  await saveBusinessProfile(s, ORG, { name: 'Acme & <Growth>', industry }, 'owner');
  const funnel = await ensureFunnel(s, ORG, SITE, 'owner@acme.test');
  return { s, funnel };
}

const get = (q: string, headers: Record<string, string> = {}) => new Request(`${SITE}/api/platform?route=funnel&${q}`, { headers });
const post = (funnelId: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request(`${SITE}/api/platform?route=funnel&f=${funnelId}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Mozilla/5.0 test', 'x-forwarded-for': '203.0.113.9, 10.0.0.1', ...headers }, body: new URLSearchParams(fields).toString() });

/** Answers that pass the default questions (owner, $50k-250k, this month, over $5k, watched the video). */
const GOOD = { q1: '0', q2: '2', q3: '0', q4: '2', q5: '0' };
/** Under $10,000 a month rules a prospect out whatever else they say. */
const KNOCKOUT = { ...GOOD, q2: '0' };

async function answer(s: MemoryStore, funnelId: string, answers: Record<string, string>, who = { name: 'Priya Shah', email: 'priya@example.com', phone: '+1 312 555 0100' }, extra: Record<string, string> = {}, d: Parameters<typeof submitFunnel>[2] = {}) {
  const t = Date.now();
  return submitFunnel(post(funnelId, { ...answers, ...who, consent: 'yes', t: String(t - 10_000), ...extra }), s, { env: ENV, now: t, ...d });
}

const field = (html: string, name: string) => new RegExp(`name="${name}" value="([^"]+)"`).exec(html)?.[1] ?? '';

test('funnel settings are checked in plain words and keep what was not sent', async () => {
  const f = defaultFunnel('x'.repeat(32), SITE, '2026-12-01T00:00:00Z');
  assert.equal(f.questions.length, 5);
  assert.equal(f.reminders, false, 'reminders start off');
  assert.throws(() => cleanFunnel({ headline: '' }, f), /headline/);
  assert.throws(() => cleanFunnel({ threshold: 140 }, f), /0 to 100/);
  assert.throws(() => cleanFunnel({ vslUrl: 'http://example.com/v.mp4' }, f), /https/);
  assert.throws(() => cleanFunnel({ booking: { tz: 'Mars/Olympus' } }, f), /time zone/);
  assert.throws(() => cleanFunnel({ booking: { start: '17:00', end: '09:00' } }, f), /start time/);
  assert.throws(() => cleanFunnel({ booking: { mode: 'link' } }, f), /booking page/);
  assert.throws(() => cleanFunnel({ reminders: true }, f), /replies/, 'reminders need a reply-to address');
  assert.throws(() => cleanFunnel({ questions: [{ label: 'Q', options: [{ label: 'a', points: 1, disqualify: true }, { label: 'b', points: 1, disqualify: true }] }] }, f), /at least one answer/);
  const g = cleanFunnel({ headline: 'Book a growth call', replyTo: 'Sales@Acme.test', reminders: true, booking: { tz: 'Asia/Kolkata', days: [1, 3, 9] } }, f);
  assert.equal(g.headline, 'Book a growth call');
  assert.equal(g.replyTo, 'sales@acme.test');
  assert.deepEqual(g.booking.days, [1, 3]);
  assert.equal(g.booking.minutes, 30, 'unsent fields keep their value');
  assert.equal(g.questions.length, 5);

  assert.deepEqual(videoFor('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), { kind: 'youtube', src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0' });
  assert.deepEqual(videoFor('https://youtu.be/dQw4w9WgXcQ'), { kind: 'youtube', src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0' });
  assert.deepEqual(videoFor('https://vimeo.com/123456789'), { kind: 'vimeo', src: 'https://player.vimeo.com/video/123456789' });
  assert.equal(videoFor('https://media.viewmax.io/u/v.mp4')?.kind, 'file');
  assert.equal(videoFor('https://example.com/watch')?.kind, 'link');
  assert.equal(videoFor('javascript:alert(1)'), null);
});

test('answers are scored out of 100; a knock-out answer or a low score filters the prospect out', () => {
  const f = defaultFunnel('x'.repeat(32), SITE, '2026-12-01T00:00:00Z');
  const good = scoreAnswers(f, GOOD);
  assert.ok(good.ok && good.scored.qualified && good.scored.score === 100);
  const out = scoreAnswers(f, KNOCKOUT);
  assert.ok(out.ok && !out.scored.qualified && /revenue/.test(out.scored.knockedOut));
  const low = scoreAnswers(f, { q1: '2', q2: '1', q3: '2', q4: '0', q5: '2' });
  assert.ok(low.ok && !low.scored.qualified && low.scored.score < 60);
  const missing = scoreAnswers(f, { q1: '0' });
  assert.ok(!missing.ok && /Please answer/.test(missing.error));
  assert.ok(!scoreAnswers(f, { ...GOOD, q3: '9' }).ok, 'an answer that is not offered is refused');
});

test('open times follow the business clock, its days and hours, the notice period and existing bookings', () => {
  // 9:00 in Chicago is 15:00 UTC in winter and 14:00 UTC in summer.
  assert.equal(new Date(zonedToUtc(2026, 12, 8, 9, 0, 'America/Chicago')).toISOString(), '2026-12-08T15:00:00.000Z');
  assert.equal(new Date(zonedToUtc(2026, 7, 8, 9, 0, 'America/Chicago')).toISOString(), '2026-07-08T14:00:00.000Z');
  assert.equal(new Date(parseLocal('2026-12-08T10:30', 'Asia/Kolkata')!).toISOString(), '2026-12-08T05:00:00.000Z');
  assert.equal(parseLocal('2026-13-08T10:30', 'Asia/Kolkata'), null);

  const f = defaultFunnel('x'.repeat(32), SITE, '2026-12-01T00:00:00Z');
  const now = new Date('2026-12-04T15:00:00Z'); // Friday 9:00 in Chicago
  const slots = openSlots(f.booking, [], now, 100);
  assert.ok(slots.length > 0);
  assert.ok(slots.every((iso) => Date.parse(iso) >= now.getTime() + 12 * 3_600_000), 'after the 12-hour notice');
  for (const iso of slots) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(iso));
    const day = p.find((x) => x.type === 'weekday')!.value;
    const hour = Number(p.find((x) => x.type === 'hour')!.value);
    assert.ok(!['Sat', 'Sun'].includes(day), `${iso} is on a weekday`);
    assert.ok(hour >= 9 && hour < 17, `${iso} is inside open hours`);
  }
  const taken = { id: 'a1', contactId: 'c1', at: slots[0], minutes: 30, bookedAt: now.toISOString(), via: 'funnel' as const, keyHash: '', status: 'booked' as const, cancelledAt: null, confirmedAt: null, reminders: [], outcome: null, outcomeAt: null };
  assert.ok(!openSlots(f.booking, [taken], now, 100).includes(slots[0]), 'a booked time is not offered again');
  assert.ok(openSlots(f.booking, [taken], now, 100, 'a1').includes(slots[0]), 'unless it is the call being moved');
});

test('the public funnel page has no scripts, escapes names, shows the video and keeps the ad click', async () => {
  const { s, funnel } = await setup();
  await saveFunnel(s, ORG, { vslUrl: 'https://youtu.be/dQw4w9WgXcQ' }, SITE, 'owner');
  const res = await showFunnel(get(`f=${funnel.id}&fbclid=IwAR0abcdefghijkl&utm_campaign=Winter%20push`), s, { env: ENV, now: 1_764_633_600_000 });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(!/<script/i.test(html), 'no scripts');
  assert.ok(html.includes('Acme &amp; &lt;Growth&gt;'), 'the business name is escaped');
  assert.ok(html.includes('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'the VSL is embedded');
  assert.equal(field(html, 'fbc'), 'fb.1.1764633600000.IwAR0abcdefghijkl', 'the ad click id rides along');
  assert.equal(field(html, 'c'), 'Winter push');
  assert.ok(/name="q1" value="0" required/.test(html), 'every question is required');
  assert.ok(!/Meta know/.test(html), 'no Meta line when the loop is off');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');

  assert.equal((await showFunnel(get(`f=${'A'.repeat(32)}`), s, { env: ENV })).status, 404);
  await saveFunnel(s, ORG, { change: 'off' }, SITE, 'owner');
  assert.equal((await showFunnel(get(`f=${funnel.id}`), s, { env: ENV })).status, 404, 'a funnel that is off does not answer');
});

test('bots and quick submissions are turned away; a filtered-out prospect lands in the CRM and never books', async () => {
  const { s, funnel } = await setup();
  const t = Date.now();
  const bot = await submitFunnel(post(funnel.id, { ...GOOD, name: 'Bot', email: 'bot@spam.test', consent: 'yes', website: 'x', t: String(t - 10_000) }), s, { env: ENV, now: t });
  assert.equal(bot.status, 200);
  assert.equal((await loadCrm(s, ORG)).contacts.length, 0, 'the bot is thanked and nothing is kept');
  const quick = await submitFunnel(post(funnel.id, { ...GOOD, name: 'Ann', email: 'ann@example.com', consent: 'yes', t: String(t - 500) }), s, { env: ENV, now: t });
  assert.equal(quick.status, 400);
  const noConsent = await submitFunnel(post(funnel.id, { ...GOOD, name: 'Ann', email: 'ann@example.com', t: String(t - 10_000) }), s, { env: ENV, now: t });
  assert.equal(noConsent.status, 400);

  const res = await answer(s, funnel.id, KNOCKOUT, { name: 'Sam Lee', email: 'sam@example.com', phone: '' });
  const html = await res.text();
  assert.match(html, /Thank you, Sam/);
  assert.ok(!/name="slot"/.test(html), 'no times offered');
  const crm = await loadCrm(s, ORG);
  assert.equal(crm.contacts.length, 1);
  assert.equal(crm.contacts[0].stage, 'lead', 'stays a lead');
  const state = await loadAppt(s, ORG);
  assert.equal(state.quals.length, 1);
  assert.equal(state.quals[0].qualified, false);
  assert.equal(board(state, crm)[0].stage, 'filtered');
  const leads = await loadLeads(s, ORG);
  assert.equal(leads.leads[0].channel, 'funnel', 'counted with the business\'s other leads');
});

test('a qualified prospect from a Meta ad picks a time; the manage link confirms, moves and cancels', async () => {
  const { s, funnel } = await setup();
  const res = await answer(s, funnel.id, GOOD, undefined, { fbc: 'fb.1.1764633600000.IwAR0abcdefghijkl', s: 'facebook' });
  const html = await res.text();
  assert.match(html, /you qualify/);
  const slot = /name="slot" value="([^"]+)"/.exec(html)?.[1] ?? '';
  assert.ok(slot, 'times are offered');
  const qid = field(html, 'qid'), k = field(html, 'k');
  let crm = await loadCrm(s, ORG);
  assert.equal(crm.contacts[0].stage, 'qualified');
  assert.equal(crm.contacts[0].source, 'ads');
  let state = await loadAppt(s, ORG);
  assert.equal(state.quals[0].ip, '203.0.113.9');
  assert.equal(state.quals[0].ua, 'Mozilla/5.0 test');
  assert.equal(state.quals[0].fbc, 'fb.1.1764633600000.IwAR0abcdefghijkl');

  // A made-up key books nothing.
  const forged = await submitFunnel(post(funnel.id, { step: 'book', qid, k: 'f'.repeat(36), slot }), s, { env: ENV });
  assert.equal(forged.status, 404);
  const booked = await submitFunnel(post(funnel.id, { step: 'book', qid, k, slot }), s, { env: ENV });
  const bhtml = await booked.text();
  assert.match(bhtml, /You're booked/);
  assert.ok(!/emailed you/.test(bhtml), 'no email while reminders are off');
  state = await loadAppt(s, ORG);
  assert.equal(state.appts.length, 1);
  const a = state.appts[0];
  assert.equal(a.at, slot);
  assert.equal(board(state, await loadCrm(s, ORG))[0].stage, 'booked');

  // Booking twice is refused with the existing time.
  const again = await submitFunnel(post(funnel.id, { step: 'book', qid, k, slot: /name="slot" value="([^"]+)"/g.exec(html.slice(html.indexOf(slot) + 30))?.[1] ?? slot }), s, { env: ENV });
  assert.match(await again.text(), /already have a call booked/);

  const key = await linkKey(SECRET, a.id);
  assert.equal((await showFunnel(get(`f=${funnel.id}&a=${a.id}&k=${'0'.repeat(36)}`), s, { env: ENV })).status, 404, 'a wrong key opens nothing');
  const manage = await (await showFunnel(get(`f=${funnel.id}&a=${a.id}&k=${key}`), s, { env: ENV })).text();
  assert.match(manage, /I'll be there/);
  await submitFunnel(post(funnel.id, { step: 'confirm', a: a.id, k: key }), s, { env: ENV });
  state = await loadAppt(s, ORG);
  assert.ok(state.appts[0].confirmedAt, 'confirmed');

  const other = /name="slot" value="([^"]+)"/.exec(manage)?.[1] ?? '';
  assert.ok(other && other !== a.at);
  const moved = await submitFunnel(post(funnel.id, { step: 'move', a: a.id, k: key, slot: other }), s, { env: ENV });
  assert.match(await moved.text(), /You're booked/);
  state = await loadAppt(s, ORG);
  assert.equal(state.appts.filter((x) => x.status === 'booked').length, 1);
  assert.equal(state.appts.find((x) => x.status === 'booked')!.at, other);
  const oldLink = await (await showFunnel(get(`f=${funnel.id}&a=${a.id}&k=${key}`), s, { env: ENV })).text();
  assert.match(oldLink, /moved to this time/, 'the old link leads to the new time');

  const now = state.appts.find((x) => x.status === 'booked')!;
  await submitFunnel(post(funnel.id, { step: 'cancel', a: now.id, k: await linkKey(SECRET, now.id) }), s, { env: ENV });
  state = await loadAppt(s, ORG);
  assert.equal(state.appts.filter((x) => x.status === 'booked').length, 0);
});

test('with reminders on, booking sends a confirmation with a calendar file in the business\'s name, replies to the owner', async () => {
  const { s, funnel } = await setup();
  await saveFunnel(s, ORG, { reminders: true, replyTo: 'owner@acme.test' }, SITE, 'owner');
  const mail = fakeFetch();
  const env = { ...ENV, RESEND_API_KEY: 're_test', MAIL_FROM: 'SIXXAB AI <hello@sixxab.ai>' };
  const html = await (await answer(s, funnel.id, GOOD, undefined, {}, { env, fetchImpl: mail.impl })).text();
  const booked = await submitFunnel(post(funnel.id, { step: 'book', qid: field(html, 'qid'), k: field(html, 'k'), slot: /name="slot" value="([^"]+)"/.exec(html)![1] }), s, { env, fetchImpl: mail.impl });
  assert.match(await booked.text(), /emailed you the details/);
  assert.equal(mail.calls.length, 1);
  const m = mail.calls[0].body as { to: string[]; from: string; reply_to: string; subject: string; text: string; attachments: { filename: string; content: string }[] };
  assert.deepEqual(m.to, ['priya@example.com'], 'only the prospect who booked');
  assert.equal(m.from, 'Acme & Growth <hello@sixxab.ai>');
  assert.equal(m.reply_to, 'owner@acme.test');
  assert.match(m.subject, /You're booked/);
  assert.match(m.text, /\/q\/[A-Za-z0-9_-]{32}\?a=[\w-]+&k=[0-9a-f]{36}/, 'with the manage link');
  assert.equal(m.attachments[0].filename, 'call.ics');
  assert.match(Buffer.from(m.attachments[0].content, 'base64').toString(), /BEGIN:VEVENT/);
  const state = await loadAppt(s, ORG);
  assert.equal(state.appts[0].reminders[0].kind, 'confirm');
  assert.equal(state.appts[0].reminders[0].sent, true);
  assert.equal(senderFor('Acme', {}), undefined, 'no MAIL_FROM: the default sender');
});

test('the confirmation, day-before and final reminders each fall due once, only when reminders are on', () => {
  const at = (h: number) => new Date(Date.parse('2026-12-10T15:00:00Z') + h * 3_600_000).toISOString();
  const f = { ...defaultFunnel('x'.repeat(32), SITE, '2026-12-01T00:00:00Z'), reminders: true, replyTo: 'o@a.test' };
  const appt = { id: 'a1', contactId: 'c1', at: '2026-12-10T15:00:00Z', minutes: 30, bookedAt: at(-72), via: 'funnel' as const, keyHash: '', status: 'booked' as const, cancelledAt: null, confirmedAt: null, reminders: [] as { kind: 'confirm' | 'day-before' | 'final' | 'rebook'; at: string; sent: boolean; detail: string }[], outcome: null, outcomeAt: null };
  const st = (over: Partial<typeof appt> = {}, fn = f): ApptState => ({ funnel: fn, home: false, spend: {}, quals: [], appts: [{ ...appt, ...over }], signals: [] });
  assert.deepEqual(dueReminders(st({ bookedAt: at(-1) }), new Date(at(-0.9))).map((d) => d.kind), ['confirm'], 'right after booking');
  const confirmed = { kind: 'confirm' as const, at: at(-72), sent: true, detail: '' };
  assert.deepEqual(dueReminders(st(), new Date(at(-30))).map((d) => d.kind), ['confirm'], 'switched on after booking: the confirmation first, one email per run');
  assert.deepEqual(dueReminders(st({ reminders: [confirmed] }), new Date(at(-30))).map((d) => d.kind), ['day-before']);
  assert.deepEqual(dueReminders(st({ reminders: [confirmed, { kind: 'day-before', at: at(-30), sent: true, detail: '' }] }), new Date(at(-10))).map((d) => d.kind), ['final']);
  assert.deepEqual(dueReminders(st({ reminders: [confirmed, { kind: 'final', at: at(-10), sent: true, detail: '' }] }), new Date(at(-5))), [], 'each kind once');
  assert.deepEqual(dueReminders(st({ reminders: [confirmed] }, { ...f, reminders: false }), new Date(at(-30))), [], 'nothing while switched off');
  assert.deepEqual(dueReminders(st({ reminders: [confirmed], status: 'cancelled' }), new Date(at(-30))), [], 'nothing for a cancelled call');
});

test('the board and the four numbers come from the CRM: cost per qualified appointment, show-up rate, pipeline, ROI', async () => {
  const { s, funnel } = await setup();
  await saveFunnel(s, ORG, { dealValue: 5000 }, SITE, 'owner');
  const people = [['Ann Ames', 'ann@example.com'], ['Ben Brown', 'ben@example.com'], ['Cat Chen', 'cat@example.com']];
  for (const [name, email] of people) {
    const html = await (await answer(s, funnel.id, GOOD, { name, email, phone: '' })).text();
    await submitFunnel(post(funnel.id, { step: 'book', qid: field(html, 'qid'), k: field(html, 'k'), slot: /name="slot" value="([^"]+)"/.exec(html)![1] }), s, { env: ENV });
  }
  await answer(s, funnel.id, KNOCKOUT, { name: 'Dan Dee', email: 'dan@example.com', phone: '' });
  await saveSpend(s, ORG, thisMonth(new Date()), '1,500', 'owner');
  let state = await loadAppt(s, ORG);
  // The calls are in the future; mark two of them as held by checking "now" after they happened.
  const later = Math.max(...state.appts.map((a) => Date.parse(a.at))) + 3_600_000;
  const [a1, a2] = state.appts;
  await setOutcome(s, ORG, a1, true, 'owner', later);
  await setOutcome(s, ORG, a2, false, 'owner', later);
  await setDealStage(s, ORG, a1.contactId, 'won', 'owner');
  state = await loadAppt(s, ORG);
  const crm = await loadCrm(s, ORG);
  const m = computeMetrics(state, crm, 'all', new Date(later));
  assert.equal(m.funnelLeads, 4);
  assert.equal(m.qualified, 3);
  assert.equal(m.filterRate, 25);
  assert.equal(m.booked, 3);
  assert.equal(m.costPerQualifiedAppt, 500, '1,500 spend over 3 qualified bookings');
  assert.equal(m.showRate, 50, 'one showed, one no-show; the third is not marked yet');
  assert.equal(m.awaitingOutcome, 1);
  assert.equal(m.pipelineValue, 15000, 'typical deal value for deals with none');
  assert.equal(m.won, 1);
  assert.equal(m.closedRevenue, 0, 'the won deal has no value of its own yet');
  assert.equal(m.roi, 0);
  const stages = board(state, crm).map((c) => c.stage).sort();
  assert.deepEqual(stages, ['booked', 'filtered', 'no-show', 'won']);
  const acts = apptActions(state, board(state, crm), new Date(later));
  assert.ok(acts.some((x) => x.kind === 'outcome'), 'asks whether the third prospect showed up');
  assert.ok(acts.some((x) => x.kind === 'rebook'), 'offers to win back the no-show');
});

test('the Meta feedback loop sends only qualified conversions, hashed, once, and only when set up for SIXXAB\'s own workspace', async () => {
  assert.equal(metaConfig({}), null);
  assert.equal(metaConfig({ META_PIXEL_ID: '123', META_CAPI_TOKEN: 'x'.repeat(30) }), null, 'a pixel id is longer');
  const cfg = metaConfig({ META_PIXEL_ID: '1234567890', META_CAPI_TOKEN: 'EAAB' + 'x'.repeat(40), META_TEST_EVENT_CODE: 'TEST123' })!;
  assert.equal(cfg.version, 'v25.0');
  assert.equal(cfg.testCode, 'TEST123');

  const { s, funnel } = await setup();
  const ok = await (await answer(s, funnel.id, GOOD, undefined, { fbc: 'fb.1.1764633600000.IwAR0abcdefghijkl', s: 'facebook' })).text();
  await submitFunnel(post(funnel.id, { step: 'book', qid: field(ok, 'qid'), k: field(ok, 'k'), slot: /name="slot" value="([^"]+)"/.exec(ok)![1] }), s, { env: ENV });
  await answer(s, funnel.id, KNOCKOUT, { name: 'Filtered Fred', email: 'fred@example.com', phone: '' }, { fbc: 'fb.1.1764633600000.IwAR0zzzzzzzzzzzz' });
  let state = await loadAppt(s, ORG);
  let crm = await loadCrm(s, ORG);
  const pending = pendingSignals(state, crm);
  assert.deepEqual(pending.map((p) => p.event), ['Lead', 'Schedule']);
  const fred = crm.contacts.find((c) => c.name === 'Filtered Fred')!;
  assert.ok(pending.every((p) => p.contactId !== fred.id), 'the filtered-out lead is never sent');

  const ev = (await buildEvent(pending[0], crm.contacts.find((c) => c.id === pending[0].contactId)!))!;
  const user = ev.user_data as Record<string, unknown>;
  assert.equal(ev.action_source, 'website');
  assert.equal(ev.event_id, `${pending[0].contactId}:Lead`, 'a stable id lets Meta drop repeats');
  assert.match(String((user.em as string[])[0]), /^[0-9a-f]{64}$/, 'email hashed');
  assert.ok(!JSON.stringify(ev).includes('priya@example.com'), 'no plain email');
  // Look for the number itself: hashes, ids and timestamps can contain "555" by chance.
  assert.ok(!/3125550100|312 555 0100|555 0100/.test(JSON.stringify(ev)), 'no plain phone');
  assert.equal(user.fbc, 'fb.1.1764633600000.IwAR0abcdefghijkl');
  assert.equal(user.client_ip_address, '203.0.113.9');

  const meta = fakeFetch();
  assert.equal((await flushSignals(s, ORG, state, crm, null, { healthcare: false, fetchImpl: meta.impl })).sent, 0, 'not set up: nothing sent');
  assert.equal((await flushSignals(s, ORG, state, crm, cfg, { healthcare: false, fetchImpl: meta.impl })).sent, 0, 'not SIXXAB\'s own workspace: nothing sent');
  await setHome(s, ORG, true, 'admin');
  state = await loadAppt(s, ORG);
  assert.equal((await flushSignals(s, ORG, state, crm, cfg, { healthcare: true, fetchImpl: meta.impl })).sent, 0, 'healthcare: never');
  assert.equal(meta.calls.length, 0);

  const r = await flushSignals(s, ORG, state, crm, cfg, { healthcare: false, fetchImpl: meta.impl });
  assert.equal(r.sent, 2);
  assert.equal(meta.calls.length, 1);
  assert.equal(meta.calls[0].url, 'https://graph.facebook.com/v25.0/1234567890/events');
  assert.equal(meta.calls[0].body.test_event_code, 'TEST123');
  assert.deepEqual((meta.calls[0].body.data as { event_name: string }[]).map((e) => e.event_name), ['Lead', 'Schedule']);
  state = await loadAppt(s, ORG);
  assert.equal(state.signals.filter((x) => x.status === 'sent').length, 2);
  assert.ok(!JSON.stringify(state.signals).includes(cfg.token), 'the token is never recorded');
  assert.equal(pendingSignals(state, crm).length, 0, 'each event once');

  // The win goes as a CRM event with its value.
  const priya = crm.contacts.find((c) => c.email === 'priya@example.com')!;
  await setDealStage(s, ORG, priya.id, 'won', 'owner');
  crm = await loadCrm(s, ORG);
  const win = pendingSignals(state, crm);
  assert.deepEqual(win.map((p) => p.event), ['Purchase']);
  const wev = (await buildEvent(win[0], priya))!;
  assert.equal(wev.action_source, 'system_generated');
  assert.deepEqual(wev.custom_data, { event_source: 'crm', lead_event_source: 'SIXXAB AI CRM', value: 0, currency: 'USD' });

  // A failing Meta call is recorded without the token and retried at most 3 times.
  const bad = fakeFetch(400, { error: { message: `Invalid token ${cfg.token}` } });
  for (let i = 0; i < 4; i++) { state = await loadAppt(s, ORG); await flushSignals(s, ORG, state, crm, cfg, { healthcare: false, fetchImpl: bad.impl }); }
  assert.equal(bad.calls.length, 3);
  state = await loadAppt(s, ORG);
  const failed = state.signals.filter((x) => x.status === 'failed');
  assert.equal(failed.length, 3);
  assert.ok(failed.every((x) => !x.detail.includes(cfg.token) && x.detail.includes('[token]')));

  // Events older than Meta's 7 days are skipped, not sent.
  await answer(s, funnel.id, GOOD, { name: 'Late Lou', email: 'lou@example.com', phone: '' });
  state = await loadAppt(s, ORG);
  crm = await loadCrm(s, ORG);
  const late = fakeFetch();
  const skipped = await flushSignals(s, ORG, state, crm, cfg, { healthcare: false, fetchImpl: late.impl, now: new Date(Date.now() + 8 * 86_400_000) });
  assert.equal(skipped.skipped, 1);
  assert.equal(late.calls.length, 0);
  // A Meta lead id goes as a number, digit for digit, even past JavaScript's safe range.
  assert.match(metaBody([{ user_data: { lead_id: '12345678901234567' } }], cfg), /"lead_id":12345678901234567[,}]/);
});

test('the Meta privacy line shows only where the loop is on, and sixxab.ai\'s Book a call falls back safely', async () => {
  const { s, funnel } = await setup();
  await setHome(s, ORG, true, 'admin');
  const prev = { ...process.env };
  process.env.META_PIXEL_ID = '1234567890';
  process.env.META_CAPI_TOKEN = 'EAAB' + 'x'.repeat(40);
  try {
    const html = await (await showFunnel(get(`f=${funnel.id}`), s, { env: ENV })).text();
    assert.match(html, /let Meta know in a protected \(hashed\) form/);
    assert.match(html, /never shared/);
  } finally {
    process.env = prev;
  }
  const res = await showFunnel(get('home=1&fbclid=abc'), s, { env: ENV });
  assert.equal(res.status, 302);
  assert.ok(['/', process.env.BOOKING_URL].includes(res.headers.get('location') ?? ''), 'no home funnel found here: the booking page or the home page');
});

// ---------- the full funnel: double booking, pre-call info, follow-up, payments and delivery ----------

const slotsOf = (html: string) => [...html.matchAll(/name="slot" value="([^"]+)"/g)].map((m) => m[1]);

test('double booking puts two prospects on one time, never three', async () => {
  const { s, funnel } = await setup();
  assert.throws(() => cleanFunnel({ booking: { perSlot: 3 } }, funnel), /one or two/);
  await saveFunnel(s, ORG, { booking: { perSlot: 2 } }, SITE, 'owner');
  const book = async (name: string, email: string) => {
    const html = await (await answer(s, funnel.id, GOOD, { name, email, phone: '' })).text();
    const first = slotsOf(html)[0];
    await submitFunnel(post(funnel.id, { step: 'book', qid: field(html, 'qid'), k: field(html, 'k'), slot: first }), s, { env: ENV });
    return first;
  };
  const t1 = await book('Ann Ames', 'ann@example.com');
  const t2 = await book('Ben Brown', 'ben@example.com');
  assert.equal(t1, t2, 'the second prospect is offered the same first time');
  const t3 = await book('Cat Chen', 'cat@example.com');
  assert.notEqual(t3, t1, 'a third is not');
  const state = await loadAppt(s, ORG);
  assert.equal(state.appts.filter((a) => a.at === t1).length, 2);
});

test('the pre-call video and pricing reach a booked prospect in the confirmation and on the booked page', async () => {
  const { s, funnel } = await setup();
  assert.throws(() => cleanFunnel({ preCall: { videoUrl: 'http://x.test/v' } }, funnel), /https/);
  await saveFunnel(s, ORG, { reminders: true, replyTo: 'owner@acme.test', preCall: { videoUrl: 'https://youtu.be/dQw4w9WgXcQ', pricing: 'Programs start at $2,000 a month.' } }, SITE, 'owner');
  const mail = fakeFetch();
  const env = { ...ENV, RESEND_API_KEY: 're_test' };
  const html = await (await answer(s, funnel.id, GOOD, undefined, {}, { env, fetchImpl: mail.impl })).text();
  const booked = await (await submitFunnel(post(funnel.id, { step: 'book', qid: field(html, 'qid'), k: field(html, 'k'), slot: slotsOf(html)[0] }), s, { env, fetchImpl: mail.impl })).text();
  assert.match(booked, /Before your call/);
  assert.match(booked, /Programs start at \$2,000 a month\./);
  const text = String((mail.calls[0].body as { text: string }).text);
  assert.match(text, /watch this short video: https:\/\/youtu\.be\/dQw4w9WgXcQ/);
  assert.match(text, /What it costs:\nPrograms start at \$2,000 a month\./);
});

test('follow-up emails go only to inbound leads after it is switched on, one a day, with an opt-out that works', async () => {
  const { s, funnel } = await setup();
  assert.throws(() => cleanFunnel({ followUp: { on: true } }, funnel), /postal address/);
  assert.throws(() => cleanFunnel({ followUp: { days: 14 } }, funnel), /21 or 30/);
  // A lead from before follow-up was switched on never gets one.
  await answer(s, funnel.id, GOOD, { name: 'Old Lead', email: 'old@example.com', phone: '' });
  await new Promise((r) => setTimeout(r, 5));
  const on = await saveFunnel(s, ORG, { followUp: { on: true, days: 21, address: '100 Main St, Chicago, IL 60601' } }, SITE, 'owner');
  assert.ok(on.followUp.since, 'switching it on stamps the start');
  await new Promise((r) => setTimeout(r, 5));
  const html = await (await answer(s, funnel.id, GOOD, { name: 'Priya Shah', email: 'priya@example.com', phone: '' })).text();
  await answer(s, funnel.id, KNOCKOUT, { name: 'Filtered Fay', email: 'fay@example.com', phone: '' });
  const { addNewContact } = await import('../core/crm.js');
  await addNewContact(s, ORG, { name: 'Walk In', email: 'walkin@example.com', source: 'walk-in' }, 'owner', 'Walk-in');
  await addNewContact(s, ORG, { name: 'Cold Prospect', email: 'cold@example.com', source: 'apollo' }, 'owner', 'Found by search');
  const { dueNurture } = await import('../core/appointments.js');
  let state = await loadAppt(s, ORG);
  let crm = await loadCrm(s, ORG);
  const day = 86_400_000;
  assert.deepEqual(dueNurture(state, crm, new Date()), [], 'nothing on day 0');
  const d1 = dueNurture(state, crm, new Date(Date.now() + day + 60_000));
  assert.deepEqual(d1.map((d) => `${d.contact.name}:${d.track}:${d.step}`).sort(), ['Priya Shah:book:0', 'Walk In:invite:0'], 'not the old lead, the filtered one or the cold prospect');

  const mail = fakeFetch();
  const env = { ...ENV, RESEND_API_KEY: 're_test', MAIL_FROM: 'SIXXAB AI <hello@sixxab.ai>' };
  const { sendNurture } = await import('../server/appointments-send.js');
  const priya = d1.find((d) => d.track === 'book')!;
  await sendNurture(s, ORG, state, priya, { business: 'Acme', env, fetchImpl: mail.impl });
  const m = mail.calls[0].body as { to: string[]; text: string; reply_to: string; headers: Record<string, string> };
  assert.deepEqual(m.to, ['priya@example.com']);
  assert.equal(m.reply_to, 'owner@acme.test');
  assert.match(m.text, /100 Main St, Chicago, IL 60601/, 'the postal address');
  const optOutUrl = /To stop these emails: (\S+)/.exec(m.text)![1];
  assert.equal(m.headers['List-Unsubscribe'], `<${optOutUrl}>`);
  assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const bookUrl = /(https:\/\/sixxab\.ai\/q\/[\w-]+\?b=[\w-]+&k=[0-9a-f]{36})/.exec(m.text)![1];
  state = await loadAppt(s, ORG);
  assert.deepEqual(dueNurture(state, crm, new Date(Date.now() + day + 120_000)).map((d) => d.contact.name), ['Walk In'], 'one email per step');
  assert.equal(dueNurture(state, crm, new Date(Date.now() + 3 * day + 60_000)).find((d) => d.contact.name === 'Priya Shah')?.step, 1, 'then the next step');

  // The "pick a time" link in the email books a call, and booking ends the follow-up.
  const bq = new URL(bookUrl);
  assert.equal((await showFunnel(get(`f=${funnel.id}&b=${bq.searchParams.get('b')}&k=${'a'.repeat(36)}`), s, { env })).status, 404);
  const pick = await (await showFunnel(get(`f=${funnel.id}&b=${bq.searchParams.get('b')}&k=${bq.searchParams.get('k')}`), s, { env })).text();
  assert.match(pick, /Choose a time/);
  const res = await submitFunnel(post(funnel.id, { step: 'book', qid: field(pick, 'qid'), k: field(pick, 'k'), slot: slotsOf(pick)[0] }), s, { env });
  assert.match(await res.text(), /You're booked/);
  state = await loadAppt(s, ORG);
  assert.ok(!dueNurture(state, crm, new Date(Date.now() + 3 * day + 60_000)).some((d) => d.contact.name === 'Priya Shah'), 'a booked call ends it');
  assert.ok(field(html, 'qid'));

  // Opting out: a wrong key does nothing; the page asks first; a mail app's one-click works too.
  const walk = crm.contacts.find((c) => c.name === 'Walk In')!;
  const { optOutKey } = await import('../core/appointments.js');
  const key = await optOutKey(SECRET, ORG, walk.id);
  assert.equal((await showFunnel(get(`f=${funnel.id}&u=${walk.id}&k=${'b'.repeat(36)}`), s, { env })).status, 404);
  assert.match(await (await showFunnel(get(`f=${funnel.id}&u=${walk.id}&k=${key}`), s, { env })).text(), /Stop follow-up emails\?/);
  const oneClick = new Request(`${SITE}/api/platform?route=funnel&f=${funnel.id}&u=${walk.id}&k=${key}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.match(await (await submitFunnel(oneClick, s, { env })).text(), /unsubscribed/);
  state = await loadAppt(s, ORG);
  crm = await loadCrm(s, ORG);
  assert.deepEqual(state.optedOut, [walk.id]);
  assert.deepEqual(dueNurture(state, crm, new Date(Date.now() + 3 * day + 60_000)), [], 'nobody left to email');
  // The opt-out link keeps working after the funnel gets a new link.
  await saveFunnel(s, ORG, { change: 'new' }, SITE, 'owner');
  assert.match(await (await showFunnel(get(`f=${funnel.id}&u=${walk.id}&k=${key}`), s, { env })).text(), /You're unsubscribed/);
});

test('payment terms, payments received and delivery: what is owed, collected, and churn', async () => {
  const { s, funnel } = await setup();
  const { setTerms, logPayment, setClient, churnClient, balanceFor } = await import('../core/appointments.js');
  await answer(s, funnel.id, GOOD, { name: 'Ann Ames', email: 'ann@example.com', phone: '' });
  await answer(s, funnel.id, GOOD, { name: 'Ben Brown', email: 'ben@example.com', phone: '' });
  let crm = await loadCrm(s, ORG);
  const [ann, ben] = ['Ann Ames', 'Ben Brown'].map((n) => crm.contacts.find((c) => c.name === n)!);
  await assert.rejects(setTerms(s, ORG, ann, { kind: 'pif', total: 5000 }, 'owner'), /once it is won/);
  await setDealStage(s, ORG, ann.id, 'won', 'owner');
  await setDealStage(s, ORG, ben.id, 'won', 'owner');
  crm = await loadCrm(s, ORG);
  const wonAnn = crm.contacts.find((c) => c.id === ann.id)!, wonBen = crm.contacts.find((c) => c.id === ben.id)!;
  let state = await loadAppt(s, ORG);
  const now = new Date();
  assert.ok(apptActions(state, board(state, crm), now).some((x) => x.kind === 'terms' && x.contactId === ann.id), 'asks how Ann is paying');
  await assert.rejects(setTerms(s, ORG, wonBen, { kind: 'plan', total: 6000, installments: 1 }, 'owner'), /2 to 24/);
  await setTerms(s, ORG, wonAnn, { kind: 'pif', total: '5,000' }, 'owner');
  await setTerms(s, ORG, wonBen, { kind: 'plan', total: 6000, installments: 3 }, 'owner');
  await logPayment(s, ORG, wonAnn, { amount: 5000 }, 'owner');
  await logPayment(s, ORG, wonBen, { amount: 2000, note: 'first of three' }, 'owner');
  await assert.rejects(logPayment(s, ORG, wonBen, { amount: 100, paidOn: '2999-01-01' }, 'owner'), /future/);
  state = await loadAppt(s, ORG);
  assert.deepEqual(balanceFor(state, ben.id), { terms: state.terms[ben.id], paid: 2000, outstanding: 4000, paymentsMade: 1, nextAmount: 2000 });
  assert.ok(apptActions(state, board(state, crm), now).some((x) => x.kind === 'client'), 'then asks to set up delivery');
  await assert.rejects(setClient(s, ORG, wonAnn, { model: 'dfy' }, 'owner'), /account manager/);
  await setClient(s, ORG, wonAnn, { model: 'dfy', manager: 'Maya', monthly: 3000 }, 'owner');
  await setClient(s, ORG, wonBen, { model: 'coaching', monthly: 1000 }, 'owner');
  state = await loadAppt(s, ORG);
  let m = computeMetrics(state, crm, thisMonth(now), now);
  assert.equal(m.contracted, 11000);
  assert.equal(m.collected, 7000);
  assert.equal(m.outstanding, 4000);
  assert.equal(m.paidInFull, 1);
  assert.equal(m.onPlans, 1);
  assert.equal(m.activeClients, 2);
  assert.equal(m.monthlyFees, 4000);
  assert.deepEqual(m.byModel, { coaching: 1, dwy: 0, dfy: 1 });
  await churnClient(s, ORG, state, wonBen, 'budget', false, 'owner');
  state = await loadAppt(s, ORG);
  m = computeMetrics(state, crm, thisMonth(now), now);
  assert.equal(m.activeClients, 1);
  assert.equal(m.churned, 1);
  assert.equal(m.churnRate, null, 'no clients at the start of the month to churn from');
  await churnClient(s, ORG, state, wonBen, '', true, 'owner');
  state = await loadAppt(s, ORG);
  assert.equal(state.clients[ben.id].churnedAt, null, 'back again');
  assert.ok(funnel.id);
});

test('offer page: shows targets, never the unsourced results claims, and stays out of search', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../content/appointments.html', import.meta.url), 'utf8');
  for (const claim of ['42%', '38%', '$120M', '4.2x', 'Representative metrics from client engagements']) {
    assert.ok(!html.includes(claim), `offer page must not show "${claim}" until its source is confirmed`);
  }
  assert.match(html, /Targets, not guarantees/);
  assert.match(html, /\/appointments\/book/);
  assert.ok(!/<script/i.test(html), 'the offer page runs no scripts');
  const build = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  assert.match(build, /appointments\.html[\s\S]*noindex/);
});
