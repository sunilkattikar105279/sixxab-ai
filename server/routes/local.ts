// SIXXAB Local: /api/local (core/local-desk.ts holds the gates; docs/local.md).
// GET  (no sign-in)  → which services are open. Signed in: also your own jobs and work; for SIXXAB admins, the board.
// POST (no sign-in)  → { action: 'enquiry', biz, area, name, phone, email, consent, ms, website } from a landing page.
// POST (signed in)   → { action: 'job' | 'partner' } with contact details, or 'stop' | 'finish' | 'pay' | 'pay_check'; admins also 'open' | 'stage' | 'assign' | 'partner_review' | 'refunded'.
// Signed in, an order then runs by itself (core/fulfil.ts): customers 'agree' | 'move' | 'rate' | 'problem' | 'solved', providers 'take' |
// 'decline' | 'giveback' | 'onway' | 'begin' | 'cash' | 'fixed' | 'away', admins 'auto' | 'price' | 'send' | 'settled'. 'ask' asks the AI.
// Contact details go through the shared sector kit, so the six launch checks, consent, erasure and the CRM lead all apply.
import { isAdmin } from '../../core/automation.js';
import { business } from '../../core/local.js';
import { CATALOG } from '../../core/local-catalog.js';
import { ALL_ASKS_A_DAY, ASKS_A_DAY, supportAnswer } from '../../core/local-support.js';
import { localMail, type MailJob, type MailKind } from '../../core/local-mail.js';
import { SHARE_TEXT, addressNote, withPeople } from '../../core/local-people.js';
import { onceId } from '../../core/bills.js';
import { ASK_MAX, booked, openJob, windowStart, type Act } from '../../core/fulfil.js';
import { LocalError, actLocal, runAutopilot, saveWant, viewWants, checkAsk, checkRequest, computeLocal, loadLocal, saveRequest, viewLocal, type LocalState, type LocalWho } from '../../core/local-desk.js';
import { localBook } from '../../core/local-pay.js';
import { PayError, checkPay, closePages, payReady, startPay } from '../../core/pay-page.js';
import type { PayEnv } from '../../core/payments.js';
import { LIMITS, SIGNED_IN_LIMITS, SectorError, takeEnquiry, type SectorStore } from '../../core/sector-kit.js';
import { nowIso, type Store } from '../../core/store.js';
import { AnthropicClient, modelsFromEnv } from '../../core/model.js';
import { alertRecipients, type Mail } from '../../core/notify.js';
import type { ModelClient } from '../../core/types.js';
import { sendMail } from '../mail.js';
import { HttpError, handle, json, readJson, requireUser, store as platformStore } from '../context.js';
import { claimHome, findHome } from './network.js';
import { sectorStore } from './sector.js';

const MIN_FILL_MS = 2_500, EMAIL = /^[^\s@]{1,64}@[^\s@]{1,100}\.[a-z]{2,}$/i;
type Body = Record<string, unknown>;
const signedIn = (r: Request) => /^Bearer\s+\S/i.test(r.headers.get('authorization') ?? '');
async function caller(request: Request): Promise<{ store: Store; home: string | null; who: LocalWho | null }> {
  if (!signedIn(request)) { const s = platformStore(); return { store: s, home: await findHome(s), who: null }; }
  const { store, userId, orgId, label } = await requireUser(request), admin = isAdmin(label, process.env.ADMIN_EMAILS);
  return { store, home: admin ? await claimHome(store, orgId, label) : await findHome(store), who: { userId, label, admin } };
}
export interface Deps { store: Store; home: string; kit: SectorStore; who: LocalWho | null; env?: PayEnv; origin?: string; fetchImpl?: typeof fetch; mail?: (m: Mail) => Promise<unknown>; model?: () => ModelClient; admins?: string[] }
/** Saves the person's details where they can be erased, and makes the CRM lead. The words are ours, never free text. */
async function contact({ store, home, kit, who }: Deps, b: Body, area: string, role: string, extra = ''): Promise<string> {
  const x = business(b.biz)!, plain = `${x.name}, ${area}${extra}`;
  // Signed in, only the address they signed in with is kept, because our emails go to it.
  const { id } = await takeEnquiry(kit, { store, home }, {
    sector: 'local', region: 'in', role, name: b.name, phone: b.phone, email: who ? (EMAIL.test(who.label) ? who.label : undefined) : b.email, lang: b.lang, consent: b.consent,
    need: `${x.name}, ${area}${b.action === 'job' ? addressNote(b.address) : ''}${extra}`, source: `local-${x.id}`,
  }, Date.now(), b.action === 'enquiry' ? LIMITS : SIGNED_IN_LIMITS, { crmNeed: plain, also: (b.action === 'job' && b.lines !== undefined) || b.action === 'partner' ? SHARE_TEXT[b.action][b.lang === 'hi' || b.lang === 'mr' ? b.lang : 'en'] : '' }); // the CRM log cannot be erased line by line, so the address stays out of it
  return id;
}

/** If the launch checks cannot be read, payment stays shut and the rest of the page still works. */
const readiness = async (kit: SectorStore, env: PayEnv) => payReady(env, await kit.regions('local').catch(() => []));

/** Runs the rules, tells people what changed, and returns what this person may see. Any visit does this, signed in or not, because the timed job can be hours late. A visitor still gets the page if it fails. */
export async function current(deps: Deps) {
  const { store, home, who, kit } = deps, did: Act[] = []; let s: LocalState;
  try { ({ s } = await runAutopilot(store, home, Date.now(), did)); } catch (e) {
    console.error('homsaya sweep failed', e instanceof Error ? e.message : 'unknown'); s = await loadLocal(store, home);
  }
  await announce(deps, s, did); // also what was saved before a failure, or its provider would never hear of it
  const view = viewLocal(s, who, await readiness(kit, deps.env ?? {}));
  return { ...(who ? await withPeople(view, s, (ids) => kit.contactsById(ids)).catch(() => view) : view), ...(await viewWants(store, home, who)) };
}
/** What the autopilot did, told to the people it concerns. A day that passed with nobody found is the customer's to move; no free provider is the owner's to solve. */
async function announce(deps: Deps, s: LocalState, did: Act[]): Promise<void> {
  const flagged = (why: string) => did.filter((a) => a.action === 'local.flag' && a.detail.why === why);
  await tell(deps, s, [...did.filter((a) => a.action === 'local.offer').map((a): [MailKind, string] => ['offer', a.detail.id]), ...flagged('over').map((a): [MailKind, string] => ['repick', a.detail.id])]);
  if (flagged('none').length) await alertOwner(deps, 'an order has no free provider');
}
/** Emails about a person's own order. The address is read from the erasable table. A mail that fails never stops the order. */
async function tell(deps: Deps, s: LocalState, news: [MailKind, string][], partnerId?: string | null): Promise<void> {
  if (!deps.mail || !news.length) return;
  try {
    const list = news.slice(0, 20).flatMap(([kind, id]) => { const j = s.jobs.find((x) => x.id === id), p = s.partners.find((x) => x.id === (kind === 'approved' ? id : partnerId ?? j?.offer?.partnerId ?? j?.partnerId)), toProvider = ['offer', 'stopped', 'moved', 'approved'].includes(kind), ref = toProvider ? p?.ref : j?.ref; return ref && (j || p) ? [{ kind, ref, job: (j ?? p) as MailJob }] : []; });
    const rows = new Map((await deps.kit.contactsById(list.map((x) => x.ref))).map((r) => [r.id, r]));
    await Promise.all(list.map(({ kind, ref, job }) => { const c = rows.get(ref); return c?.email && !c.erased_at ? deps.mail!(localMail(kind, c.email, c.lang, job, deps.origin ?? '')) : null; }));
  } catch (e) { console.error('homsaya mail failed', e instanceof Error ? e.message : 'unknown'); }
}
/** One line to SIXXAB's admins, with no personal detail, when a person has to step in. */
const alertOwner = async (deps: Deps, subject: string) => { if (deps.mail && deps.admins?.length) await deps.mail({ to: deps.admins, subject: `Homsaya: ${subject}`, text: `${subject}. Open the Control tab: ${deps.origin ?? ''}/local/app` }).catch(() => undefined); };

const production = (store: Store, home: string, who: LocalWho | null, origin: string): Deps => ({
  store, home, who, kit: sectorStore(), env: process.env as PayEnv, origin, mail: (m) => sendMail(m), admins: alertRecipients(process.env),
  model: () => { const apiKey = process.env.ANTHROPIC_API_KEY?.trim(); if (!apiKey) throw new HttpError(503, 'The assistant is not set up yet'); return new AnthropicClient({ apiKey, models: modelsFromEnv(process.env), timeoutMs: 20_000 }); },
});
/** The timed check (every ten minutes, and each morning): moves on from providers who did not answer, even when nobody has the app open. */
export async function sweepLocal(store: Store, home: string, origin: string): Promise<number> {
  const deps = production(store, home, { userId: 'autopilot', label: 'autopilot', admin: false }, origin), did: Act[] = [];
  try { await runAutopilot(store, home, Date.now(), did); } finally { if (did.length) await announce(deps, await loadLocal(store, home), did); }
  return did.length;
}

export const GET = handle(async (request) => {
  const { store, home, who } = await caller(request);
  if (!home) return json({ ...viewLocal(computeLocal([]), who), wants: [], demand: null });
  return json(await current(production(store, home, who, new URL(request.url).origin)));
});

/** Everything a POST does, apart from finding out who is asking. Tests run this with stores in memory. */
export async function postLocal(deps: Deps, b: Body) {
  const { store, home, who, kit } = deps;
  try {
    if (b.action === 'enquiry') {
      // A bot fills the hidden field: thank it and record nothing.
      if (b.website) return { ok: true };
      if (!(Number(b.ms) >= MIN_FILL_MS)) throw new HttpError(429, 'That was quick. Please check your details and send again.');
      const { area } = checkAsk(await loadLocal(store, home), b);
      await contact(deps, b, area, 'customer', b.parent === true ? ', asked by a parent or guardian' : '');
      return { ok: true };
    }
    if (!who) throw new HttpError(401, 'Please sign in');
    const env = deps.env ?? {}, book = localBook(store, home, kit, who), f = deps.fetchImpl;
    if (b.action === 'want') await saveWant(store, home, who, b);
    else if (b.action === 'pay') { const r = await startPay(book, who.userId, b.id, deps.origin ?? '', env, f); if ('url' in r) return { ok: true, url: r.url }; }
    else if (b.action === 'pay_check') { const paid = await checkPay(book, who.userId, b.id, env, f); return { ok: true, paid, state: await current(deps) }; }
    else if (b.action === 'ask') return { ok: true, ...(await ask(deps, who, b)) };
    else if (b.action === 'job' || b.action === 'partner') {
      const record = checkRequest(await loadLocal(store, home), who, b);
      const size = 'lines' in record && record.lines ? `, ${record.lines.map((l) => `${l.qty} x ${CATALOG[record.biz].find((i) => i.id === l.id)!.name[0]}`).join(', ')}` : 'size' in record ? `, size ${record.size}, ${record.slot.toLowerCase()}` : `, ${record.people} people`;
      const ref = await contact(deps, b, record.area, b.action === 'job' ? 'customer' : 'partner', size);
      // If this fails, the person is still on the owner's list, where they can be called back or erased.
      await saveRequest(store, home, who, b.action, record, ref);
      const made = await loadLocal(store, home);
      if (b.action === 'job') { const j = made.jobs.filter((x) => x.userId === who.userId).at(-1); if (j && booked(j)) await tell(deps, made, [['placed', j.id]]); } else await alertOwner(deps, 'a new provider is waiting for your yes');
    } else {
      const before = await loadLocal(store, home); await actLocal(store, home, who, b); const after = await loadLocal(store, home), id = String(b.id ?? ''), was = before.jobs.find((j) => j.id === id), now = after.jobs.find((j) => j.id === id);
      if (b.action === 'take' && !after.partners.some((p) => p.id === now?.partnerId && p.userId === who.userId)) throw new LocalError('This order has gone to someone else', 409);
      const soon = now && booked(now) && Date.now() < windowStart(now), dropped = b.action === 'partner_review' && b.status === 'declined' ? before.jobs.filter((j) => j.partnerId === id && openJob(j) && j.step !== 'started') : [];
      const news: Record<string, [MailKind, string][]> = {
        take: [['taken', id]], giveback: soon ? [['again', id]] : [], finish: now && booked(now) ? [['finished', id]] : [], price: [['priced', id]], send: [['offer', id]], // after the time has started, the autopilot asks the customer for a new day instead
        partner_review: b.status === 'approved' ? [['approved', id]] : dropped.map((j) => ['again', j.id]), stop: was?.partnerId || was?.offer ? [['stopped', id]] : [], move: was?.partnerId ? [['moved', id]] : [],
      };
      await tell(deps, after, Object.prototype.hasOwnProperty.call(news, String(b.action)) ? news[String(b.action)] : [], b.action === 'send' ? now?.offer?.partnerId : was?.partnerId ?? was?.offer?.partnerId);
      if (b.action === 'problem' && b.kind !== 'late' && b.kind !== 'quality') await alertOwner(deps, `a customer reported a problem (${String(b.kind)})`);
      if (b.action === 'stop' || b.action === 'cash') await closePages(book, (j) => j.id === b.id, env, f);
      if (b.action === 'open' && b.open !== true) await closePages(book, (j) => j.biz === b.biz, env, f);
    }
  } catch (e) { if (e instanceof LocalError || e instanceof PayError || e instanceof SectorError) throw new HttpError(e.status, e.message); throw e; }
  return { ok: true, state: await current(deps) };
}
/** One question to the support agent. Only the fact that one was asked is kept, never the words. */
async function ask(deps: Deps, who: LocalWho, b: Body) {
  const { store, home } = deps, text = String(b.text ?? '').replace(/\s+/g, ' ').trim(); if (text.length < 2 || text.length > ASK_MAX) throw new LocalError(`Write your question in up to ${ASK_MAX} letters`);
  if (!deps.model) throw new HttpError(503, 'The assistant is not set up yet');
  const model = deps.model(), day = nowIso().slice(0, 10), recent = await store.listAuditByActions(home, ['local.ask'], `${day}T00:00:00.000Z`), full = () => new LocalError('That is a lot of questions for one day. Use Talk to a person on your order.', 429);
  if (recent.length >= ALL_ASKS_A_DAY) throw full();
  // Each question takes one of the day's places first, so many sent at the same moment are still counted.
  let placed = false; const from = recent.filter((e) => e.detail.userId === who.userId).length;
  for (let n = from; n < ASKS_A_DAY && !placed; n += 1) placed = await store.auditOnce({ id: await onceId(home, 'ask', who.userId, day, String(n)), orgId: home, at: nowIso(), actor: `Local member ${who.userId.slice(0, 8)}`, action: 'local.ask', taskId: null, detail: { userId: who.userId, summary: 'Asked the support agent' } });
  if (!placed) throw full();
  const view = viewLocal(await loadLocal(store, home), who);
  return { answer: await supportAnswer(model, view, text, b.lang === 'hi' || b.lang === 'mr' ? b.lang : 'en', b.id).catch(() => { throw new HttpError(502, 'The assistant could not answer. Please try again, or talk to a person.'); }) };
}

export const POST = handle(async (request) => {
  const b = await readJson<Body>(request, 8_000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid JSON');
  const { store, home, who } = await caller(request);
  if (!home) throw new HttpError(503, 'Homsaya opens soon');
  return json(await postLocal(production(store, home, who, new URL(request.url).origin), b));
});
