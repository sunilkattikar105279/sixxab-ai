// The public qualification funnel for one business, with no sign-in. vercel.json rewrites /q/<funnelId> here
// (?route=funnel&f=<id>) and /appointments/book here with ?home=1 (sixxab.ai's own "Book a call").
// GET: the video (VSL), the scored questions and the prospect's details. POST: scores the answers and saves the prospect
// to the CRM; a qualified prospect then picks a time (or goes to the business's own booking page), everyone else gets a
// polite thank-you. A manage link (?a=<appointment>&k=<key>, in the confirmation and reminders) lets the prospect confirm,
// move or cancel their call, or pick a new time after missing one. Follow-up emails carry a "pick a time" link (?b=<qualification>&k=<key>)
// and an opt-out link (?u=<contact>&k=<key>), which also takes a mail app's one-click unsubscribe.
// Plain HTML with no scripts, so it works inside Facebook's and Instagram's in-app browsers. A hidden field and a minimum
// fill time turn away most bots; core/appointments.ts caps entries per hour and per day.
import {
  BookingError, apptForLink, bookFromFunnel, cancelAppt, capped, confirmAppt, currentAppt, dayText,
  fbcFrom, findOpenFunnel, fromMeta, funnelUrl, linkKey, loadAppt, manageUrl, moveAppt, openSlots, optOut, optOutKey, qualKeyOk, rebookAppt, recordQualification,
  scoreAnswers, timeText, videoFor, whenText, FUNNEL_ACTOR, type ApptState, type Appointment, type Funnel,
} from '../../core/appointments.js';
import { loadCrm } from '../../core/crm.js';
import { checkLead, orgFromFormId, recordEnquiry } from '../../core/leads.js';
import { metaConfig } from '../../core/meta-capi.js';
import { isHealthcare, loadBusinessProfile } from '../../core/profile.js';
import type { Store } from '../../core/store.js';
import { handle, publicConfig, store } from '../context.js';
import { feedMeta, linkSecret, sendApptMail } from '../appointments-send.js';
import { AI_CONSENT_FIELD, consentBoxHtml, consentProblem, loadConsentBox, saveConsent, type ConsentBox } from '../call-consent.js';

const MAX_BODY = 16_000;
const MIN_FILL_MS = 2_500;
const MAX_AGE_MS = 24 * 3_600_000;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const STYLE = `
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f5f7;color:#16181d}
main{max-width:34rem;margin:0 auto;padding:2rem 1rem 3rem}h1{font-size:1.6rem;line-height:1.2;margin:0 0 .4rem}h2{font-size:1.1rem;margin:0 0 .6rem}p{margin:.25rem 0 1rem}
.card{background:#fff;border-radius:16px;padding:1.25rem;box-shadow:0 1px 3px rgba(0,0,0,.08);margin-bottom:1rem}label{display:block;margin:0 0 .9rem;font-weight:600;font-size:.95rem}
input[type=text],input[type=email],input[type=tel]{display:block;width:100%;margin-top:.3rem;padding:.7rem .8rem;border:1px solid #cdd1d8;border-radius:10px;font:inherit;background:#fff;color:inherit}
fieldset{border:0;padding:0;margin:0 0 1.1rem}legend{font-weight:700;margin-bottom:.45rem;padding:0}
.opt{display:flex;gap:.6rem;align-items:center;font-weight:400;padding:.6rem .75rem;border:1px solid #dfe2e7;border-radius:10px;margin:0 0 .4rem;cursor:pointer}
.opt input{margin:0;width:1.1rem;height:1.1rem;flex:none}.check{display:flex;gap:.6rem;align-items:flex-start;font-weight:400}.check input{margin-top:.3rem}
.slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.5rem,1fr));gap:.4rem}.slots .opt{justify-content:center;margin:0}
button,.btn{display:block;width:100%;padding:.85rem;border:0;border-radius:10px;background:#3b5bdb;color:#fff;font:inherit;font-weight:700;cursor:pointer;text-align:center;text-decoration:none}
.btn.quiet,button.quiet{background:transparent;color:#3b5bdb;border:1px solid #c5cff5;margin-top:.5rem}
.muted{color:#5c6370;font-size:.85rem}.err{background:#fff0f0;color:#a61e1e;border-radius:10px;padding:.6rem .8rem}.hp{position:absolute;left:-9999px;height:0;overflow:hidden}
.video{position:relative;padding-top:56.25%;border-radius:12px;overflow:hidden;background:#000;margin-bottom:1rem}.video iframe,.video video{position:absolute;inset:0;width:100%;height:100%;border:0}
.when{font-size:1.15rem;font-weight:700;margin:.2rem 0 .6rem}
@media (prefers-color-scheme:dark){body{background:#101215;color:#eceef1}.card{background:#1a1d22;box-shadow:none}input[type=text],input[type=email],input[type=tel]{background:#101215;border-color:#3a3f47}.opt{border-color:#3a3f47}.muted{color:#9aa1ab}.err{background:#3a1717;color:#ffb3b3}.btn.quiet,button.quiet{color:#a5b4fc;border-color:#3a4166}}`;

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
}

const gone = () => page('Page not available', '<div class="card"><h1>This page isn\'t available</h1><p>The link may have changed. Please contact the business directly.</p></div>', 404);
const linkGone = () => page('Link not valid', '<div class="card"><h1>This link isn\'t valid any more</h1><p>Please use the link in your most recent email, or reply to it and the team will help.</p></div>', 404);

interface Open { s: Store; orgId: string; state: ApptState; funnel: Funnel; business: string; healthcare: boolean; box: ConsentBox }

async function open(s: Store, funnelId: string): Promise<Open | null> {
  const found = await findOpenFunnel(s, funnelId);
  if (!found) return null;
  const profile = await loadBusinessProfile(s, found.orgId);
  const business = profile?.name?.trim() || 'our team';
  return { s, ...found, business, healthcare: isHealthcare(profile), box: await loadConsentBox(s, found.orgId, business) };
}

// ---------- attribution ----------

interface Attr { s: string; c: string; fbc: string }

function attrFrom(params: URLSearchParams, cookie: string, now: number): Attr {
  const s = (params.get('s') ?? params.get('utm_source') ?? '').toLowerCase().replace(/[^a-z_]/g, '').slice(0, 30);
  const c = (params.get('c') ?? params.get('utm_campaign') ?? '').replace(/[^\w .:-]/g, '').trim().slice(0, 100);
  const fromCookie = /(?:^|;\s*)_fbc=(fb\.1\.\d{10,13}\.[\w-]{10,500})/.exec(cookie)?.[1] ?? '';
  const fbc = (params.get('fbc') ?? '').match(/^fb\.1\.\d{10,13}\.[\w-]{10,500}$/)?.[0] ?? (params.get('fbclid') ? fbcFrom(params.get('fbclid') ?? '', now) : fromCookie);
  return { s, c, fbc };
}

const clientIp = (r: Request) => (r.headers.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 64) || (r.headers.get('x-real-ip') ?? '').slice(0, 64);

// ---------- pages ----------

function video(f: Funnel): string {
  const v = videoFor(f.vslUrl);
  if (!v) return '';
  if (v.kind === 'youtube' || v.kind === 'vimeo') return `<div class="video"><iframe src="${esc(v.src)}" title="Video" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  if (v.kind === 'file') return `<div class="video"><video src="${esc(v.src)}" controls playsinline preload="metadata"></video></div>`;
  return `<p><a class="btn quiet" href="${esc(v.src)}" target="_blank" rel="noopener noreferrer">Watch the video first</a></p>`;
}

interface Values { name?: string; email?: string; phone?: string; answers?: Record<string, string>; aiConsent?: boolean }

function privacy(o: Open): string {
  const meta = o.state.home && !o.healthcare && metaConfig(process.env)
    ? ` If you qualify, we also let Meta know in a protected (hashed) form so our ads reach people like you; people who don't qualify are never shared.`
    : '';
  return `<p class="muted">Your answers and details go only to ${esc(o.business)}.${meta}</p>`;
}

function funnelPage(o: Open, attr: Attr, values: Values = {}, error = ''): Response {
  const f = o.funnel;
  const v = (k: 'name' | 'email' | 'phone') => esc(values[k] ?? '');
  const hidden = (Object.entries(attr) as [string, string][]).filter(([, x]) => x).map(([k, x]) => `<input type="hidden" name="${k}" value="${esc(x)}">`).join('');
  const questions = f.questions.map((q) => `<fieldset><legend>${esc(q.label)}</legend>${q.options.map((opt, i) =>
    `<label class="opt"><input type="radio" name="${q.id}" value="${i}" required${values.answers?.[q.id] === String(i) ? ' checked' : ''}> <span>${esc(opt.label)}</span></label>`).join('')}</fieldset>`).join('');
  const name = esc(o.business);
  return page(f.headline, `
<h1>${esc(f.headline)}</h1>${f.intro ? `<p>${esc(f.intro)}</p>` : ''}
${video(f)}
<form class="card" method="post" action="/q/${esc(f.id)}">
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
${questions}
<h2>Your details</h2>
<label>Your name<input type="text" name="name" autocomplete="name" maxlength="120" required value="${v('name')}"></label>
<label>Email<input type="email" name="email" autocomplete="email" maxlength="200" required value="${v('email')}"></label>
<label>Phone<input type="tel" name="phone" autocomplete="tel" maxlength="20" value="${v('phone')}"></label>
${o.healthcare ? '<p class="muted">Please don\'t share medical details here; the team will talk with you directly.</p>' : ''}
<div class="hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
<input type="hidden" name="t" value="${Date.now()}">${hidden}
<label class="check"><input type="checkbox" name="consent" value="yes" required> <span>I agree that ${name} may contact me about booking a call.</span></label>
${consentBoxHtml(o.box.text, values.aiConsent === true)}
<button type="submit">See if I qualify</button>
${privacy(o)}
</form>`, error ? 400 : 200);
}

function slotPicker(o: Open, now: Date, hidden: Record<string, string>, step: string, label: string, ignore?: string, error = ''): string {
  const b = o.funnel.booking;
  // When moving a call, its own time is not offered again.
  const own = ignore ? o.state.appts.find((x) => x.id === ignore)?.at : undefined;
  const slots = openSlots(b, o.state.appts, now, 41, ignore).filter((iso) => iso !== own).slice(0, 40);
  if (!slots.length) return `<div class="card"><h2>No open times right now</h2><p>${esc(o.business)} will contact you to find a time that works.</p></div>`;
  const days = new Map<string, string[]>();
  for (const iso of slots) { const d = dayText(iso, b.tz); days.set(d, [...(days.get(d) ?? []), iso]); }
  const zone = whenText(slots[0], b.tz).split(' ').pop();
  const fields = Object.entries(hidden).map(([k, x]) => `<input type="hidden" name="${k}" value="${esc(x)}">`).join('');
  return `<form class="card" method="post" action="/q/${esc(o.funnel.id)}">
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
<h2>${esc(label)}</h2><p class="muted">${b.minutes}-minute call. Times are in ${esc(zone ?? b.tz)} (${esc(b.tz.replace(/_/g, ' '))}).</p>
${[...days.entries()].map(([day, list]) => `<fieldset><legend>${esc(day)}</legend><div class="slots">${list.map((iso) => `<label class="opt"><input type="radio" name="slot" value="${esc(iso)}" required> <span>${esc(timeText(iso, b.tz))}</span></label>`).join('')}</div></fieldset>`).join('')}
<input type="hidden" name="step" value="${esc(step)}">${fields}
<button type="submit">Book this time</button>
</form>`;
}

function qualifiedPage(o: Open, first: string, qualId: string, key: string, now: Date, existing: { appt: Appointment; url: string } | null, error = ''): Response {
  const b = o.funnel.booking;
  const hi = `<h1>Good news${first ? `, ${esc(first)}` : ''}: you qualify</h1>`;
  if (existing) return page('You qualify', `${hi}<div class="card"><p>You already have a call booked:</p><p class="when">${esc(whenText(existing.appt.at, b.tz))}</p><a class="btn" href="${esc(existing.url)}">Confirm or change it</a></div>`);
  if (b.mode === 'link') return page('You qualify', `${hi}<div class="card"><p>Pick a time for your call with ${esc(o.business)}:</p><a class="btn" href="${esc(b.link)}" target="_blank" rel="noopener noreferrer">Choose a time</a><p class="muted">If you don't get to it, ${esc(o.business)} will contact you.</p></div>`);
  return page('Pick a time', `${hi}<p>Pick a time for your call with ${esc(o.business)}.</p>${slotPicker(o, now, { qid: qualId, k: key }, 'book', 'Choose a time', undefined, error)}`, error ? 409 : 200);
}

const thanksPage = (o: Open, first: string) => page('Thank you', `<div class="card"><h1>Thank you${first ? `, ${esc(first)}` : ''}</h1><p>${esc(o.business)} has your answers. It doesn't look like a call is the right next step just yet, but they may be in touch with something that fits better.</p></div>`);

/** What the owner wants a booked prospect to see before the call: a short video and what it costs. */
function preCall(o: Open): string {
  const p = o.funnel.preCall;
  if (!p || (!p.videoUrl && !p.pricing.trim())) return '';
  const v = p.videoUrl ? videoFor(p.videoUrl) : null;
  const player = !v ? '' : v.kind === 'youtube' || v.kind === 'vimeo'
    ? `<div class="video"><iframe src="${esc(v.src)}" title="Before your call" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
    : v.kind === 'file' ? `<div class="video"><video src="${esc(v.src)}" controls playsinline preload="metadata"></video></div>`
    : `<p><a class="btn quiet" href="${esc(v.src)}" target="_blank" rel="noopener noreferrer">Watch before your call</a></p>`;
  const pricing = p.pricing.trim() ? `<h2>What it costs</h2><p>${esc(p.pricing.trim()).replace(/\n/g, '<br>')}</p>` : '';
  return `<div class="card"><h2>Before your call</h2>${player}${pricing}</div>`;
}

function bookedPage(o: Open, a: Appointment, url: string, emailed: boolean): Response {
  const b = o.funnel.booking;
  return page('You\'re booked', `<div class="card"><h1>You're booked</h1><p class="when">${esc(whenText(a.at, b.tz))}</p><p>${a.minutes}-minute call with ${esc(o.business)}. ${esc(b.where)}</p>
${emailed ? '<p>We\'ve emailed you the details with a calendar invite.</p>' : ''}
<a class="btn quiet" href="${esc(url)}">Save this link to confirm or change your call</a></div>${preCall(o)}`);
}

// ---------- opting out of follow-up emails ----------

/** The workspace and contact behind an opt-out link, when its key is right. Works even if the funnel is off or got a new link. */
async function optOutTarget(s: Store, funnelId: string, contactId: string, key: string, env: Record<string, string | undefined>) {
  const orgId = orgFromFormId(funnelId);
  const secret = linkSecret(env);
  if (!orgId || !secret || !/^[\w-]{1,64}$/.test(contactId) || !/^[0-9a-f]{36}$/.test(key) || (await optOutKey(secret, orgId, contactId)) !== key) return null;
  const [state, crm, profile] = await Promise.all([loadAppt(s, orgId), loadCrm(s, orgId), loadBusinessProfile(s, orgId)]);
  const c = crm.contacts.find((x) => x.id === contactId);
  return { orgId, state, name: c?.name ?? '', business: profile?.name?.trim() || 'this business' };
}

const optedOutPage = (business: string) => page('Unsubscribed', `<div class="card"><h1>You're unsubscribed</h1><p>You won't get more follow-up emails from ${esc(business)}. If you have a call booked, you'll still get its confirmation and reminders.</p></div>`);

function managePage(o: Open, a: Appointment, key: string, now: Date, note = '', error = ''): Response {
  const b = o.funnel.booking;
  const hidden = `<input type="hidden" name="a" value="${esc(a.id)}"><input type="hidden" name="k" value="${esc(key)}">`;
  const notice = note ? `<p role="status">${esc(note)}</p>` : '';
  if (a.status === 'cancelled') return page('Call cancelled', `<div class="card"><h1>Your call is cancelled</h1>${notice}<p>If you'd like to talk after all, reply to any of our emails.</p></div>`);
  if (a.outcome === 'showed') return page('Thanks for the call', `<div class="card"><h1>Thanks for the call</h1><p>${esc(o.business)} will follow up with you directly.</p></div>`);
  if (a.outcome === 'no-show' || Date.parse(a.at) + a.minutes * 60_000 < now.getTime()) {
    if (b.mode === 'link') return page('Pick a new time', `<div class="card"><h1>Pick a new time</h1><a class="btn" href="${esc(b.link)}" target="_blank" rel="noopener noreferrer">Choose a time</a></div>`);
    return page('Pick a new time', `<h1>Pick a new time</h1><p>Your call was ${esc(whenText(a.at, b.tz))}. Choose another time below.</p>${slotPicker(o, now, { a: a.id, k: key }, 'rebook', 'Choose a time', undefined, error)}`, error ? 409 : 200);
  }
  return page('Your call', `<div class="card"><h1>Your call with ${esc(o.business)}</h1>${notice}<p class="when">${esc(whenText(a.at, b.tz))}</p><p>${a.minutes} minutes. ${esc(b.where)}</p>
${a.confirmedAt ? '<p class="muted">You\'ve confirmed. See you then.</p>' : `<form method="post" action="/q/${esc(o.funnel.id)}"><input type="hidden" name="step" value="confirm">${hidden}<button type="submit">I'll be there</button></form>`}
</div>
${b.mode === 'slots' ? slotPicker(o, now, { a: a.id, k: key }, 'move', 'Need another time?', a.id, error) : ''}
<form class="card" method="post" action="/q/${esc(o.funnel.id)}"><input type="hidden" name="step" value="cancel">${hidden}<button class="quiet" type="submit">Cancel my call</button></form>`, error ? 409 : 200);
}

// ---------- after a booking: the confirmation email ----------

async function confirmBooking(o: Open, a: Appointment, env: Record<string, string | undefined>, fetchImpl: typeof fetch): Promise<boolean> {
  if (!o.funnel.reminders) return false;
  try {
    const [state, crm] = await Promise.all([loadAppt(o.s, o.orgId), loadCrm(o.s, o.orgId)]);
    const c = crm.contacts.find((x) => x.id === a.contactId);
    const fresh = state.appts.find((x) => x.id === a.id) ?? a;
    if (!c) return false;
    return (await sendApptMail(o.s, o.orgId, state, c, fresh, 'confirm', { business: o.business, env, fetchImpl, by: FUNNEL_ACTOR })).sent;
  } catch (e) {
    console.error('booking confirmation', o.orgId, e);
    return false;
  }
}

// ---------- handlers ----------

export interface Deps { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; now?: number }

/** GET: sixxab.ai's Book a call, a funnel, or a manage link. Exported with the store as a parameter for tests. */
export async function showFunnel(request: Request, s: Store, d: Deps = {}): Promise<Response> {
  const url = new URL(request.url);
  const env = d.env ?? process.env;
  const now = d.now ?? Date.now();
  if (url.searchParams.get('home') === '1') return homeRedirect(url, s);
  const unsub = url.searchParams.get('u');
  if (unsub) {
    const key = url.searchParams.get('k') ?? '';
    const t = await optOutTarget(s, url.searchParams.get('f') ?? '', unsub, key, env);
    if (!t) return linkGone();
    if (t.state.optedOut.includes(unsub)) return optedOutPage(t.business);
    return page('Unsubscribe', `<form class="card" method="post" action="/q/${esc(url.searchParams.get('f') ?? '')}"><h1>Stop follow-up emails?</h1><p>You won't get more follow-up emails from ${esc(t.business)}.</p>
<input type="hidden" name="step" value="optout"><input type="hidden" name="u" value="${esc(unsub)}"><input type="hidden" name="k" value="${esc(key)}"><button type="submit">Unsubscribe</button></form>`);
  }
  const o = await open(s, url.searchParams.get('f') ?? '');
  if (!o) return gone();
  const qid = url.searchParams.get('b');
  if (qid) {
    // "Pick a time" from a follow-up email.
    const key = url.searchParams.get('k') ?? '';
    const q = o.state.quals.find((x) => x.id === qid);
    if (!q || !q.qualified || !(await qualKeyOk(q, key, linkSecret(env)))) return linkGone();
    const first = (await loadCrm(o.s, o.orgId)).contacts.find((c) => c.id === q.contactId)?.name.split(' ')[0] ?? '';
    const existing = currentAppt(o.state, q.contactId);
    const secret = linkSecret(env);
    if (existing && !existing.outcome && Date.parse(existing.at) > now && secret) return qualifiedPage(o, first, qid, key, new Date(now), { appt: existing, url: manageUrl(o.funnel, existing, await linkKey(secret, existing.id)) });
    return qualifiedPage(o, first, qid, key, new Date(now), null);
  }
  const apptId = url.searchParams.get('a');
  if (apptId) {
    const key = url.searchParams.get('k') ?? '';
    const secret = linkSecret(env);
    const a = secret ? await apptForLink(o.state, secret, apptId, key) : null;
    if (!a) return linkGone();
    return managePage(o, a, a.id === apptId ? key : await linkKey(secret, a.id), new Date(now), a.id === apptId ? '' : 'Your call was moved to this time.');
  }
  return funnelPage(o, attrFrom(url.searchParams, request.headers.get('cookie') ?? '', now));
}

/** POST: answers, a booking, or a confirm, move, cancel or rebook from a manage link. */
export async function submitFunnel(request: Request, s: Store, d: Deps = {}): Promise<Response> {
  const url = new URL(request.url);
  const env = d.env ?? process.env;
  const fetchImpl = d.fetchImpl ?? fetch;
  const now = d.now ?? Date.now();
  const raw = await request.text();
  if (raw.length > MAX_BODY) return page('Too long', '<div class="card"><h1>That was too long</h1><p>Please go back and try again.</p></div>', 413);
  const body = new URLSearchParams(raw);
  const step = body.get('step') ?? 'answers';
  // Opting out: the button on the opt-out page, or a mail app's one-click unsubscribe (RFC 8058) posting to the link itself.
  const unsub = step === 'optout' ? body.get('u') : url.searchParams.get('u');
  if (unsub) {
    const t = await optOutTarget(s, url.searchParams.get('f') ?? '', unsub, (step === 'optout' ? body.get('k') : url.searchParams.get('k')) ?? '', env);
    if (!t) return linkGone();
    if (!t.state.optedOut.includes(unsub)) await optOut(s, t.orgId, unsub, t.name);
    return optedOutPage(t.business);
  }
  const o = await open(s, url.searchParams.get('f') ?? '');
  if (!o) return gone();
  const at = new Date(now);
  const secret = linkSecret(env);

  if (step === 'book') {
    const qid = body.get('qid') ?? '';
    const key = body.get('k') ?? '';
    try {
      const { appt } = await bookFromFunnel(o.s, o.orgId, o.state, qid, key, body.get('slot') ?? '', at, secret);
      const emailed = await confirmBooking(o, appt, env, fetchImpl);
      await feedMeta(o.s, o.orgId, { env, fetchImpl, healthcare: o.healthcare });
      return bookedPage(o, appt, secret ? manageUrl(o.funnel, appt, await linkKey(secret, appt.id)) : funnelUrl(o.funnel), emailed);
    } catch (e) {
      if (!(e instanceof BookingError)) throw e;
      const q = o.state.quals.find((x) => x.id === qid);
      if (!q || !q.qualified || !(await qualKeyOk(q, key, secret))) return linkGone();
      const first = (await loadCrm(o.s, o.orgId)).contacts.find((c) => c.id === q.contactId)?.name.split(' ')[0] ?? '';
      const existing = currentAppt(o.state, q.contactId);
      if (existing && Date.parse(existing.at) > now && secret) return qualifiedPage(o, first, qid, key, at, { appt: existing, url: manageUrl(o.funnel, existing, await linkKey(secret, existing.id)) });
      return qualifiedPage(o, first, qid, key, at, null, e.message);
    }
  }

  if (step === 'confirm' || step === 'move' || step === 'cancel' || step === 'rebook') {
    const key = body.get('k') ?? '';
    const a = secret ? await apptForLink(o.state, secret, body.get('a') ?? '', key) : null;
    if (!a || a.id !== body.get('a')) return linkGone();
    try {
      if (step === 'confirm') {
        await confirmAppt(o.s, o.orgId, a);
        return managePage(o, { ...a, confirmedAt: new Date(now).toISOString() }, key, at, 'Thanks for confirming. See you then.');
      }
      if (step === 'cancel') {
        await cancelAppt(o.s, o.orgId, a, 'cancelled by the prospect', FUNNEL_ACTOR);
        return managePage(o, { ...a, status: 'cancelled' }, key, at);
      }
      const moved = step === 'move'
        ? await moveAppt(o.s, o.orgId, o.state, a, body.get('slot') ?? '', at, FUNNEL_ACTOR)
        : await rebookAppt(o.s, o.orgId, o.state, a, body.get('slot') ?? '', at);
      const emailed = await confirmBooking(o, moved, env, fetchImpl);
      if (step === 'rebook') await feedMeta(o.s, o.orgId, { env, fetchImpl, healthcare: o.healthcare });
      return bookedPage(o, moved, manageUrl(o.funnel, moved, await linkKey(secret, moved.id)), emailed);
    } catch (e) {
      if (!(e instanceof BookingError)) throw e;
      return managePage(o, a, key, at, '', e.message);
    }
  }

  // The answers.
  const attr = attrFrom(body, '', now);
  const answers: Record<string, string> = {};
  for (const q of o.funnel.questions) answers[q.id] = body.get(q.id) ?? '';
  const values: Values = { name: body.get('name') ?? '', email: body.get('email') ?? '', phone: body.get('phone') ?? '', answers, aiConsent: body.get(AI_CONSENT_FIELD) === 'yes' };
  if (body.get('website')) return thanksPage(o, '');
  const age = now - Number(body.get('t'));
  if (!Number.isFinite(age) || age > MAX_AGE_MS) return funnelPage(o, attr, values, 'This page was open a long time. Please press the button again.');
  if (age < MIN_FILL_MS) return funnelPage(o, attr, values, 'That was quick. Please check your answers and press the button again.');
  const scored = scoreAnswers(o.funnel, answers);
  if (!scored.ok) return funnelPage(o, attr, values, scored.error);
  const checked = checkLead({ name: values.name, email: values.email, phone: values.phone, consent: body.get('consent') ?? '', message: '' }, o.healthcare);
  if (!checked.ok) return funnelPage(o, attr, values, checked.error);
  if (!checked.lead.email) return funnelPage(o, attr, values, 'Please add your email address so we can send you the details.');
  const boxProblem = consentProblem(o.box, values.aiConsent === true, checked.lead.phone);
  if (boxProblem) return funnelPage(o, attr, values, boxProblem);
  if (capped(o.state, now)) {
    return page('Please try later', `<div class="card"><h1>Please try again later</h1><p>${esc(o.business)} has had a lot of requests in a short time. Please try again in a while or contact them directly.</p></div>`, 429);
  }
  const meta = fromMeta({ fbc: attr.fbc, source: attr.s });
  const lead = checked.lead;
  const what = `${meta ? 'Meta ad ' : ''}qualification funnel`;
  const { contactId } = await recordEnquiry(o.s, o.orgId, {
    name: lead.name, email: lead.email, phone: lead.phone, message: '', contactSource: meta ? 'ads' : 'website', what,
    leadSource: meta ? 'meta' : (attr.s || 'direct'), paid: meta, postId: '', formId: o.funnel.id, channel: 'funnel', ref: '', by: FUNNEL_ACTOR,
  });
  const sourceUrl = funnelUrl(o.funnel);
  const { id: qualId, key } = await recordQualification(o.s, o.orgId, contactId, lead.name, scored.scored, {
    fbc: attr.fbc, ip: clientIp(request), ua: (request.headers.get('user-agent') ?? '').slice(0, 400), source: meta && !attr.s ? 'facebook' : attr.s, campaign: attr.c, sourceUrl,
  }, FUNNEL_ACTOR);
  const first = lead.name.split(' ')[0];
  // A tick is always logged; the AI calls back only a prospect who qualified, as the funnel offers only them a call.
  if (values.aiConsent) {
    await saveConsent(o.s, o.orgId, o.box, request, {
      contactId, name: lead.name, phone: lead.phone, form: 'booking funnel', page: `${url.origin}/q/${o.funnel.id}`, business: o.business, call: scored.scored.qualified,
    }, { env, fetchImpl, now });
  }
  if (!scored.scored.qualified) return thanksPage(o, first);
  await feedMeta(o.s, o.orgId, { env, fetchImpl, healthcare: o.healthcare });
  const existing = currentAppt(o.state, contactId);
  const upcoming = existing && Date.parse(existing.at) > now && secret ? { appt: existing, url: manageUrl(o.funnel, existing, await linkKey(secret, existing.id)) } : null;
  return qualifiedPage(o, first, qualId, key, at, upcoming);
}

/** sixxab.ai's own "Book a call": the funnel of the business marked as SIXXAB's own, else the booking page, else the home page. */
async function homeRedirect(url: URL, s: Store): Promise<Response> {
  const keep = new URLSearchParams();
  for (const k of ['fbclid', 'utm_source', 'utm_campaign', 's', 'c']) { const v = url.searchParams.get(k); if (v) keep.set(k, v.slice(0, 500)); }
  const go = (to: string) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } });
  try {
    const finder = (s as Store & { firstOrgWithAction?: (a: string) => Promise<string | null> }).firstOrgWithAction;
    const orgId = finder ? await finder.call(s, 'appt.home') : null;
    if (orgId) {
        const st = await loadAppt(s, orgId);
      if (st.home && st.funnel?.on) return go(`/q/${st.funnel.id}${keep.size ? `?${keep.toString()}` : ''}`);
    }
  } catch (e) {
    console.error('book a call', e);
  }
  const booking = publicConfig().bookingUrl;
  return go(booking && /^https:\/\//.test(booking) ? booking : '/');
}

export const GET = handle((request) => showFunnel(request, store()));
export const POST = handle((request) => submitFunnel(request, store()));
