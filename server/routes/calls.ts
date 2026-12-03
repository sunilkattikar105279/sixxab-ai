// Calling for the signed-in business (the CRM's Calling section), and JustCall's webhook.
// GET  /api/calls → settings, what is connected (never the keys), the consent log, the do-not-call list and the AI call-backs.
// POST /api/calls { action: settings | dnc_add | dnc_remove | callback | export | contact_dnc, ... } → the owner's changes.
// POST /api/calls?org=<id>&k=<token> with JustCall's x-justcall-signature → one JustCall call event, logged on the deal.
//   JUSTCALL_API_SECRET signs it; the token in the address is per business; the business must have the JustCall link on.
// AI call-backs and the JustCall link use SIXXAB's own Retell and JustCall accounts, so only an admin switches them on.
import {
  changeCallback, CallsError, justcallCsv, justcallSignatureOk, justcallToken, loadCalls, maskPhone, nextCallingTime, receiveJustCall,
  recordExport, retellSetup, saveSettings, setDnc, toE164, consentText, CONSENT_VERSION, HOUSE_HOURS, type CallEnv, type CallSettings, type ExportWhich,
} from '../../core/calls.js';
import { loadCrm } from '../../core/crm.js';
import { isAdmin } from '../../core/automation.js';
import { loadBusinessProfile } from '../../core/profile.js';
import type { Store } from '../../core/store.js';
import { handle, HttpError, json, readJson, requireUser, store as platformStore } from '../context.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const secretOf = (env: CallEnv) => (env.JUSTCALL_API_SECRET ?? '').trim();

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** The view for the Calling section. Exported with the store and env as parameters so tests can run it on a memory store. */
export async function callsView(s: Store, orgId: string, admin: boolean, env: CallEnv, origin: string, now = new Date()) {
  const [state, profile] = await Promise.all([loadCalls(s, orgId), loadBusinessProfile(s, orgId)]);
  const business = profile?.name?.trim() || 'Your business';
  const secret = secretOf(env);
  const since = now.getTime() - 30 * 86_400_000;
  return {
    admin,
    business,
    settings: state.settings,
    wording: { version: CONSENT_VERSION, preview: consentText(business, { legalName: state.settings.legalName, optOutEmail: state.settings.optOutEmail || '[opt-out email]' }) },
    hours: `Weekdays ${HOUSE_HOURS.start} AM to ${HOUSE_HOURS.end - 12} PM in the lead's time zone, and 8 AM to 9 PM everywhere in the mainland US`,
    retell: retellSetup(env),
    justcall: { secretSet: secret.length >= 8, webhookUrl: admin && secret.length >= 8 ? `${origin}/api/calls?org=${orgId}&k=${await justcallToken(secret, orgId)}` : null },
    scheduler: Boolean((env.CRON_SECRET ?? '').trim()),
    consents: {
      total: state.consents.length,
      last30: state.consents.filter((c) => Date.parse(c.at) >= since).length,
      recent: state.consents.slice(0, 50).map((c) => ({ id: c.id, at: c.at, name: c.name, phone: maskPhone(c.phone), form: c.form, version: c.version, tz: c.tz, country: c.country })),
    },
    dnc: state.dnc.slice(0, 500),
    callbacks: state.callbacks.slice(0, 50).map((c) => ({
      id: c.id, name: c.name, phone: maskPhone(c.phone), status: c.status, dueAt: c.dueAt, tries: c.tries, reason: c.reason, outcome: c.outcome, updatedAt: c.updatedAt, contactId: c.contactId,
      nextWindow: c.status === 'queued' || c.status === 'retry' ? c.dueAt : null,
    })),
    nextWindowCentral: nextCallingTime(now, 'America/Chicago').toISOString(),
    exports: state.exports.slice(0, 10),
  };
}

interface Body { action?: string; settings?: Partial<CallSettings>; phone?: string; reason?: string; id?: string; change?: string; which?: string; contactId?: string; on?: boolean }

/** The owner's changes. Exported for tests. */
export async function callsAction(s: Store, orgId: string, by: string, admin: boolean, b: Body, env: CallEnv, fetchImpl: typeof fetch, now = new Date()): Promise<Record<string, unknown>> {
  try {
    switch (b.action) {
      case 'settings': {
        const x = b.settings ?? {};
        const input: Partial<CallSettings> = {};
        for (const k of ['consentBox', 'aiCallback', 'justcall'] as const) if (typeof x[k] === 'boolean') input[k] = x[k];
        for (const k of ['legalName', 'optOutEmail'] as const) if (typeof x[k] === 'string') input[k] = x[k];
        return { settings: await saveSettings(s, orgId, input, by, admin) };
      }
      case 'dnc_add':
        return { phone: await setDnc(s, orgId, b.phone, true, b.reason || 'Added by hand', 'Owner', by) };
      case 'dnc_remove':
        return { phone: await setDnc(s, orgId, b.phone, false, 'Taken off by hand', 'Owner', by) };
      case 'contact_dnc': {
        const c = (await loadCrm(s, orgId)).contacts.find((x) => x.id === b.contactId);
        if (!c) throw new CallsError('That contact is not in the CRM');
        if (!toE164(c.phone)) throw new CallsError(`${c.name} has no phone number to flag.`);
        return { phone: await setDnc(s, orgId, c.phone, b.on !== false, b.on === false ? 'Taken off by hand' : `Flagged on ${c.name}'s record`, 'Owner', by) };
      }
      case 'callback': {
        if (b.change !== 'now' && b.change !== 'cancel') throw new CallsError('change must be now or cancel');
        const business = (await loadBusinessProfile(s, orgId))?.name?.trim() || 'our team';
        const cb = await changeCallback(s, orgId, String(b.id ?? ''), b.change, by, { env, fetchImpl, now, business });
        return { status: cb.status, reason: cb.reason };
      }
      case 'export': {
        const which: ExportWhich = b.which === 'open' ? 'open' : 'outreach';
        const [state, crm] = await Promise.all([loadCalls(s, orgId), loadCrm(s, orgId)]);
        const out = justcallCsv(state, crm, which, now.getTime());
        await recordExport(s, orgId, out.count, which, by);
        return { ...out, filename: `justcall-${which}-${now.toISOString().slice(0, 10)}.csv` };
      }
      default:
        throw new HttpError(400, 'Unknown action');
    }
  } catch (e) {
    if (e instanceof CallsError) throw new HttpError(400, e.message);
    throw e;
  }
}

/** JustCall's webhook, with the store, business list and env passed in so tests can run it on a memory store. */
export async function receiveJustCallWebhook(request: Request, s: Store, orgIds: () => Promise<string[]>, env: CallEnv, now = Date.now()): Promise<Response> {
  const secret = secretOf(env);
  if (secret.length < 8) throw new HttpError(503, "JustCall isn't connected yet");
  const url = new URL(request.url);
  const orgId = url.searchParams.get('org') ?? '';
  if (!UUID_RE.test(orgId) || !sameText(url.searchParams.get('k') ?? '', await justcallToken(secret, orgId))) throw new HttpError(401, 'Wrong webhook address');
  const body = await readJson<Record<string, unknown>>(request, 64_000);
  if (!(await justcallSignatureOk(body, request.headers, secret, now))) throw new HttpError(401, 'Bad signature');
  if (!(await orgIds()).includes(orgId)) throw new HttpError(404, 'No such business');
  const state = await loadCalls(s, orgId);
  // Answer 200 so JustCall doesn't keep retrying, but record nothing while the link is off.
  if (!state.settings.justcall) return json({ ok: true, ignored: 'The JustCall link is switched off for this business' });
  return json(await receiveJustCall(s, orgId, state, await loadCrm(s, orgId), body));
}

export const GET = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  return json(await callsView(store, orgId, isAdmin(label, process.env.ADMIN_EMAILS), process.env as CallEnv, new URL(request.url).origin));
});

export const POST = handle(async (request) => {
  if (request.headers.get('x-justcall-signature')) {
    const s = platformStore();
    return receiveJustCallWebhook(request, s, () => s.listOrgIds(), process.env as CallEnv);
  }
  const { orgId, label, store } = await requireUser(request);
  const b = await readJson<Body>(request, 16_000);
  return json(await callsAction(store, orgId, label, isAdmin(label, process.env.ADMIN_EMAILS), b, process.env as CallEnv, fetch));
});
