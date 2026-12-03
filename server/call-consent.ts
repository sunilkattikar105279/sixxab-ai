// The AI-call consent box on the public lead form and booking funnel, and the request details its log keeps.
// The box is optional and unticked, sits apart from the required "may contact me" box, and shows only when the business
// switched it on in the CRM's Calling section. A tick is saved with the exact words, the page, the IP address, the browser
// and the time zone and country Vercel reads from the IP address (x-vercel-ip-timezone, x-vercel-ip-country).
import { consentBoxFor, loadCalls, recordConsent, toE164, type CallEnv, type CallsState } from '../core/calls.js';
import type { Store } from '../core/store.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export const AI_CONSENT_FIELD = 'ai_consent';

/** The box, or '' when the business hasn't switched it on. */
export function consentBoxHtml(text: string | null, ticked: boolean): string {
  if (!text) return '';
  return `<label class="check"><input type="checkbox" name="${AI_CONSENT_FIELD}" value="yes"${ticked ? ' checked' : ''}> <span>${esc(text)} <span class="muted">(Optional.)</span></span></label>`;
}

export function requestMeta(request: Request): { ip: string; ua: string; tz: string; country: string } {
  const h = request.headers;
  const decode = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };
  return {
    ip: (h.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 64) || (h.get('x-real-ip') ?? '').slice(0, 64),
    ua: (h.get('user-agent') ?? '').slice(0, 400),
    tz: decode(h.get('x-vercel-ip-timezone') ?? '').replace(/[^A-Za-z0-9_/+-]/g, '').slice(0, 64),
    country: (h.get('x-vercel-ip-country') ?? '').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase(),
  };
}

export interface ConsentBox { calls: CallsState | null; text: string | null }

export async function loadConsentBox(s: Store, orgId: string, business: string): Promise<ConsentBox> {
  const calls = await loadCalls(s, orgId).catch((e) => { console.error('calling settings', e); return null; });
  return { calls, text: calls ? consentBoxFor(calls, business) : null };
}

/** The problem with a ticked box, or '' when it is fine: the box speaks of "the phone number above". */
export function consentProblem(box: ConsentBox, ticked: boolean, phone: string): string {
  if (!box.text || !ticked) return '';
  return toE164(phone) ? '' : 'Please add your phone number so they can call you, or untick the call box.';
}

/**
 * Saves a tick (and, where AI call-backs are on, queues the call). A problem here never stops the thank-you page: the
 * enquiry is already in the CRM, so it is logged for the owner instead.
 */
export async function saveConsent(
  s: Store, orgId: string, box: ConsentBox, request: Request,
  lead: { contactId: string; name: string; phone: string; form: string; page: string; business: string; call?: boolean },
  d: { env?: CallEnv; fetchImpl?: typeof fetch; now?: number },
): Promise<void> {
  if (!box.text || !box.calls) return;
  try {
    await recordConsent(s, orgId, box.calls, { ...lead, text: box.text, ...requestMeta(request) }, {
      env: (d.env ?? process.env) as CallEnv, fetchImpl: d.fetchImpl ?? fetch, now: new Date(d.now ?? Date.now()), business: lead.business,
    }, { call: lead.call });
  } catch (e) {
    console.error('call consent', orgId, e);
  }
}
