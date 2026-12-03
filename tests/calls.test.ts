// Calling in sixxab.ai: the optional AI-call consent box on the lead form and booking funnel (every tick kept with its exact
// words), AI call-backs through Retell only for people who ticked it (US numbers, calling hours, up to 3 tries over 3 days,
// then a person), the JustCall list export and call log, and one do-not-call list that every path checks.
// Nothing here reaches a real phone: Retell and JustCall are fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { MemoryStore } from '../core/store.js';
import { loadCrm, setDealStage, upsertContact, type Contact } from '../core/crm.js';
import { saveBusinessProfile } from '../core/profile.js';
import { ensureLeadForm } from '../core/leads.js';
import { ensureFunnel } from '../core/appointments.js';
import {
  changeCallback, classifyCall, consentBoxFor, consentText, CONSENT_VERSION, inCallingHours, isUsNumber, justcallCsv, justcallSignatureOk,
  justcallToken, loadCalls, maskPhone, nextCallingTime, planCallback, receiveJustCall, recordConsent, retellSetup, runCallbacks, saveSettings,
  setDnc, toE164, type CallEnv, type RetellCall,
} from '../core/calls.js';
import { callsAction, callsView, receiveJustCallWebhook } from '../server/routes/calls.js';
import { showForm, submitForm } from '../server/routes/leads.js';
import { showFunnel, submitFunnel } from '../server/routes/funnel.js';
import { receiveInbound } from '../server/routes/inbound.js';
import { HttpError } from '../server/context.js';

const ORG = '3f2a9c1e-7b4d-4e8a-9c0f-1a2b3c4d5e6f';
const SITE = 'https://sixxab.ai';
const SECRET = 'jc-secret-0123456789';
const ENV: CallEnv = {
  RETELL_API_KEY: 'key_0123456789abcdef', RETELL_FROM_NUMBER: '+1 214 555 0199', RETELL_AGENT_ID: 'agent_x',
  JUSTCALL_API_SECRET: SECRET, APPT_LINK_SECRET: 'test-link-secret-0123456789',
};
// December is standard time: Chicago is UTC-6, New York UTC-5, Los Angeles UTC-8.
const WED_11CT = new Date('2026-12-02T17:00:00Z');
const SAT = new Date('2026-12-05T17:00:00Z');
const MON_10CT = new Date('2026-12-07T16:00:00Z');
const plus = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);

function fakeRetell() {
  const created: Record<string, unknown>[] = [];
  const results = new Map<string, RetellCall>();
  const box = { status: 201 };
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/v2/create-phone-call')) {
      assert.equal(init?.method, 'POST');
      assert.equal((init?.headers as Record<string, string>).authorization, `Bearer ${ENV.RETELL_API_KEY}`);
      created.push(JSON.parse(String(init?.body)));
      if (box.status >= 300) return new Response(JSON.stringify({ message: 'nope' }), { status: box.status });
      return new Response(JSON.stringify({ call_id: `call_${created.length}` }), { status: box.status });
    }
    const m = /\/v2\/get-call\/(.+)$/.exec(u);
    if (m) {
      const r = results.get(decodeURIComponent(m[1]));
      return r ? new Response(JSON.stringify(r)) : new Response('{}', { status: 404 });
    }
    throw new Error(`unexpected request ${u}`);
  }) as typeof fetch;
  return { created, results, impl, box };
}

async function setup(opts: { box?: boolean; ai?: boolean } = { box: true, ai: true }) {
  const s = new MemoryStore();
  await saveBusinessProfile(s, ORG, { name: 'Acme Plumbing', industry: 'Plumbing' }, 'owner');
  if (opts.box) await saveSettings(s, ORG, { consentBox: true, legalName: 'Acme Plumbing LLC', optOutEmail: 'Stop@Acme.test', aiCallback: !!opts.ai }, 'admin@sixxab.ai', true);
  return s;
}

const lead = (over: Partial<Parameters<typeof recordConsent>[3]> = {}) => ({
  contactId: 'c1', name: 'Dana Ruiz', phone: '+1 214 555 0100', form: 'lead form', page: `${SITE}/l/x`, text: 'the words', ip: '203.0.113.9',
  ua: 'Mozilla/5.0', tz: 'America/Chicago', country: 'US', ...over,
});
const deps = (fetchImpl: typeof fetch, now: Date, env: CallEnv = ENV) => ({ env, fetchImpl, now, business: 'Acme Plumbing' });
const status = async (p: Promise<Response> | Promise<unknown>) => {
  try { const r = await p; return r instanceof Response ? r.status : 200; } catch (e) { assert.ok(e instanceof HttpError, String(e)); return e.status; }
};

test('phone numbers: E.164, only real US lines count, and summaries hide all but the last four digits', () => {
  assert.equal(toE164('(214) 555-0100'), '+12145550100');
  assert.equal(toE164('1-214-555-0100'), '+12145550100');
  assert.equal(toE164('+44 20 7946 0958'), '+442079460958');
  assert.equal(toE164('5550100'), '');
  assert.equal(toE164(''), '');
  assert.ok(isUsNumber('+12145550100'));
  assert.ok(isUsNumber('+12125550100'));
  assert.ok(!isUsNumber('+14165550100'), 'Toronto shares +1 but is not the US');
  assert.ok(!isUsNumber('+18765550100'), 'nor is Jamaica');
  assert.ok(!isUsNumber('+18005550100'), 'toll-free is not a person');
  assert.ok(!isUsNumber('+12124110100'), 'an N11 exchange is not a line');
  assert.ok(!isUsNumber('+919876543210'));
  assert.equal(maskPhone('+12145550100'), '+1••••••0100');
});

test('consent box: the plan\'s words, off until switched on, needs an opt-out email; the AI switches are admin-only', async () => {
  const words = consentText('Acme Plumbing', { legalName: 'Acme Plumbing LLC', optOutEmail: 'stop@acme.test' });
  assert.match(words, /^I agree that Acme Plumbing LLC \(Acme Plumbing\) may call and text me at the phone number above/);
  assert.match(words, /AI or artificial voice, prerecorded messages and automated dialing/);
  assert.match(words, /not a condition of any purchase/);
  assert.match(words, /emailing stop@acme\.test\.$/);
  assert.match(consentText('Acme', { legalName: 'acme', optOutEmail: 'a@b.co' }), /^I agree that Acme may call/, 'no repeat when the legal name is the same');

  const s = new MemoryStore();
  let state = await loadCalls(s, ORG);
  assert.equal(state.settings.consentBox, false, 'starts off');
  assert.equal(consentBoxFor(state, 'Acme'), null);
  await assert.rejects(saveSettings(s, ORG, { consentBox: true }, 'owner', false), /opting out/);
  await assert.rejects(saveSettings(s, ORG, { optOutEmail: 'not an email' }, 'owner', false), /does not look right/);
  await saveSettings(s, ORG, { consentBox: true, optOutEmail: ' Stop@Acme.test ' }, 'owner', false);
  state = await loadCalls(s, ORG);
  assert.equal(state.settings.optOutEmail, 'stop@acme.test');
  assert.match(consentBoxFor(state, 'Acme') ?? '', /emailing stop@acme\.test/);
  await assert.rejects(saveSettings(s, ORG, { aiCallback: true }, 'owner', false), /only an admin/);
  await assert.rejects(saveSettings(s, ORG, { justcall: true }, 'owner', false), /only an admin/);
  await saveSettings(s, ORG, { aiCallback: true, justcall: true }, 'admin', true);
  await assert.rejects(saveSettings(s, ORG, { consentBox: false }, 'owner', false), /consent box on first/, 'the AI calls only people who ticked it');
  await saveSettings(s, ORG, { aiCallback: false }, 'owner', false);
  assert.equal((await loadCalls(s, ORG)).settings.aiCallback, false, 'anyone can switch the AI off');
});

test('calling hours: weekdays 9 to 6 in the lead\'s zone and 8 to 9 across the mainland, with 15 minutes to spare', () => {
  assert.ok(inCallingHours(WED_11CT, 'America/Chicago'));
  assert.ok(!inCallingHours(new Date('2026-12-02T15:30:00Z'), 'America/Chicago'), '9:30 in Chicago is 7:30 in Los Angeles');
  assert.ok(inCallingHours(new Date('2026-12-02T16:00:00Z'), 'America/Chicago'));
  assert.ok(!inCallingHours(new Date('2026-12-02T23:50:00Z'), 'America/Chicago'), '5:50 PM leaves less than 15 minutes');
  assert.ok(inCallingHours(new Date('2026-12-02T23:45:00Z'), 'America/Chicago'));
  assert.ok(!inCallingHours(SAT, 'America/Chicago'), 'no weekends');
  assert.ok(!inCallingHours(new Date('2026-12-02T16:30:00Z'), ''), 'an unknown zone must suit 9 AM in Los Angeles too');
  assert.ok(inCallingHours(new Date('2026-12-02T17:00:00Z'), 'Europe/London'), 'a zone outside the US counts as unknown');
  assert.equal(nextCallingTime(SAT, 'America/Chicago').toISOString(), MON_10CT.toISOString());
  assert.equal(nextCallingTime(new Date('2026-12-04T23:50:00Z'), 'America/New_York').toISOString(), MON_10CT.toISOString(), 'Friday evening waits for Monday');
  assert.equal(nextCallingTime(WED_11CT, 'America/Chicago').toISOString(), WED_11CT.toISOString());
});

test('Retell results: still going, spoke, nobody answered, said stop or failed', () => {
  assert.equal(classifyCall({ call_status: 'ongoing' }), 'pending');
  assert.equal(classifyCall({ call_status: 'registered' }), 'pending');
  assert.equal(classifyCall({ call_status: 'ended', disconnection_reason: 'user_hangup' }), 'answered');
  assert.equal(classifyCall({ call_status: 'ended', disconnection_reason: 'dial_no_answer' }), 'no-answer');
  assert.equal(classifyCall({ call_status: 'ended', disconnection_reason: 'agent_hangup', call_analysis: { in_voicemail: true } }), 'no-answer');
  assert.equal(classifyCall({ call_status: 'ended', disconnection_reason: 'user_requested_dnc' }), 'opt-out');
  assert.equal(classifyCall({ call_status: 'ended', disconnection_reason: 'agent_hangup', call_analysis: { custom_analysis_data: { opt_out: 'true' } } }), 'opt-out');
  assert.equal(classifyCall({ call_status: 'ended', disconnection_reason: 'agent_hangup', transcript: "Agent: Got it, you won't get more calls from us." }), 'opt-out');
  assert.equal(classifyCall({ call_status: 'not_connected', disconnection_reason: 'dial_failed' }), 'failed');
  assert.equal(classifyCall({ call_status: 'error', disconnection_reason: 'error_llm_websocket_open' }), 'failed');
  assert.deepEqual(retellSetup({}), { key: false, from: false, agent: false, ready: false });
  assert.equal(retellSetup({ ...ENV, RETELL_FROM_NUMBER: '+1 416 555 0100' }).ready, false, 'a Canadian caller id is not a US number');
  assert.equal(retellSetup(ENV).ready, true);
});

test('a tick is logged with its words and calls at once in calling hours; no answer retries over 3 days, then a person calls', async () => {
  const s = await setup();
  const r = fakeRetell();
  const first = await recordConsent(s, ORG, await loadCalls(s, ORG), lead(), deps(r.impl, WED_11CT));
  assert.equal(first.consent.version, CONSENT_VERSION);
  assert.equal(first.consent.phone, '+12145550100');
  assert.equal(first.callback?.status, 'calling');
  assert.equal(first.callback?.tries, 1);
  assert.equal(r.created.length, 1);
  const body = r.created[0] as Record<string, Record<string, unknown> | string | boolean>;
  assert.equal(body.to_number, '+12145550100');
  assert.equal(body.from_number, '+12145550199');
  assert.equal(body.override_agent_id, 'agent_x');
  assert.equal(body.honor_internal_dnc, true);
  assert.equal(body.idempotency_key, `cb-${first.callback!.id}-1`);
  assert.deepEqual(body.retell_llm_dynamic_variables, { first_name: 'Dana', business_name: 'Acme Plumbing', callback_number: '+12145550199' });
  assert.equal((body.metadata as Record<string, unknown>).purpose, 'speed-to-lead');

  const kept = (await loadCalls(s, ORG)).consents[0];
  assert.deepEqual([kept.text, kept.ip, kept.tz, kept.country, kept.form], ['the words', '203.0.113.9', 'America/Chicago', 'US', 'lead form']);

  r.results.set('call_1', { call_status: 'ended', disconnection_reason: 'dial_no_answer' });
  assert.deepEqual(await runCallbacks(s, ORG, deps(r.impl, plus(WED_11CT, 10))), { placed: 0, settled: 1, held: 0 });
  let cb = (await loadCalls(s, ORG)).callbacks[0];
  assert.equal(cb.status, 'retry');
  assert.equal(cb.dueAt, '2026-12-03T17:00:00.000Z', 'a day after the first try');

  const thu = new Date('2026-12-03T17:00:00Z');
  assert.deepEqual(await runCallbacks(s, ORG, deps(r.impl, thu)), { placed: 1, settled: 0, held: 0 });
  assert.equal(r.created[1].idempotency_key, `cb-${cb.id}-2`);
  r.results.set('call_2', { call_status: 'ended', disconnection_reason: 'voicemail_reached' });
  await runCallbacks(s, ORG, deps(r.impl, plus(thu, 10)));
  cb = (await loadCalls(s, ORG)).callbacks[0];
  assert.equal(cb.status, 'retry');
  assert.equal(cb.dueAt, MON_10CT.toISOString(), '3 days after the first try is a Saturday, so Monday');

  await runCallbacks(s, ORG, deps(r.impl, MON_10CT));
  r.results.set('call_3', { call_status: 'ended', disconnection_reason: 'dial_busy' });
  await runCallbacks(s, ORG, deps(r.impl, plus(MON_10CT, 10)));
  cb = (await loadCalls(s, ORG)).callbacks[0];
  assert.equal(cb.status, 'handoff');
  assert.equal(cb.tries, 3);
  assert.equal(r.created.length, 3, 'never a fourth AI call');
  const notes = await s.listAuditByActions(ORG, ['crm.note']);
  assert.match(String(notes[0].detail.note), /tried 3 times over 3 days and nobody answered/);
  await assert.rejects(changeCallback(s, ORG, cb.id, 'now', 'owner', deps(r.impl, plus(MON_10CT, 20))), /for a person to call/);
  assert.deepEqual(await runCallbacks(s, ORG, deps(r.impl, plus(MON_10CT, 30))), { placed: 0, settled: 0, held: 0 });
});

test('a call that connects is logged on the deal; "stop calling" puts the number on the do-not-call list for good', async () => {
  const s = await setup();
  const r = fakeRetell();
  await recordConsent(s, ORG, await loadCalls(s, ORG), lead(), deps(r.impl, WED_11CT));
  r.results.set('call_1', { call_status: 'ended', disconnection_reason: 'user_hangup', duration_ms: 95_000, call_analysis: { call_summary: 'Wants a quote for a water heater on Friday.' } });
  await runCallbacks(s, ORG, deps(r.impl, plus(WED_11CT, 5)));
  const done = (await loadCalls(s, ORG)).callbacks[0];
  assert.equal(done.status, 'done');
  assert.match(done.outcome, /water heater/);
  const touches = await s.listAuditByActions(ORG, ['crm.touch']);
  assert.match(String(touches[0].detail.note), /^AI call-back \(95s, Retell call_1\)\. Wants a quote/);

  await recordConsent(s, ORG, await loadCalls(s, ORG), lead({ contactId: 'c2', name: 'Lee Park', phone: '214-555-0101' }), deps(r.impl, plus(WED_11CT, 30)));
  r.results.set('call_2', { call_status: 'ended', disconnection_reason: 'user_requested_dnc', duration_ms: 12_000 });
  await runCallbacks(s, ORG, deps(r.impl, plus(WED_11CT, 35)));
  let state = await loadCalls(s, ORG);
  assert.equal(state.callbacks.find((c) => c.contactId === 'c2')?.outcome, 'Asked not to be called again');
  assert.equal(state.dnc[0].phone, '+12145550101');
  assert.equal(state.dnc[0].source, 'AI call');

  const again = await recordConsent(s, ORG, state, lead({ contactId: 'c2', name: 'Lee Park', phone: '(214) 555-0101' }), deps(r.impl, plus(WED_11CT, 60)));
  assert.equal(again.callback?.status, 'held');
  assert.equal(again.callback?.reason, 'On the do-not-call list');
  assert.equal(r.created.length, 2, 'ticking the box again does not lift a stop');
  state = await loadCalls(s, ORG);
  assert.equal(state.consents.length, 3, 'every tick is still kept');
});

test('held, queued or skipped: AI off, not the US, Retell not set, weekends, a funnel entry that did not qualify, Retell errors', async () => {
  const off = await setup({ box: true, ai: false });
  const r = fakeRetell();
  const quiet = await recordConsent(off, ORG, await loadCalls(off, ORG), lead(), deps(r.impl, WED_11CT));
  assert.equal(quiet.callback, null, 'with AI call-backs off the tick is only logged');
  assert.equal((await loadCalls(off, ORG)).consents.length, 1);

  const s = await setup();
  const state = await loadCalls(s, ORG);
  const plan = (over: Partial<Parameters<typeof planCallback>[1]>, env: CallEnv = ENV) =>
    planCallback(state, { contactId: 'c', name: 'X', phone: '+12145550100', tz: 'America/Chicago', country: 'US', consentId: 'k', ...over }, env, WED_11CT);
  assert.equal(plan({ phone: '+1 416 555 0100' }).reason, 'Not a US phone number');
  assert.equal(plan({ country: 'in' }).reason, 'They filled in the form from outside the US');
  assert.equal(plan({}, {}).reason, 'Retell is not connected yet');
  assert.equal(plan({}).status, 'queued');
  assert.equal(plan({ tz: 'Europe/London' }).tz, '', 'a zone outside the US is treated as unknown');

  const skipped = await recordConsent(s, ORG, state, lead({ form: 'booking funnel' }), deps(r.impl, WED_11CT), { call: false });
  assert.equal(skipped.callback, null, 'only prospects who qualified get the AI call');

  const weekend = await recordConsent(s, ORG, await loadCalls(s, ORG), lead({ contactId: 'c3', phone: '+1 214 555 0102' }), deps(r.impl, SAT));
  assert.equal(weekend.callback?.status, 'queued');
  assert.equal(weekend.callback?.dueAt, MON_10CT.toISOString());
  assert.equal(r.created.length, 0, 'nothing dialled on a Saturday');
  await assert.rejects(changeCallback(s, ORG, weekend.callback!.id, 'now', 'owner', deps(r.impl, SAT)), /outside calling hours/);

  r.box.status = 500;
  await runCallbacks(s, ORG, deps(r.impl, MON_10CT));
  let cb = (await loadCalls(s, ORG)).callbacks[0];
  assert.equal(cb.status, 'queued', 'a Retell outage retries');
  assert.equal(cb.apiErrors, 1);
  assert.equal(cb.reason, 'Retell said 500: nope');
  assert.equal(cb.dueAt, plus(MON_10CT, 15).toISOString());
  r.box.status = 400;
  await runCallbacks(s, ORG, deps(r.impl, plus(MON_10CT, 15)));
  cb = (await loadCalls(s, ORG)).callbacks[0];
  assert.equal(cb.status, 'failed', 'a refused request does not retry');

  r.box.status = 201;
  const second = await recordConsent(s, ORG, await loadCalls(s, ORG), lead({ contactId: 'c4', phone: '+1 214 555 0103' }), deps(r.impl, SAT));
  const called = await changeCallback(s, ORG, second.callback!.id, 'now', 'owner', deps(r.impl, MON_10CT));
  assert.equal(called.status, 'calling', 'Call now dials inside calling hours');
  const cancelled = await changeCallback(s, ORG, called.id, 'cancel', 'owner', deps(r.impl, plus(MON_10CT, 1)));
  assert.equal(cancelled.status, 'cancelled');
  await assert.rejects(changeCallback(s, ORG, 'nope', 'cancel', 'owner', deps(r.impl, MON_10CT)), /not in the list/);
});

test('JustCall list: ready deals with a US phone, never a do-not-call number, safe against spreadsheet formulas', async () => {
  const s = await setup();
  await setDnc(s, ORG, '214-555-0105', true, 'asked', 'Owner', 'owner');
  const state = await loadCalls(s, ORG);
  const c = (id: string, stage: string, phone: string, name = 'Pat Kim', extra: Partial<Contact> = {}) =>
    ({ id, name, stage, phone, email: `${id}@x.test`, company: 'Kim Co', city: 'Dallas', niche: 'HVAC', nextStep: 'Call', source: 'apollo', ...extra }) as unknown as Contact;
  const contacts = [
    c('d1', 'contacted', '(214) 555-0104', '=HYPERLINK("x") Evil'),
    c('d2', 'contacted', '214 555 0105'),
    c('d3', 'contacted', ''),
    c('d4', 'contacted', '+1 416 555 0100'),
    c('d5', 'lead', '214 555 0106'),
    c('d6', 'won', '214 555 0107'),
  ];
  const out = justcallCsv(state, { contacts }, 'outreach', WED_11CT.getTime());
  assert.equal(out.count, 1);
  assert.deepEqual(out.skipped, { dnc: 1, noPhone: 1, notUs: 1 });
  const lines = out.csv.trim().split('\r\n');
  assert.equal(lines[0], 'First Name,Last Name,Phone Number,Email,Company,City,Niche,Next step,SIXXAB deal id');
  assert.ok(lines[1].startsWith(`"'=HYPERLINK(""x"")",Evil,+12145550104,`), 'a formula is turned into text');
  assert.ok(lines[1].endsWith(',d1'));
  const open = justcallCsv(state, { contacts }, 'open', WED_11CT.getTime());
  assert.equal(open.count, 2, 'all open deals adds the new lead, still not the won one');
});

test('JustCall webhook signature, per-business token, call log, do-not-call disposition and repeats', async () => {
  const token = await justcallToken(SECRET, ORG);
  assert.match(token, /^[0-9a-f]{32}$/);
  assert.notEqual(token, await justcallToken(SECRET, '00000000-0000-0000-0000-000000000000'));
  const ts = '2026-12-02 17:00:00';
  const body = { request_id: 'req-1', webhook_url: `${SITE}/api/calls?org=${ORG}&k=${token}`, type: 'call.completed', data: {} };
  const sign = (b: { webhook_url: string; type: string }, t = ts, key = SECRET) => createHmac('sha256', key).update(`${key}|${encodeURIComponent(b.webhook_url)}|${b.type}|${t}`).digest('hex');
  const headers = (sig: string, t = ts) => new Headers({ 'x-justcall-signature': sig, 'x-justcall-signature-version': 'v1', 'x-justcall-request-timestamp': t });
  const at = Date.parse('2026-12-02T17:05:00Z');
  assert.ok(await justcallSignatureOk(body, headers(sign(body)), SECRET, at));
  assert.ok(!(await justcallSignatureOk({ ...body, type: 'call.updated' }, headers(sign(body)), SECRET, at)), 'the type is signed');
  assert.ok(!(await justcallSignatureOk(body, headers(sign(body, ts, 'other-secret-123')), SECRET, at)));
  assert.ok(!(await justcallSignatureOk(body, headers(sign(body)), SECRET, at + 3 * 86_400_000)), 'an old request is refused');
  assert.ok(!(await justcallSignatureOk(body, new Headers(), SECRET, at)));

  const s = await setup();
  const crm = { contacts: [{ id: 'd1', name: 'Dana Ruiz', phone: '+12145550100' } as unknown as Contact] };
  const event = (id: string, data: Record<string, unknown>, type = 'call.completed') => ({ request_id: id, type, data });
  const call = { call_id: 9001, contact_number: '(214) 555-0100', agent_name: 'Ravi', call_duration: { friendly_duration: '00:03:12' },
    call_info: { direction: 'Outgoing', disposition: 'Interested', notes: 'Call back Friday', recording: 'https://recordings.example/x.mp3' } };
  const logged = await receiveJustCall(s, ORG, await loadCalls(s, ORG), crm, event('req-1', call));
  assert.deepEqual(logged, { ok: true, logged: true, matched: true, dnc: false, duplicate: false });
  const touch = (await s.listAuditByActions(ORG, ['crm.touch']))[0];
  assert.equal(touch.actor, 'JustCall');
  assert.equal(touch.detail.contactId, 'd1');
  assert.match(String(touch.detail.note), /^JustCall outgoing call by Ravi \(00:03:12\): Interested\. Call back Friday Recording: https/);
  assert.equal((await receiveJustCall(s, ORG, await loadCalls(s, ORG), crm, event('req-1', call))).duplicate, true, 'a retried event is logged once');

  const stop = await receiveJustCall(s, ORG, await loadCalls(s, ORG), crm, event('req-2', { ...call, call_info: { disposition: 'Do Not Call' } }));
  assert.equal(stop.dnc, true);
  assert.equal((await loadCalls(s, ORG)).dnc[0].source, 'JustCall agent');
  const stranger = await receiveJustCall(s, ORG, await loadCalls(s, ORG), crm, event('req-3', { contact_number: '+1 972 555 0100' }));
  assert.equal(stranger.matched, false);
  assert.equal((await receiveJustCall(s, ORG, await loadCalls(s, ORG), crm, event('req-4', {}, 'contact.created'))).logged, false);
});

test('the Calling section: masked numbers, the webhook address only for admins, exports, do-not-call and the webhook route', async () => {
  const s = await setup();
  const r = fakeRetell();
  await recordConsent(s, ORG, await loadCalls(s, ORG), lead(), deps(r.impl, WED_11CT));
  const view = await callsView(s, ORG, true, ENV, SITE, WED_11CT);
  assert.equal(view.business, 'Acme Plumbing');
  assert.equal(view.retell.ready, true);
  assert.equal(view.consents.total, 1);
  assert.equal(view.consents.recent[0].phone, '+1••••••0100');
  assert.equal(view.callbacks[0].phone, '+1••••••0100');
  assert.ok(!JSON.stringify({ c: view.consents, b: view.callbacks }).includes('2145550100'), 'no full number in the log or queue');
  assert.equal(view.justcall.webhookUrl, `${SITE}/api/calls?org=${ORG}&k=${await justcallToken(SECRET, ORG)}`);
  assert.equal((await callsView(s, ORG, false, ENV, SITE, WED_11CT)).justcall.webhookUrl, null, 'only an admin sees the address');
  assert.ok(!JSON.stringify(view).includes(SECRET) && !JSON.stringify(view).includes(ENV.RETELL_API_KEY!), 'never a key');

  assert.equal(await status(callsAction(s, ORG, 'owner', false, { action: 'settings', settings: { justcall: true } }, ENV, r.impl)), 400);
  assert.equal(await status(callsAction(s, ORG, 'owner', false, { action: 'dnc_add', phone: '12' }, ENV, r.impl)), 400);
  assert.equal(await status(callsAction(s, ORG, 'owner', false, { action: 'callback', id: 'x', change: 'later' }, ENV, r.impl)), 400);
  assert.equal(await status(callsAction(s, ORG, 'owner', false, { action: 'wat' }, ENV, r.impl)), 400);
  assert.deepEqual(await callsAction(s, ORG, 'owner', false, { action: 'dnc_add', phone: '972 555 0100', reason: 'asked' }, ENV, r.impl), { phone: '+19725550100' });
  assert.equal((await loadCalls(s, ORG)).dnc.length, 1);
  await callsAction(s, ORG, 'owner', false, { action: 'dnc_remove', phone: '+19725550100' }, ENV, r.impl);
  assert.equal((await loadCalls(s, ORG)).dnc.length, 0);

  const crm = await upsertContact(s, ORG, { name: 'Pat Kim', company: 'Kim Co', phone: '214 555 0108', email: 'pat@kim.test' }, 'owner');
  const pat = crm.contacts.find((c) => c.name === 'Pat Kim')!;
  await setDealStage(s, ORG, pat.id, 'contacted', 'owner');
  const exported = await callsAction(s, ORG, 'owner', false, { action: 'export', which: 'outreach' }, ENV, r.impl, WED_11CT) as { csv: string; count: number; filename: string };
  assert.equal(exported.count, 1);
  assert.match(exported.csv, /Pat,Kim,\+12145550108,pat@kim\.test,Kim Co/);
  assert.equal(exported.filename, 'justcall-outreach-2026-12-02.csv');
  assert.equal((await loadCalls(s, ORG)).exports[0].count, 1);
  await callsAction(s, ORG, 'owner', false, { action: 'contact_dnc', contactId: pat.id }, ENV, r.impl);
  assert.equal((await callsAction(s, ORG, 'owner', false, { action: 'export', which: 'outreach' }, ENV, r.impl, WED_11CT) as { count: number }).count, 0, 'flagged on the deal, gone from the list');

  const orgIds = async () => [ORG];
  const token = await justcallToken(SECRET, ORG);
  const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const hook = (k: string, b: Record<string, unknown>, sig?: string) => {
    const url = `${SITE}/api/calls?org=${ORG}&k=${k}`;
    const full = { webhook_url: url, type: 'call.completed', ...b };
    const signature = sig ?? createHmac('sha256', SECRET).update(`${SECRET}|${encodeURIComponent(url)}|call.completed|${ts}`).digest('hex');
    return new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-justcall-signature': signature, 'x-justcall-request-timestamp': ts }, body: JSON.stringify(full) });
  };
  const data = { request_id: 'w1', data: { contact_number: '214 555 0108', agent_name: 'Ravi', call_info: { disposition: 'Voicemail' } } };
  assert.equal(await status(receiveJustCallWebhook(hook(token, data), s, orgIds, {})), 503, 'closed until the secret is set');
  assert.equal(await status(receiveJustCallWebhook(hook('0'.repeat(32), data), s, orgIds, ENV)), 401);
  assert.equal(await status(receiveJustCallWebhook(hook(token, data, 'f'.repeat(64)), s, orgIds, ENV)), 401);
  assert.equal(await status(receiveJustCallWebhook(hook(token, data), s, async () => [], ENV)), 404);
  const ignored = await receiveJustCallWebhook(hook(token, data), s, orgIds, ENV);
  assert.match(JSON.stringify(await ignored.json()), /switched off/);
  await saveSettings(s, ORG, { justcall: true }, 'admin', true);
  const ok = await (await receiveJustCallWebhook(hook(token, data), s, orgIds, ENV)).json() as { logged: boolean; matched: boolean };
  assert.deepEqual([ok.logged, ok.matched], [true, true]);
});

test('lead form: the box shows only when switched on, unticked and optional; a tick needs a phone and is logged with the page', async () => {
  const s = await setup({ box: false });
  const form = await ensureLeadForm(s, ORG, SITE, 'owner');
  const page = async () => (await showForm(new Request(`${SITE}/api/platform?route=leads&form=${form.id}`), s)).text();
  assert.ok(!(await page()).includes('ai_consent'), 'no box until it is switched on');
  const now = WED_11CT.getTime();
  const r = fakeRetell();
  const post = (fields: Record<string, string>) => new Request(`${SITE}/api/platform?route=leads&form=${form.id}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '198.51.100.7, 10.0.0.1', 'user-agent': 'Mozilla/5.0 test', 'x-vercel-ip-timezone': 'America%2FChicago', 'x-vercel-ip-country': 'US' },
    body: new URLSearchParams({ consent: 'yes', t: String(now - 10_000), ...fields }).toString(),
  });
  await submitForm(post({ name: 'Off Box', email: 'off@x.test', phone: '214 555 0110', ai_consent: 'yes' }), s, now, { env: ENV, fetchImpl: r.impl });
  assert.equal((await loadCalls(s, ORG)).consents.length, 0, 'a tick is ignored while the box is off');

  await saveSettings(s, ORG, { consentBox: true, legalName: 'Acme Plumbing LLC', optOutEmail: 'stop@acme.test' }, 'owner', false);
  const html = await page();
  assert.match(html, /<input type="checkbox" name="ai_consent" value="yes"> <span>I agree that Acme Plumbing LLC \(Acme Plumbing\) may call/);
  assert.match(html, /\(Optional\.\)/);

  const noPhone = await submitForm(post({ name: 'Dana Ruiz', email: 'dana@x.test', ai_consent: 'yes' }), s, now, { env: ENV, fetchImpl: r.impl });
  assert.equal(noPhone.status, 400);
  const again = await noPhone.text();
  assert.match(again, /Please add your phone number so they can call you, or untick the call box/);
  assert.match(again, /name="ai_consent" value="yes" checked/, 'the tick is kept on the page');

  const untick = await submitForm(post({ name: 'Sam Lee', email: 'sam@x.test' }), s, now, { env: ENV, fetchImpl: r.impl });
  assert.equal(untick.status, 200, 'the box is optional');
  const ok = await submitForm(post({ name: 'Dana Ruiz', email: 'dana@x.test', phone: '214 555 0100', ai_consent: 'yes' }), s, now, { env: ENV, fetchImpl: r.impl });
  assert.equal(ok.status, 200);
  const calls = await loadCalls(s, ORG);
  assert.equal(calls.consents.length, 1);
  const c = calls.consents[0];
  const dana = (await loadCrm(s, ORG)).contacts.find((x) => x.name === 'Dana Ruiz')!;
  assert.deepEqual([c.contactId, c.form, c.page, c.ip, c.tz, c.country, c.ua], [dana.id, 'lead form', `${SITE}/l/${form.id}`, '198.51.100.7', 'America/Chicago', 'US', 'Mozilla/5.0 test']);
  assert.match(c.text, /^I agree that Acme Plumbing LLC/);
  assert.equal(calls.callbacks.length, 0, 'AI call-backs are still off');
  assert.equal(r.created.length, 0);

  await saveSettings(s, ORG, { aiCallback: true }, 'admin', true);
  await submitForm(post({ name: 'Lee Park', email: 'lee@x.test', phone: '214 555 0111', ai_consent: 'yes' }), s, now, { env: ENV, fetchImpl: r.impl });
  assert.equal(r.created.length, 1, 'with AI call-backs on, the AI calls back straight away');
  assert.equal((await loadCalls(s, ORG)).callbacks[0].status, 'calling');
});

test('booking funnel: the box sits under the questions; every tick is logged, but only a qualified prospect gets the AI call', async () => {
  const s = await setup();
  const funnel = await ensureFunnel(s, ORG, SITE, 'owner@acme.test');
  const html = await (await showFunnel(new Request(`${SITE}/api/platform?route=funnel&f=${funnel.id}`), s, { env: ENV })).text();
  assert.match(html, /name="ai_consent" value="yes">/);
  const now = WED_11CT.getTime();
  const r = fakeRetell();
  const GOOD = { q1: '0', q2: '2', q3: '0', q4: '2', q5: '0' };
  const post = (fields: Record<string, string>) => new Request(`${SITE}/api/platform?route=funnel&f=${funnel.id}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Mozilla/5.0 test', 'x-forwarded-for': '203.0.113.9', 'x-vercel-ip-timezone': 'America/Chicago', 'x-vercel-ip-country': 'US' },
    body: new URLSearchParams({ consent: 'yes', t: String(now - 10_000), ...fields }).toString(),
  });
  const noPhone = await submitFunnel(post({ ...GOOD, name: 'Priya Shah', email: 'priya@x.test', ai_consent: 'yes' }), s, { env: ENV, fetchImpl: r.impl, now });
  assert.equal(noPhone.status, 400);
  assert.match(await noPhone.text(), /Please add your phone number/);

  await submitFunnel(post({ ...GOOD, q2: '0', name: 'Sam Lee', email: 'sam@x.test', phone: '214 555 0120', ai_consent: 'yes' }), s, { env: ENV, fetchImpl: r.impl, now });
  let calls = await loadCalls(s, ORG);
  assert.equal(calls.consents.length, 1);
  assert.equal(calls.consents[0].form, 'booking funnel');
  assert.equal(calls.consents[0].page, `${SITE}/q/${funnel.id}`);
  assert.equal(calls.callbacks.length, 0, 'filtered out: logged, not called');

  const res = await submitFunnel(post({ ...GOOD, name: 'Priya Shah', email: 'priya@x.test', phone: '214 555 0121', ai_consent: 'yes' }), s, { env: ENV, fetchImpl: r.impl, now });
  assert.match(await res.text(), /you qualify/);
  calls = await loadCalls(s, ORG);
  assert.equal(calls.consents.length, 2);
  assert.equal(calls.callbacks[0].status, 'calling');
  assert.equal(r.created[0].to_number, '+12145550121');
});

test('the AI front desk\'s "stop calling" puts the caller on the same do-not-call list', async () => {
  const s = new MemoryStore();
  const KEY = 'k'.repeat(40);
  const req = (body: unknown) => new Request(`${SITE}/api/inbound`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-inbound-key': KEY }, body: JSON.stringify(body) });
  const plain = await (await receiveInbound(req({ orgId: ORG, channel: 'call', phone: '+1 214 555 0130', ref: 'call-1' }), s, async () => [ORG], KEY)).json() as Record<string, unknown>;
  assert.equal(plain.doNotCall, undefined);
  const stop = await (await receiveInbound(req({ orgId: ORG, channel: 'call', phone: '+1 214 555 0131', ref: 'call-2', optOut: true }), s, async () => [ORG], KEY)).json() as Record<string, unknown>;
  assert.equal(stop.doNotCall, true);
  const dnc = (await loadCalls(s, ORG)).dnc;
  assert.equal(dnc.length, 1);
  assert.deepEqual([dnc[0].phone, dnc[0].source], ['+12145550131', 'AI front desk']);
});
