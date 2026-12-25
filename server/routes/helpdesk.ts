// POST /api/helpdesk — Zabby, the first-level support chat on every SIXXAB portal (no sign-in).
//   { action: 'ask', portal, messages: [{ role, text }] } → 200 { answer, handoff }   handoff: a person should take over
//   { action: 'handoff', portal, name, contact, message, page, transcript?, contactOk: true } → 200 { ok, ticket }
//     opens a ticket in the SIXXAB Support tab (the CxO Network home workspace, or HELPDESK_ORG_ID) and emails
//     NETWORK_ALERT_EMAILS / ADMIN_EMAILS when Resend is on. Nothing is sent to the visitor from here.
//   429 past the caps, 503 when the model or the database is not set up (the widget then shows the support email).
// OPTIONS answers the preflight for the other SIXXAB sites in HELP_ORIGINS (school, library, money).
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import { GuestLimiter } from '../../core/brandchat.js';
import { checkHandoff, checkHelpChat, fallbackAnswer, handoffTicket, helpAnswer, helpOriginAllowed, HELP_NAME } from '../../core/helpdesk.js';
import { openTicket } from '../../core/support.js';
import { alertRecipients } from '../../core/notify.js';
import { handle, HttpError, json, readJson, store as openStore } from '../context.js';
import { mailEnabled, sendMail } from '../mail.js';

const askLimiter = new GuestLimiter(20, 800);
const handoffLimiter = new GuestLimiter(4, 120);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  return helpOriginAllowed(origin) ? { 'access-control-allow-origin': origin, vary: 'origin', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' } : {};
}

const withCors = (request: Request, res: Response): Response => {
  for (const [k, v] of Object.entries(cors(request))) res.headers.set(k, v);
  return res;
};

export const OPTIONS = async (request: Request): Promise<Response> => new Response(null, { status: 204, headers: cors(request) });

let cachedHome: string | null = null;

const ask = handle(async (request) => {
  const b = await readJson<Record<string, unknown>>(request, 16_000);
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (b.action === 'handoff') {
    const checked = checkHandoff(b);
    if (!checked.ok) throw new HttpError(checked.status, checked.error);
    if (!handoffLimiter.allow(visitor)) throw new HttpError(429, 'We already have your message. Please write to support@sunilkattikar.com if it is urgent.');
    const INBOX_OFF = 'Our team inbox is not connected yet. Please write to support@sunilkattikar.com.';
    let s;
    try { s = openStore(); } catch { throw new HttpError(503, INBOX_OFF); }
    const fixed = (process.env.HELPDESK_ORG_ID ?? process.env.NETWORK_ORG_ID)?.trim();
    const home = fixed && UUID.test(fixed) ? fixed : (cachedHome ??= await s.firstOrgWithAction('network.home'));
    if (!home) throw new HttpError(503, INBOX_OFF);
    const ticket = handoffTicket(checked.handoff);
    const state = await openTicket(s, home, ticket, `${HELP_NAME} (website chat)`);
    const number = state.tickets.reduce((m, t) => Math.max(m, t.number), 0);
    if (mailEnabled(process.env)) {
      const to = alertRecipients(process.env);
      if (to.length) await sendMail({ to, subject: `${ticket.subject} (#${number})`, text: `${ticket.customer} <${ticket.contact}>\n\n${ticket.message}\n\nOpen the Support tab in sixxab.ai/app to reply.` }, process.env, fetch, process.env.MAIL_FROM?.trim() ? undefined : 'SIXXAB Support <onboarding@resend.dev>');
    }
    return json({ ok: true, ticket: number });
  }
  const checked = checkHelpChat(b);
  if (!checked.ok) throw new HttpError(checked.status, checked.error);
  if (!askLimiter.allow(visitor)) throw new HttpError(429, 'Lots of questions just now. Please try again in a while, or tap "Talk to a person".');
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return json(fallbackAnswer(checked.portal));
  const model = new AnthropicClient({ apiKey: key, models: modelsFromEnv(process.env) });
  try {
    return json(await helpAnswer(model, checked.messages, checked.portal));
  } catch (e) {
    console.error('helpdesk answer failed', e instanceof Error ? e.message : e);
    return json(fallbackAnswer(checked.portal));
  }
});

export const POST = async (request: Request): Promise<Response> => withCors(request, await ask(request));
