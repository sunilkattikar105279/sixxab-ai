// Calling, the hybrid way: AI calls only people who asked for them in writing, and people make the cold B2B calls.
// Four pieces share one record of who agreed and who said stop:
//   1. The consent box: an optional, unticked box on the business's lead form and booking funnel. Each tick is saved with
//      the exact words, their version, the time, the page, the IP address, the browser and the time zone, so the consent can
//      be shown later (keep five years).
//   2. AI call-backs: when SIXXAB's own workspace switches them on, a lead who ticked the box is called by the Retell agent,
//      only on weekdays 9 AM to 6 PM in the lead's time zone (and inside 8 AM to 9 PM everywhere in the mainland US), with up
//      to 2 more tries over 3 days when nobody answers, then the deal is handed to a person.
//   3. The JustCall link: a CSV of ready deals with a US phone and no do-not-call flag, for the agents' power dialer, and a
//      webhook that logs each JustCall call on the deal and flags anyone who asks not to be called again.
//   4. One do-not-call list by phone number, which every AI call checks first and every export leaves out.
// Settings are append-only audit events, newest wins. Every switch starts off. Nothing here texts, emails or spends; the only
// outbound act is the Retell call-back, and it runs only with the switch on, the keys set and a fresh, logged consent.
import { newId, nowIso, type Store } from './store.js';
import { EMAIL_RE } from './research-map.js';
import type { Contact, CrmState } from './crm.js';
import { flowStageOf } from './salesflow-state.js';

export const SETTINGS_EVENT = 'calls.settings';
export const CONSENT_EVENT = 'calls.consent';
export const DNC_EVENT = 'calls.dnc';
export const CALLBACK_EVENT = 'calls.callback';
export const EXPORT_EVENT = 'calls.export';
export const JUSTCALL_EVENT = 'calls.justcall';
export const CALL_EVENTS = [SETTINGS_EVENT, CONSENT_EVENT, DNC_EVENT, CALLBACK_EVENT, EXPORT_EVENT, JUSTCALL_EVENT];
export const CALLS_ACTOR = 'Calling';

/** The wording below is the plan's draft for the lawyer. Change this version whenever the wording changes. */
export const CONSENT_VERSION = 'draft-2026-12-03';

export interface CallSettings {
  /** Shows the AI-call consent box on the lead form and the booking funnel. */
  consentBox: boolean;
  /** The legal name the box names, when it differs from the business's name (for example SIXXAB LLC). */
  legalName: string;
  /** Where people can email to opt out; the box names it, so it must be set before the box goes on. */
  optOutEmail: string;
  /** Calls leads who ticked the box with the Retell agent. SIXXAB's own workspace only. */
  aiCallback: boolean;
  /** Accepts JustCall's call logs on this workspace. SIXXAB's own workspace only. */
  justcall: boolean;
  updatedAt: string | null;
}
export const DEFAULT_SETTINGS: CallSettings = { consentBox: false, legalName: '', optOutEmail: '', aiCallback: false, justcall: false, updatedAt: null };

export interface ConsentRecord {
  id: string; at: string; contactId: string; name: string; phone: string; form: string; page: string;
  text: string; version: string; ip: string; ua: string; tz: string; country: string;
}
export interface DncEntry { phone: string; on: boolean; reason: string; source: string; at: string; by: string }

export type CallbackStatus = 'queued' | 'calling' | 'retry' | 'held' | 'done' | 'handoff' | 'failed' | 'cancelled';
export interface Callback {
  id: string; rev: number; contactId: string; name: string; phone: string; tz: string; country: string; consentId: string;
  status: CallbackStatus; dueAt: string; tries: number; apiErrors: number; callId: string; firstTryAt: string;
  reason: string; outcome: string; createdAt: string; updatedAt: string;
}
export interface CallsState {
  settings: CallSettings;
  consents: ConsentRecord[];
  dnc: DncEntry[];
  callbacks: Callback[];
  exports: { at: string; by: string; count: number; which: string }[];
  justcallSeen: string[];
}

// ---------- phone numbers ----------

/** Canadian and Caribbean area codes share +1 but are not US numbers; toll-free and premium lines are not people. */
const NOT_US = new Set(('204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 387 403 416 418 428 431 437 438 450 460 468 474 506 514 519 548 579 581 584 587 600 604 613 622 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942 '
  + '242 246 264 268 284 345 441 473 649 658 664 721 758 767 784 809 829 849 868 869 876 '
  + '800 833 844 855 866 877 888 900').split(' '));

/** A phone number in E.164 (+15551234567), or '' when it can't be read. Ten digits are taken as a US number. */
export function toE164(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const d = s.replace(/\D/g, '');
  if (s.startsWith('+')) return d.length >= 8 && d.length <= 15 ? `+${d}` : '';
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return '';
}

/** A US phone number a US caller can dial: +1, a real area code and exchange, not Canada, the Caribbean or toll-free. */
export function isUsNumber(e164: string): boolean {
  const m = /^\+1([2-9]\d\d)([2-9]\d\d)\d{4}$/.exec(e164);
  return !!m && !NOT_US.has(m[1]) && !/^[2-9]11$/.test(m[1]) && !/^[2-9]11$/.test(m[2]);
}

/** A number with all but the country code and the last four digits hidden, for summaries: +1•••••••4567. */
export function maskPhone(e164: string): string {
  const m = /^(\+1|\+\d{1,3})(\d+)(\d{4})$/.exec(e164);
  return m ? `${m[1]}${'•'.repeat(m[2].length)}${m[3]}` : e164;
}
const masked = maskPhone;

// ---------- the consent box ----------

/** The box's words for one business (the plan's draft, until the lawyer signs off). */
export function consentText(business: string, s: Pick<CallSettings, 'legalName' | 'optOutEmail'>): string {
  const legal = s.legalName.trim();
  const who = legal && legal.toLowerCase() !== business.trim().toLowerCase() ? `${legal} (${business.trim()})` : business.trim() || legal;
  return `I agree that ${who} may call and text me at the phone number above about its services, including calls that use an AI or artificial voice, prerecorded messages and automated dialing. I understand this consent is not a condition of any purchase. Message and data rates may apply. I can opt out at any time by saying "stop calling" on a call, replying STOP to a text, or emailing ${s.optOutEmail.trim()}.`;
}

/** The consent words to show on a business's form, or null when its box is off. */
export function consentBoxFor(state: CallsState, business: string): string | null {
  const s = state.settings;
  return s.consentBox && EMAIL_RE.test(s.optOutEmail) ? consentText(business, s) : null;
}

// ---------- state ----------

const str = (v: unknown, max = 200) => String(v ?? '').slice(0, max);

export function computeCalls(events: { action: string; at: string; actor?: string; detail: Record<string, unknown> }[]): CallsState {
  let settings: CallSettings = { ...DEFAULT_SETTINGS };
  const consents: ConsentRecord[] = [];
  const dnc = new Map<string, DncEntry>();
  const callbacks = new Map<string, Callback>();
  const exports: CallsState['exports'] = [];
  const seen: string[] = [];
  for (const e of events) {
    const d = e.detail;
    if (e.action === SETTINGS_EVENT) {
      settings = {
        consentBox: d.consentBox === true, legalName: str(d.legalName, 120), optOutEmail: str(d.optOutEmail, 200),
        aiCallback: d.aiCallback === true, justcall: d.justcall === true, updatedAt: e.at,
      };
    } else if (e.action === CONSENT_EVENT) {
      consents.push({
        id: str(d.id, 40), at: e.at, contactId: str(d.contactId, 40), name: str(d.name, 120), phone: str(d.phone, 20), form: str(d.form, 40),
        page: str(d.page, 300), text: str(d.text, 2000), version: str(d.version, 40), ip: str(d.ip, 64), ua: str(d.ua, 400), tz: str(d.tz, 64), country: str(d.country, 4),
      });
    } else if (e.action === DNC_EVENT) {
      const phone = str(d.phone, 20);
      if (phone) dnc.set(phone, { phone, on: d.on !== false, reason: str(d.reason, 200), source: str(d.source, 60), at: e.at, by: str(e.actor, 120) });
    } else if (e.action === CALLBACK_EVENT) {
      const c = d.callback as Callback | undefined;
      if (c && typeof c.id === 'string') {
        const prev = callbacks.get(c.id);
        if (!prev || Number(c.rev) >= prev.rev) callbacks.set(c.id, { ...c, rev: Number(c.rev) || 0 });
      }
    } else if (e.action === EXPORT_EVENT) {
      exports.push({ at: e.at, by: str(e.actor, 120), count: Number(d.count) || 0, which: str(d.which, 20) });
    } else if (e.action === JUSTCALL_EVENT) {
      const k = str(d.key, 120);
      if (k) seen.push(k);
    }
  }
  return {
    settings,
    consents: consents.reverse(),
    dnc: [...dnc.values()].filter((x) => x.on).sort((a, b) => (a.at < b.at ? 1 : -1)),
    callbacks: [...callbacks.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    exports: exports.reverse(),
    justcallSeen: seen.slice(-1000),
  };
}

export async function loadCalls(store: Store, orgId: string): Promise<CallsState> {
  return computeCalls(await store.listAuditByActions(orgId, CALL_EVENTS));
}

export class CallsError extends Error {}

/** Saves the switches. aiCallback and justcall use SIXXAB's own Retell and JustCall accounts, so only an admin sets them. */
export async function saveSettings(store: Store, orgId: string, input: Partial<CallSettings>, by: string, admin: boolean): Promise<CallSettings> {
  const cur = (await loadCalls(store, orgId)).settings;
  const next: CallSettings = {
    consentBox: input.consentBox ?? cur.consentBox,
    legalName: input.legalName !== undefined ? String(input.legalName).replace(/\s+/g, ' ').trim().slice(0, 120) : cur.legalName,
    optOutEmail: input.optOutEmail !== undefined ? String(input.optOutEmail).trim().toLowerCase().slice(0, 200) : cur.optOutEmail,
    aiCallback: input.aiCallback ?? cur.aiCallback,
    justcall: input.justcall ?? cur.justcall,
    updatedAt: nowIso(),
  };
  if (next.optOutEmail && !EMAIL_RE.test(next.optOutEmail)) throw new CallsError('The opt-out email does not look right.');
  if (next.consentBox && !next.optOutEmail) throw new CallsError('Add the email people can write to for opting out first: the box names it.');
  if (!admin && ((next.aiCallback && !cur.aiCallback) || (next.justcall && !cur.justcall))) throw new CallsError('AI call-backs and JustCall use SIXXAB\'s own accounts, so only an admin can switch them on.');
  if (next.aiCallback && !next.consentBox) throw new CallsError('Switch the consent box on first: the AI calls only people who ticked it.');
  const changed: string[] = [];
  if (next.consentBox !== cur.consentBox) changed.push(`consent box ${next.consentBox ? 'on' : 'off'}`);
  if (next.aiCallback !== cur.aiCallback) changed.push(`AI call-backs ${next.aiCallback ? 'on' : 'off'}`);
  if (next.justcall !== cur.justcall) changed.push(`JustCall link ${next.justcall ? 'on' : 'off'}`);
  if (next.legalName !== cur.legalName || next.optOutEmail !== cur.optOutEmail) changed.push('consent wording details');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: SETTINGS_EVENT, taskId: null, detail: {
    consentBox: next.consentBox, legalName: next.legalName, optOutEmail: next.optOutEmail, aiCallback: next.aiCallback, justcall: next.justcall,
    summary: `Calling settings: ${changed.join(', ') || 'saved'}`,
  } });
  return next;
}

// ---------- do not call ----------

export function onDnc(state: CallsState, phone: string): boolean {
  const p = toE164(phone);
  return !!p && state.dnc.some((x) => x.phone === p);
}

/** Puts a number on the do-not-call list, or takes it off (only the owner, by hand, takes one off). */
export async function setDnc(store: Store, orgId: string, rawPhone: unknown, on: boolean, reason: string, source: string, by: string): Promise<string> {
  const phone = toE164(rawPhone);
  if (!phone) throw new CallsError('That phone number does not look right.');
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: DNC_EVENT, taskId: null, detail: {
    phone, on, reason: String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), source: source.slice(0, 60),
    summary: on ? `Do not call: ${masked(phone)} (${source})` : `Taken off do not call: ${masked(phone)}`,
  } });
  return phone;
}

// ---------- calling hours ----------

/** The mainland US zones: a mobile number can be anywhere, so the federal 8 AM to 9 PM rule is checked in all of them. */
export const MAINLAND = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles'];
/** House rule from the plan: weekdays 9 AM to 6 PM in the lead's time zone. */
export const HOUSE_HOURS = { start: 9, end: 18 };
const FEDERAL = { start: 8, end: 21 };

/** True for a US IANA time zone (the lead's, read from Vercel's x-vercel-ip-timezone header). */
export function isUsZone(tz: string): boolean {
  return /^(America\/(New_York|Detroit|Chicago|Menominee|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Puerto_Rico)|America\/(Indiana|Kentucky|North_Dakota)\/[A-Za-z_]+|Pacific\/Honolulu|US\/[A-Za-z_-]+)$/.test(tz);
}

const fmts = new Map<string, Intl.DateTimeFormat>();
function local(at: Date, tz: string): { day: number; minutes: number } {
  let f = fmts.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }); fmts.set(tz, f); }
  const parts = Object.fromEntries(f.formatToParts(at).map((p) => [p.type, p.value]));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { day, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/**
 * May a call go out now? Weekdays 9 AM to 6 PM in the lead's zone (in every mainland zone when it is unknown), and
 * 8 AM to 9 PM in every mainland zone. A call needs 15 minutes left in the window, so it doesn't run past the end.
 */
export function inCallingHours(at: Date, tz: string): boolean {
  const zones = tz && isUsZone(tz) ? [tz] : MAINLAND;
  const ok = (z: string, h: { start: number; end: number }, weekdays: boolean) => {
    const l = local(at, z);
    return (!weekdays || (l.day >= 1 && l.day <= 5)) && l.minutes >= h.start * 60 && l.minutes <= h.end * 60 - 15;
  };
  return zones.every((z) => ok(z, HOUSE_HOURS, true)) && MAINLAND.every((z) => ok(z, FEDERAL, false));
}

/** The first moment at or after `from` inside calling hours (checked in 15-minute steps, up to 8 days ahead). */
export function nextCallingTime(from: Date, tz: string): Date {
  const step = 15 * 60_000;
  let t = new Date(Math.ceil(from.getTime() / 60_000) * 60_000);
  for (let i = 0; i < 8 * 96; i++) {
    if (inCallingHours(t, tz)) return t;
    t = new Date(Math.ceil((t.getTime() + 1) / step) * step);
  }
  return t;
}

// ---------- Retell ----------

export interface CallEnv { RETELL_API_KEY?: string; RETELL_FROM_NUMBER?: string; RETELL_AGENT_ID?: string; JUSTCALL_API_SECRET?: string; [k: string]: string | undefined }
const envOf = (env: CallEnv, k: string) => (env[k] ?? '').trim();

/** What is set for the AI call-backs, never the values. */
export function retellSetup(env: CallEnv): { key: boolean; from: boolean; agent: boolean; ready: boolean } {
  const key = envOf(env, 'RETELL_API_KEY').length >= 10;
  const from = isUsNumber(toE164(envOf(env, 'RETELL_FROM_NUMBER')));
  return { key, from, agent: !!envOf(env, 'RETELL_AGENT_ID'), ready: key && from };
}

export const RETELL_API = 'https://api.retellai.com';
type Fetch = typeof fetch;

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try { return await run(ctl.signal); } finally { clearTimeout(timer); }
}

/** Asks Retell to place one call-back. The idempotency key makes a retried request place the call once. */
export async function placeRetellCall(cb: Callback, business: string, env: CallEnv, fetchImpl: Fetch, orgId: string):
  Promise<{ ok: true; callId: string } | { ok: false; retry: boolean; error: string }> {
  const from = toE164(envOf(env, 'RETELL_FROM_NUMBER'));
  const agent = envOf(env, 'RETELL_AGENT_ID');
  const body = {
    from_number: from, to_number: cb.phone,
    ...(agent ? { override_agent_id: agent } : {}),
    metadata: { orgId, contactId: cb.contactId, callbackId: cb.id, purpose: 'speed-to-lead' },
    retell_llm_dynamic_variables: { first_name: cb.name.split(' ')[0] || 'there', business_name: business, callback_number: from },
    idempotency_key: `cb-${cb.id}-${cb.tries + 1}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 120),
    honor_internal_dnc: true,
  };
  try {
    const res = await withTimeout(8_000, (signal) => fetchImpl(`${RETELL_API}/v2/create-phone-call`, {
      method: 'POST', signal, headers: { authorization: `Bearer ${envOf(env, 'RETELL_API_KEY')}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
    const data = (await res.json().catch(() => ({}))) as { call_id?: string; message?: string; error_message?: string };
    if (res.ok && data.call_id) return { ok: true, callId: String(data.call_id).slice(0, 80) };
    const why = String(data.message ?? data.error_message ?? '').slice(0, 160);
    return { ok: false, retry: res.status === 429 || res.status >= 500, error: `Retell said ${res.status}${why ? `: ${why}` : ''}` };
  } catch (e) {
    return { ok: false, retry: true, error: e instanceof Error && e.name === 'AbortError' ? 'Retell did not answer in time' : 'Could not reach Retell' };
  }
}

export interface RetellCall {
  call_status?: string; disconnection_reason?: string; duration_ms?: number; transcript?: string;
  call_analysis?: { call_summary?: string; user_sentiment?: string; call_successful?: boolean; in_voicemail?: boolean; custom_analysis_data?: Record<string, unknown> };
}

export async function getRetellCall(callId: string, env: CallEnv, fetchImpl: Fetch): Promise<RetellCall | null> {
  try {
    const res = await withTimeout(8_000, (signal) => fetchImpl(`${RETELL_API}/v2/get-call/${encodeURIComponent(callId)}`, {
      signal, headers: { authorization: `Bearer ${envOf(env, 'RETELL_API_KEY')}` },
    }));
    return res.ok ? ((await res.json()) as RetellCall) : null;
  } catch {
    return null;
  }
}

const NO_ANSWER = new Set(['dial_no_answer', 'dial_busy', 'voicemail_reached', 'user_declined', 'ivr_reached', 'marked_as_spam']);
const FAILED = new Set(['dial_failed', 'invalid_destination', 'no_valid_payment', 'credit_exhausted', 'budget_reached', 'concurrency_limit_reached', 'no_concurrency_fallback',
  'telephony_provider_permission_denied', 'telephony_provider_unavailable', 'sip_routing_error', 'network_blocked', 'scam_detected', 'registered_call_timeout', 'manual_stopped']);
/** The line the AI says when someone opts out (from the plan's call opening), as a safety net beside Retell's own flag. */
const OPT_OUT_LINE = /you won['’]t get (any )?more calls from us/i;

/** What a finished Retell call means for the call-back: still going, spoke, nobody answered, said stop, or failed. */
export function classifyCall(c: RetellCall): 'pending' | 'answered' | 'no-answer' | 'opt-out' | 'failed' {
  const status = c.call_status ?? '';
  if (status === 'registered' || status === 'ongoing' || !status) return 'pending';
  const reason = c.disconnection_reason ?? '';
  const custom = c.call_analysis?.custom_analysis_data ?? {};
  if (reason === 'user_requested_dnc' || custom.opt_out === true || custom.opt_out === 'true' || OPT_OUT_LINE.test(c.transcript ?? '')) return 'opt-out';
  if (NO_ANSWER.has(reason) || c.call_analysis?.in_voicemail) return 'no-answer';
  if (status === 'not_connected' || status === 'error' || reason.startsWith('error_') || FAILED.has(reason)) return 'failed';
  return 'answered';
}

// ---------- call-backs ----------

/** Up to 3 tries: now, then at least a day later, then at least 3 days after the first, each moved into calling hours. */
export const RETRY_AFTER_MS = [24 * 3_600_000, 72 * 3_600_000];
const MAX_API_ERRORS = 3;
/** A call Retell still shows as running after this long is treated as failed. */
const STUCK_MS = 2 * 3_600_000;

const writeCallback = (store: Store, orgId: string, cb: Callback, by: string, summary: string) =>
  store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: CALLBACK_EVENT, taskId: null, detail: { callback: cb, summary } });

const bump = (cb: Callback, patch: Partial<Callback>, now: Date): Callback => ({ ...cb, ...patch, rev: cb.rev + 1, updatedAt: now.toISOString() });

/** Why an AI call can't go out to this lead, or '' when it can. */
export function holdReason(state: CallsState, cb: Pick<Callback, 'phone' | 'country'>, env: CallEnv): string {
  if (!state.settings.aiCallback) return 'AI call-backs are switched off';
  if (!isUsNumber(cb.phone)) return 'Not a US phone number';
  if (cb.country && cb.country !== 'US') return 'They filled in the form from outside the US';
  if (onDnc(state, cb.phone)) return 'On the do-not-call list';
  if (!retellSetup(env).ready) return 'Retell is not connected yet';
  return '';
}

/** A new call-back for a lead who just ticked the box: queued for the next calling time, or held with the reason. */
export function planCallback(state: CallsState, lead: { contactId: string; name: string; phone: string; tz: string; country: string; consentId: string }, env: CallEnv, now: Date): Callback {
  const phone = toE164(lead.phone);
  const tz = isUsZone(lead.tz) ? lead.tz : '';
  const base: Callback = {
    id: newId(), rev: 0, contactId: lead.contactId, name: lead.name.slice(0, 120), phone, tz, country: lead.country.slice(0, 4).toUpperCase(), consentId: lead.consentId,
    status: 'queued', dueAt: nextCallingTime(now, tz).toISOString(), tries: 0, apiErrors: 0, callId: '', firstTryAt: '', reason: '', outcome: '',
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
  const held = holdReason(state, base, env);
  return held ? { ...base, status: 'held', reason: held } : base;
}

export interface CallDeps { env: CallEnv; fetchImpl: Fetch; now: Date; business: string }

/** Places the call now (the caller checked it is due). Records the try or the problem; returns the new record. */
async function dial(store: Store, orgId: string, state: CallsState, cb: Callback, d: CallDeps): Promise<Callback> {
  const held = holdReason(state, cb, d.env);
  if (held) {
    const next = bump(cb, { status: 'held', reason: held }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back held for ${cb.name}: ${held}`);
    return next;
  }
  if (!inCallingHours(d.now, cb.tz)) {
    const next = bump(cb, { status: cb.status === 'retry' ? 'retry' : 'queued', dueAt: nextCallingTime(d.now, cb.tz).toISOString() }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back for ${cb.name} moved into calling hours`);
    return next;
  }
  const r = await placeRetellCall(cb, d.business, d.env, d.fetchImpl, orgId);
  if (r.ok) {
    const next = bump(cb, { status: 'calling', callId: r.callId, tries: cb.tries + 1, firstTryAt: cb.firstTryAt || d.now.toISOString(), reason: '', dueAt: d.now.toISOString() }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back placed to ${cb.name} (try ${next.tries})`);
    return next;
  }
  const errors = cb.apiErrors + 1;
  const next = r.retry && errors < MAX_API_ERRORS
    ? bump(cb, { apiErrors: errors, reason: r.error, dueAt: new Date(d.now.getTime() + 15 * 60_000).toISOString() }, d.now)
    : bump(cb, { apiErrors: errors, status: 'failed', reason: r.error }, d.now);
  await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back to ${cb.name} ${next.status === 'failed' ? 'failed' : 'will retry'}: ${r.error}`);
  return next;
}

const touch = (store: Store, orgId: string, contactId: string, name: string, note: string, kind: 'call' | 'note', by: string) =>
  store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: kind === 'call' ? 'crm.touch' : 'crm.note', taskId: null, detail: {
    contactId, kind, note: note.slice(0, 500), summary: `${kind === 'call' ? 'Touched base with' : 'Note on'} ${name}`,
  } });

/** Reads a placed call's result from Retell and acts on it: log it, flag a stop, schedule the next try or hand it over. */
async function settle(store: Store, orgId: string, cb: Callback, d: CallDeps): Promise<Callback> {
  const call = await getRetellCall(cb.callId, d.env, d.fetchImpl);
  const placedAt = Date.parse(cb.updatedAt);
  if (!call) {
    if (d.now.getTime() - placedAt < STUCK_MS) return cb;
    const next = bump(cb, { status: 'failed', reason: 'Could not read the call from Retell' }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back to ${cb.name}: no result from Retell`);
    return next;
  }
  const kind = classifyCall(call);
  if (kind === 'pending') {
    if (d.now.getTime() - placedAt < STUCK_MS) return cb;
    const next = bump(cb, { status: 'failed', reason: 'Retell still shows the call as running' }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back to ${cb.name} looks stuck`);
    return next;
  }
  const secs = Math.round((call.duration_ms ?? 0) / 1000);
  const summary = String(call.call_analysis?.call_summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (kind === 'opt-out') {
    await setDnc(store, orgId, cb.phone, true, 'Said stop on the AI call-back', 'AI call', CALLS_ACTOR);
    await touch(store, orgId, cb.contactId, cb.name, `AI call-back (${secs}s): asked not to be called again, so the number is on the do-not-call list.${summary ? ` ${summary}` : ''}`, 'call', CALLS_ACTOR);
    const next = bump(cb, { status: 'done', outcome: 'Asked not to be called again' }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `${cb.name} opted out on the AI call-back`);
    return next;
  }
  if (kind === 'answered') {
    await touch(store, orgId, cb.contactId, cb.name, `AI call-back (${secs}s, Retell ${cb.callId}).${summary ? ` ${summary}` : ''}`, 'call', CALLS_ACTOR);
    const next = bump(cb, { status: 'done', outcome: summary || 'Spoke with the AI' }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back reached ${cb.name}`);
    return next;
  }
  if (kind === 'no-answer') {
    const wait = RETRY_AFTER_MS[cb.tries - 1];
    if (wait !== undefined) {
      const first = Date.parse(cb.firstTryAt || cb.updatedAt);
      const due = nextCallingTime(new Date(Math.max(first + wait, d.now.getTime())), cb.tz);
      const next = bump(cb, { status: 'retry', dueAt: due.toISOString(), reason: '', outcome: `No answer (${call.disconnection_reason ?? 'not connected'})` }, d.now);
      await writeCallback(store, orgId, next, CALLS_ACTOR, `No answer from ${cb.name}; AI tries again later`);
      return next;
    }
    await touch(store, orgId, cb.contactId, cb.name, `The AI tried ${cb.tries} times over 3 days and nobody answered. Call them yourself.`, 'note', CALLS_ACTOR);
    const next = bump(cb, { status: 'handoff', outcome: `No answer after ${cb.tries} tries: handed to a person` }, d.now);
    await writeCallback(store, orgId, next, CALLS_ACTOR, `AI could not reach ${cb.name}; handed to a person`);
    return next;
  }
  const next = bump(cb, { status: 'failed', reason: `Call did not connect (${call.disconnection_reason ?? call.call_status})` }, d.now);
  await writeCallback(store, orgId, next, CALLS_ACTOR, `AI call-back to ${cb.name} did not connect`);
  return next;
}

/**
 * Logs the consent of a lead who ticked the box, and, where AI call-backs are on (and opts.call isn't false, as for a funnel
 * entry that didn't qualify), queues the call and places it at once when it is calling hours. The form's thank-you page doesn't wait on the result: a failed call is recorded, never shown to them.
 */
export async function recordConsent(
  store: Store, orgId: string, state: CallsState,
  c: { contactId: string; name: string; phone: string; form: string; page: string; text: string; ip: string; ua: string; tz: string; country: string },
  d: CallDeps, opts: { call?: boolean } = {},
): Promise<{ consent: ConsentRecord; callback: Callback | null }> {
  const consent: ConsentRecord = {
    id: newId(), at: d.now.toISOString(), contactId: c.contactId, name: c.name.slice(0, 120), phone: toE164(c.phone), form: c.form, page: c.page.slice(0, 300),
    text: c.text.slice(0, 2000), version: CONSENT_VERSION, ip: c.ip.slice(0, 64), ua: c.ua.slice(0, 400), tz: c.tz.slice(0, 64), country: c.country.slice(0, 4).toUpperCase(),
  };
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: CALLS_ACTOR, action: CONSENT_EVENT, taskId: null, detail: { ...consent, summary: `Call consent from ${consent.name} on the ${c.form}` } });
  if (!state.settings.aiCallback || !consent.phone || opts.call === false) return { consent, callback: null };
  // Ticking the box again is a fresh consent; it lifts an old stop only when the owner takes the number off the list.
  const open = state.callbacks.find((x) => x.phone === consent.phone && ['queued', 'retry', 'calling'].includes(x.status));
  if (open) return { consent, callback: open };
  let cb = planCallback(state, { contactId: c.contactId, name: c.name, phone: consent.phone, tz: c.tz, country: c.country, consentId: consent.id }, d.env, d.now);
  await writeCallback(store, orgId, cb, CALLS_ACTOR, cb.status === 'held' ? `AI call-back held for ${cb.name}: ${cb.reason}` : `AI call-back queued for ${cb.name}`);
  if (cb.status === 'queued' && Date.parse(cb.dueAt) <= d.now.getTime()) cb = await dial(store, orgId, state, cb, d);
  return { consent, callback: cb };
}

/** One pass for one business: settle calls in progress, then place the ones that are due. Returns what happened. */
export async function runCallbacks(store: Store, orgId: string, d: CallDeps, opts: { limit?: number } = {}): Promise<{ placed: number; settled: number; held: number }> {
  const state = await loadCalls(store, orgId);
  const out = { placed: 0, settled: 0, held: 0 };
  if (!state.callbacks.some((c) => ['calling', 'queued', 'retry'].includes(c.status))) return out;
  for (const cb of state.callbacks.filter((c) => c.status === 'calling').slice(0, opts.limit ?? 20)) {
    if ((await settle(store, orgId, cb, d)).status !== 'calling') out.settled++;
  }
  const fresh = await loadCalls(store, orgId);
  const due = fresh.callbacks.filter((c) => (c.status === 'queued' || c.status === 'retry') && Date.parse(c.dueAt) <= d.now.getTime()).reverse();
  for (const cb of due.slice(0, opts.limit ?? 20)) {
    const next = await dial(store, orgId, fresh, cb, d);
    if (next.status === 'calling') out.placed++;
    if (next.status === 'held') out.held++;
  }
  return out;
}

/** The scheduler's pass over every business that has a call-back waiting or in progress, inside a time budget. */
export async function runAllCallbacks(store: Store, orgIds: string[], env: CallEnv, fetchImpl: Fetch, businessName: (orgId: string) => Promise<string>, budgetMs = 60_000):
  Promise<{ placed: number; settled: number; held: number }> {
  const started = Date.now();
  const total = { placed: 0, settled: 0, held: 0 };
  for (const orgId of orgIds) {
    if (Date.now() - started > budgetMs) break;
    try {
      const state = await loadCalls(store, orgId);
      if (!state.callbacks.some((c) => ['calling', 'queued', 'retry'].includes(c.status))) continue;
      const r = await runCallbacks(store, orgId, { env, fetchImpl, now: new Date(), business: await businessName(orgId) });
      total.placed += r.placed; total.settled += r.settled; total.held += r.held;
    } catch (e) {
      console.error('call-backs failed', orgId, e);
    }
  }
  return total;
}

/** The owner's buttons on one call-back: call now (still inside every rule above), or cancel it. */
export async function changeCallback(store: Store, orgId: string, id: string, change: 'now' | 'cancel', by: string, d: CallDeps): Promise<Callback> {
  const state = await loadCalls(store, orgId);
  const cb = state.callbacks.find((c) => c.id === id);
  if (!cb) throw new CallsError('That call-back is not in the list');
  if (change === 'cancel') {
    if (['done', 'cancelled'].includes(cb.status)) return cb;
    const next = bump(cb, { status: 'cancelled', reason: `Cancelled by ${by}` }, d.now);
    await writeCallback(store, orgId, next, by, `AI call-back to ${cb.name} cancelled`);
    return next;
  }
  if (cb.status === 'calling') throw new CallsError('The AI is calling them now.');
  if (cb.status === 'done') throw new CallsError('The AI already spoke with them.');
  if (cb.status === 'handoff') throw new CallsError(`The AI already tried ${cb.tries} times, so this one is for a person to call.`);
  const held = holdReason(state, cb, d.env);
  if (held) throw new CallsError(`The AI can't call them: ${held.toLowerCase()}.`);
  if (!inCallingHours(d.now, cb.tz)) throw new CallsError(`It is outside calling hours for them. The next calling time is ${nextCallingTime(d.now, cb.tz).toISOString().slice(0, 16).replace('T', ' ')} UTC.`);
  const ready = bump(cb, { status: cb.tries ? 'retry' : 'queued', reason: '', apiErrors: 0, dueAt: d.now.toISOString() }, d.now);
  return dial(store, orgId, state, ready, d);
}

// ---------- JustCall ----------

export type ExportWhich = 'outreach' | 'open';

const csvCell = (v: unknown) => {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  // A phone number in E.164 starts with + but is only digits, which a spreadsheet reads as a number, never a formula.
  if (/^\+\d{8,15}$/.test(s)) return s;
  return /^[=+\-@\t]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * The CSV for a JustCall Sales Dialer campaign: deals ready for outreach (or all open deals) with a US phone and no
 * do-not-call flag. Phone numbers carry the country code, as JustCall's import asks. The last column is the deal's id.
 */
export function justcallCsv(state: CallsState, crm: Pick<CrmState, 'contacts'>, which: ExportWhich, now = Date.now()):
  { csv: string; count: number; skipped: { dnc: number; noPhone: number; notUs: number } } {
  const skipped = { dnc: 0, noPhone: 0, notUs: 0 };
  const rows: string[][] = [];
  const pick = (c: Contact) => which === 'outreach' ? flowStageOf(c, now) === 'outreach' : !['won', 'lost'].includes(c.stage);
  for (const c of crm.contacts.filter(pick)) {
    const phone = toE164(c.phone);
    if (!phone) { skipped.noPhone++; continue; }
    if (!isUsNumber(phone)) { skipped.notUs++; continue; }
    if (onDnc(state, phone)) { skipped.dnc++; continue; }
    const [first, ...rest] = (c.name || '').split(' ');
    rows.push([first ?? '', rest.join(' '), phone, c.email, c.company, c.city ?? '', c.niche ?? '', c.nextStep, c.id]);
  }
  const head = ['First Name', 'Last Name', 'Phone Number', 'Email', 'Company', 'City', 'Niche', 'Next step', 'SIXXAB deal id'];
  return { csv: [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n', count: rows.length, skipped };
}

export async function recordExport(store: Store, orgId: string, count: number, which: ExportWhich, by: string): Promise<void> {
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action: EXPORT_EVENT, taskId: null, detail: {
    count, which, summary: `JustCall list exported: ${count} deal${count === 1 ? '' : 's'} (${which === 'outreach' ? 'ready for outreach' : 'all open deals'})`,
  } });
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** The per-business token in the JustCall webhook address, so the address alone can't be guessed. */
export async function justcallToken(secret: string, orgId: string): Promise<string> {
  return (await hmacHex(secret, `justcall-webhook:${orgId}`)).slice(0, 32);
}

/**
 * JustCall's v1 webhook signature: HMAC-SHA256 with the API secret over "secret|encoded webhook_url|type|timestamp", in hex.
 * The signature doesn't cover the call data, so the webhook only logs calls and adds stops; it never removes a stop.
 */
export async function justcallSignatureOk(body: { webhook_url?: unknown; type?: unknown }, headers: Headers, secret: string, now = Date.now()): Promise<boolean> {
  const sig = (headers.get('x-justcall-signature') ?? '').trim().toLowerCase();
  const ts = (headers.get('x-justcall-request-timestamp') ?? '').trim();
  if (!secret || !sig || !ts) return false;
  const when = Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(ts) ? `${ts.replace(' ', 'T')}Z` : ts);
  if (Number.isFinite(when) && Math.abs(now - when) > 48 * 3_600_000) return false;
  const want = await hmacHex(secret, `${secret}|${encodeURIComponent(String(body.webhook_url ?? ''))}|${String(body.type ?? '')}|${ts}`);
  return sameText(sig, want);
}

const DNC_DISPOSITION = /do\s*not\s*call|\bdnc\b|opt[\s-]*out|remove (me|from)|stop calling/i;
const pick = (o: unknown, path: string[]): unknown => path.reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);
const first = (o: unknown, paths: string[][]): string => {
  for (const p of paths) { const v = pick(o, p); if (v !== undefined && v !== null && String(v).trim()) return String(v).trim(); }
  return '';
};
const last10 = (s: string) => s.replace(/\D/g, '').slice(-10);

/**
 * One JustCall call event (call.completed, sd.call_completed and the like): logs the call on the deal with that phone number
 * and puts the number on the do-not-call list when the agent marked it so. The same event twice is logged once.
 */
export async function receiveJustCall(store: Store, orgId: string, state: CallsState, crm: Pick<CrmState, 'contacts'>, body: Record<string, unknown>):
  Promise<{ ok: true; logged: boolean; matched: boolean; dnc: boolean; duplicate: boolean }> {
  const type = String(body.type ?? '').slice(0, 60);
  const data = (body.data ?? {}) as Record<string, unknown>;
  const callId = first(data, [['call_id'], ['id'], ['call_sid']]);
  const key = String(body.request_id ?? '').slice(0, 80) || `${type}:${callId}`;
  if (state.justcallSeen.includes(key)) return { ok: true, logged: false, matched: false, dnc: false, duplicate: true };
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: 'JustCall', action: JUSTCALL_EVENT, taskId: null, detail: { key, type, summary: `JustCall event ${type}` } });
  if (!/call/i.test(type)) return { ok: true, logged: false, matched: false, dnc: false, duplicate: false };
  const number = first(data, [['contact_number'], ['customer_number'], ['to'], ['contact', 'number'], ['contact_phone']]);
  const phone = toE164(number);
  const disposition = first(data, [['call_info', 'disposition'], ['disposition'], ['call_disposition']]);
  const flagged = DNC_DISPOSITION.test(disposition);
  if (flagged && phone) await setDnc(store, orgId, phone, true, `JustCall disposition: ${disposition.slice(0, 80)}`, 'JustCall agent', 'JustCall');
  const c = phone ? crm.contacts.find((x) => last10(x.phone).length === 10 && last10(x.phone) === last10(phone)) : undefined;
  if (!c) return { ok: true, logged: false, matched: false, dnc: flagged && !!phone, duplicate: false };
  const agent = first(data, [['agent_name'], ['agent', 'name'], ['agent_email']]);
  const direction = first(data, [['call_info', 'direction'], ['direction'], ['call_info', 'type']]);
  const length = first(data, [['call_duration', 'friendly_duration'], ['call_info', 'duration'], ['call_duration', 'conversation_time'], ['duration']]);
  const notes = first(data, [['call_info', 'notes'], ['notes']]).replace(/\s+/g, ' ').slice(0, 200);
  const recording = first(data, [['call_info', 'recording'], ['recording_url'], ['recording']]);
  const note = [
    `JustCall ${direction ? `${direction.toLowerCase()} ` : ''}call${agent ? ` by ${agent}` : ''}${length ? ` (${length})` : ''}${disposition ? `: ${disposition}` : ''}.`,
    notes, flagged ? 'Marked do not call: the number is on the do-not-call list.' : '', /^https:\/\//.test(recording) ? `Recording: ${recording.slice(0, 200)}` : '',
  ].filter(Boolean).join(' ');
  await touch(store, orgId, c.id, c.name, note, 'call', 'JustCall');
  return { ok: true, logged: true, matched: true, dnc: flagged, duplicate: false };
}
