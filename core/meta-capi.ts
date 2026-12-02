// The Meta feedback loop: tells Meta's ad delivery which leads were worth having, through the Conversions API.
// Only qualified prospects are ever sent: a qualified lead (Lead), the call they booked (Schedule) and the revenue when the
// deal closes (Purchase). Leads the funnel filtered out are never sent, so Meta learns to find more people like the ones who
// qualify, book and buy, not more form-fillers.
// Off until META_PIXEL_ID and META_CAPI_TOKEN are set in Vercel; it then sends for the business marked as SIXXAB's own
// ("home") only. A healthcare business never sends anything, whatever is set. Each event goes once (a stable event_id lets
// Meta drop repeats); events older than Meta's 7-day window are recorded as skipped; a failing event stops after 3 tries.
// Personal details are SHA-256 hashed before they leave, as Meta requires; the click id, browser and address are not hashed.
import { newId, nowIso, type Store } from './store.js';
import type { Contact, CrmState } from './crm.js';
import {
  MAX_SIGNAL_FAILURES, SIGNAL_MAX_AGE_MS, isQualified, sha256Hex,
  type ApptState, type Qualification, type SignalEvent,
} from './appointments.js';

export const META_ACTOR = 'Meta feedback loop';
export const META_DEFAULT_VERSION = 'v25.0';
export const META_TIMEOUT_MS = 6_000;
const BATCH = 50;

export interface MetaConfig { pixelId: string; token: string; testCode: string; version: string }

/** The Meta settings from the environment, or null until the pixel id and the access token are both set. */
export function metaConfig(env: Record<string, string | undefined>): MetaConfig | null {
  const pixelId = (env.META_PIXEL_ID ?? '').trim();
  const token = (env.META_CAPI_TOKEN ?? '').trim();
  if (!/^\d{5,20}$/.test(pixelId) || token.length < 20 || /\s/.test(token)) return null;
  const version = (env.META_API_VERSION ?? '').trim();
  const testCode = (env.META_TEST_EVENT_CODE ?? '').trim();
  return { pixelId, token, version: /^v\d{1,3}\.\d$/.test(version) ? version : META_DEFAULT_VERSION, testCode: /^TEST\w{1,40}$/.test(testCode) ? testCode : '' };
}

/** What the CRM tab shows about the loop: never the token itself. */
export function metaStatus(env: Record<string, string | undefined>): { ready: boolean; pixelSet: boolean; tokenSet: boolean; testing: boolean } {
  const cfg = metaConfig(env);
  return { ready: Boolean(cfg), pixelSet: /^\d{5,20}$/.test((env.META_PIXEL_ID ?? '').trim()), tokenSet: Boolean((env.META_CAPI_TOKEN ?? '').trim()), testing: Boolean(cfg?.testCode) };
}

export interface PendingSignal {
  contactId: string; event: SignalEvent; eventTime: number; eventId: string;
  value: number | null; currency: string; qual: Qualification | null; viaFunnel: boolean;
}

const key = (contactId: string, event: SignalEvent) => `${contactId}:${event}`;

/**
 * The events Meta should hear about now: for each qualified contact, the first qualification (Lead), the first booking
 * (Schedule) and the win with its value (Purchase), each once. Contacts the funnel filtered out never appear here.
 */
export function pendingSignals(state: ApptState, crm: Pick<CrmState, 'contacts'>): PendingSignal[] {
  const done = new Set<string>();
  const failures = new Map<string, number>();
  for (const s of state.signals) {
    const k = key(s.contactId, s.event);
    if (s.status === 'failed') failures.set(k, (failures.get(k) ?? 0) + 1);
    else done.add(k);
  }
  const out: PendingSignal[] = [];
  const add = (p: PendingSignal) => {
    const k = key(p.contactId, p.event);
    if (done.has(k) || (failures.get(k) ?? 0) >= MAX_SIGNAL_FAILURES || !Number.isFinite(p.eventTime)) return;
    out.push(p);
  };
  const byId = new Map(crm.contacts.map((c) => [c.id, c]));
  for (const c of byId.values()) {
    if (!isQualified(state, c.id)) continue;
    const quals = state.quals.filter((q) => q.contactId === c.id);
    const firstQualified = quals.find((q) => q.qualified) ?? null;
    // The richest record for matching: the funnel visit (click id, browser) beats an owner's mark, which may carry a Meta lead id.
    const match = quals.find((q) => q.fbc || q.ua) ?? quals.find((q) => q.metaLeadId) ?? firstQualified;
    const merged = match && firstQualified ? { ...match, metaLeadId: match.metaLeadId || quals.find((q) => q.metaLeadId)?.metaLeadId || '' } : match;
    if (firstQualified) add({ contactId: c.id, event: 'Lead', eventTime: Date.parse(firstQualified.at), eventId: key(c.id, 'Lead'), value: null, currency: '', qual: merged, viaFunnel: Boolean(firstQualified.ua) });
    const firstBooking = state.appts.find((a) => a.contactId === c.id);
    if (firstBooking) add({ contactId: c.id, event: 'Schedule', eventTime: Date.parse(firstBooking.bookedAt), eventId: key(c.id, 'Schedule'), value: null, currency: '', qual: merged, viaFunnel: firstBooking.via === 'funnel' });
    if (c.stage === 'won') {
      const value = c.value > 0 ? c.value : state.funnel?.dealValue ?? 0;
      add({ contactId: c.id, event: 'Purchase', eventTime: Date.parse(c.customer?.wonAt ?? c.updatedAt), eventId: key(c.id, 'Purchase'), value, currency: state.funnel?.currency ?? 'USD', qual: merged, viaFunnel: false });
    }
  }
  return out.sort((a, b) => a.eventTime - b.eventTime);
}

const norm = {
  email: (s: string) => s.trim().toLowerCase(),
  phone: (s: string) => s.replace(/\D/g, '').replace(/^0+/, ''),
  name: (s: string) => s.trim().toLowerCase().replace(/[^\p{L}]/gu, ''),
};

/** One event in the shape the Conversions API takes. Personal details are hashed here. */
export async function buildEvent(p: PendingSignal, c: Pick<Contact, 'id' | 'name' | 'email' | 'phone'>): Promise<Record<string, unknown> | null> {
  const user: Record<string, unknown> = {};
  const q = p.qual;
  const leadId = q?.metaLeadId && /^\d{15,17}$/.test(q.metaLeadId) ? q.metaLeadId : '';
  if (c.email && /@/.test(c.email)) user.em = [await sha256Hex(norm.email(c.email))];
  const phone = norm.phone(c.phone || '');
  if (phone.length >= 7) user.ph = [await sha256Hex(phone)];
  const [first, ...rest] = c.name.split(/\s+/).filter(Boolean);
  if (first && (user.em || user.ph)) user.fn = [await sha256Hex(norm.name(first))];
  if (rest.length && (user.em || user.ph)) user.ln = [await sha256Hex(norm.name(rest[rest.length - 1]))];
  // Meta wants the lead id as a number; it can be longer than a JavaScript number holds, so it is written as digits in metaBody.
  if (leadId) user.lead_id = leadId;
  if (q?.fbc) user.fbc = q.fbc;
  if (!user.em && !user.ph && !leadId && !user.fbc) return null;
  user.external_id = [await sha256Hex(c.id)];
  // An event the prospect did on the funnel page goes as a website event with their browser and address; everything else
  // (a booking the owner logged, a deal closed in the CRM, a lead from a Meta instant form) goes as a CRM event.
  const website = p.viaFunnel && Boolean(q?.ua) && !leadId;
  if (website) {
    user.client_user_agent = q!.ua;
    if (q!.ip) user.client_ip_address = q!.ip;
  }
  const custom: Record<string, unknown> = website ? {} : { event_source: 'crm', lead_event_source: 'SIXXAB AI CRM' };
  if (p.event === 'Purchase') { custom.value = Math.round((p.value ?? 0) * 100) / 100; custom.currency = p.currency || 'USD'; }
  return {
    event_name: p.event,
    event_time: Math.floor(p.eventTime / 1000),
    event_id: p.eventId,
    action_source: website ? 'website' : 'system_generated',
    ...(website && q?.sourceUrl ? { event_source_url: q.sourceUrl } : {}),
    user_data: user,
    ...(Object.keys(custom).length ? { custom_data: custom } : {}),
  };
}

/** The request body; lead ids go as bare digits (JSON numbers) without passing through a JavaScript number. */
export function metaBody(events: Record<string, unknown>[], cfg: Pick<MetaConfig, 'token' | 'testCode'>): string {
  return JSON.stringify({ data: events, access_token: cfg.token, ...(cfg.testCode ? { test_event_code: cfg.testCode } : {}) })
    .replace(/"lead_id":"(\d{15,17})"/g, '"lead_id":$1');
}

export interface FlushResult { ready: boolean; sent: number; skipped: number; failed: number; detail: string }

const signal = (store: Store, orgId: string, p: PendingSignal, status: 'sent' | 'failed' | 'skipped', detail: string) =>
  store.audit({ id: newId(), orgId, at: nowIso(), actor: META_ACTOR, action: 'appt.signal', taskId: null, detail: {
    contactId: p.contactId, event: p.event, status, detail: detail.slice(0, 300),
    summary: `${p.event} ${status === 'sent' ? 'sent to Meta' : status === 'skipped' ? 'not sent to Meta' : 'failed to reach Meta'}`,
  } });

/** Meta's error message without anything that could echo the token back. */
function metaError(status: number, body: string, token: string): string {
  let msg = '';
  try { msg = String((JSON.parse(body) as { error?: { message?: unknown } }).error?.message ?? ''); } catch { /* not JSON */ }
  return `Meta ${status}: ${(msg || body).split(token).join('[token]').slice(0, 200)}`;
}

/**
 * Sends Meta whatever is due for one business. Does nothing unless the loop is set up, the business is SIXXAB's own and
 * it is not a healthcare business. Never throws: a Meta outage must not break a booking or the daily run.
 */
export async function flushSignals(
  store: Store, orgId: string, state: ApptState, crm: Pick<CrmState, 'contacts'>, cfg: MetaConfig | null,
  opts: { healthcare: boolean; now?: Date; fetchImpl?: typeof fetch; limit?: number },
): Promise<FlushResult> {
  const r: FlushResult = { ready: Boolean(cfg), sent: 0, skipped: 0, failed: 0, detail: '' };
  if (opts.healthcare) return { ...r, ready: false, detail: 'Healthcare businesses never send lead data to Meta' };
  if (!cfg) return { ...r, detail: 'Add META_PIXEL_ID and META_CAPI_TOKEN in Vercel to switch the Meta feedback loop on' };
  if (!state.home) return { ...r, ready: false, detail: 'Only the business marked as SIXXAB\'s own uses SIXXAB\'s Meta pixel' };
  const now = (opts.now ?? new Date()).getTime();
  const byId = new Map(crm.contacts.map((c) => [c.id, c]));
  const due: { p: PendingSignal; event: Record<string, unknown> }[] = [];
  try {
    for (const p of pendingSignals(state, crm).slice(0, opts.limit ?? 200)) {
      const c = byId.get(p.contactId);
      if (!c) continue;
      if (now - p.eventTime > SIGNAL_MAX_AGE_MS) { await signal(store, orgId, p, 'skipped', 'Older than the 7 days Meta accepts'); r.skipped++; continue; }
      const event = await buildEvent(p, c);
      if (!event) { await signal(store, orgId, p, 'skipped', 'No email, phone, Meta lead id or ad click to match on'); r.skipped++; continue; }
      due.push({ p, event });
    }
    const fetchImpl = opts.fetchImpl ?? fetch;
    for (let i = 0; i < due.length; i += BATCH) {
      const batch = due.slice(i, i + BATCH);
      let detail = '';
      let ok = false;
      try {
        const res = await fetchImpl(`https://graph.facebook.com/${cfg.version}/${cfg.pixelId}/events`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: metaBody(batch.map((b) => b.event), cfg),
          signal: AbortSignal.timeout(META_TIMEOUT_MS),
        });
        const body = await res.text().catch(() => '');
        ok = res.ok;
        if (ok) {
          let received = '';
          try { received = String((JSON.parse(body) as { events_received?: unknown }).events_received ?? ''); } catch { /* only for the log */ }
          detail = `Meta received ${received || 'the'} event${received === '1' ? '' : 's'}${cfg.testCode ? ' (test events)' : ''}`;
        } else detail = metaError(res.status, body, cfg.token);
      } catch (e) {
        detail = (e instanceof Error ? e.message : String(e)).split(cfg.token).join('[token]');
      }
      for (const b of batch) await signal(store, orgId, b.p, ok ? 'sent' : 'failed', detail);
      if (ok) r.sent += batch.length; else r.failed += batch.length;
      r.detail = detail;
    }
  } catch (e) {
    r.detail = e instanceof Error ? e.message : String(e);
  }
  if (!r.detail) r.detail = 'Nothing new to send';
  return r;
}
