// The Free AI Business Audit and Missed-Call Calculator: sixxab.ai/audit (vercel.json rewrites to ?route=audit).
// GET shows the form; POST reads the visitor's public home page, scores it and shows the report, with a 14-day free
// trial and a booking link. Plain HTML, no scripts, so it works inside social apps' browsers.
// With the visitor's consent their details and the audit go to the SIXXAB CRM (AUDIT_ORG_ID, else the network home)
// as a new lead; nothing is sent to them from here. A follow-up is for the owner and agents, through approvals.
import { lookup } from 'node:dns/promises';
import { lookup as lookupCb, type LookupAddress } from 'node:dns';
import { request as httpsRequest } from 'node:https';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { AuditUrlError, auditSummary, isPrivateAddress, CALL_ASSUMPTIONS, fetchSite, missedCallLoss, normalizeSite, readSignals, scoreAudit, type AuditReport, type CallLoss } from '../../core/os-audit.js';
import { esc } from '../../core/os-pages.js';
import { addNewContact } from '../../core/crm.js';
import { stableId } from '../../core/os-errors.js';
import { GuestLimiter } from '../../core/brandchat.js';
import type { Store } from '../../core/store.js';
import { handle, publicConfig, store as openStore } from '../context.js';
import { publicPage } from '../public-page.js';

const auditLimiter = new GuestLimiter(6, 500);
const saveLimiter = new GuestLimiter(4, 300);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i;
const MIN_FILL_MS = 2_000;
const MAX_AGE_MS = 24 * 3_600_000;
const page = (title: string, body: string, status = 200) => publicPage(title, body, status, { description: 'Free AI Business Audit: see how your website captures leads, answers fast, earns reviews and shows up in search and AI answers, in under a minute.', canonical: 'https://sixxab.ai/audit' });

interface Values { site?: string; name?: string; email?: string; calls?: string; job?: string }
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

function form(v: Values = {}, error = ''): Response {
  const val = (k: keyof Values) => esc(v[k] ?? '');
  return page('Free AI Business Audit | SIXXAB AI', `
<p class="kicker">SIXXAB AI · Free tool</p><h1>Free AI Business Audit</h1>
<p class="lede">Enter your website. In under a minute you'll see how well it captures leads, answers fast, earns reviews and shows up in search and AI answers, and what to fix first.</p>
<form class="card" method="post" action="/audit">
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
<label>Your website<input name="site" inputmode="url" autocomplete="url" placeholder="yourbusiness.com" maxlength="300" required value="${val('site')}"></label>
<div class="row"><label>Calls a week <span class="muted">(optional)</span><input name="calls" type="number" min="0" max="10000" inputmode="numeric" value="${val('calls')}"></label>
<label>Average job value, $ <span class="muted">(optional)</span><input name="job" type="number" min="0" max="10000000" inputmode="numeric" value="${val('job')}"></label></div>
<p class="muted">Add your calls and job value to see what missed calls may cost you. We assume ${Math.round(CALL_ASSUMPTIONS.missedShare * 100)}% of calls go unanswered and ${Math.round(CALL_ASSUMPTIONS.bookShare * 100)}% of those missed callers would have booked a job.</p>
<div class="row"><label>Your name <span class="muted">(optional)</span><input name="name" autocomplete="name" maxlength="120" value="${val('name')}"></label>
<label>Email <span class="muted">(optional)</span><input name="email" type="email" autocomplete="email" maxlength="200" value="${val('email')}"></label></div>
<label class="check"><input type="checkbox" name="consent" value="yes"> <span>Send my audit to SIXXAB AI so the team can follow up with me about it.</span></label>
<div class="hp" aria-hidden="true"><label>Company<input name="company" tabindex="-1" autocomplete="off"></label></div>
<input type="hidden" name="t" value="${Date.now()}">
<button type="submit">Run my free audit</button>
<p class="muted">We read your public home page only. Nothing is posted or changed.</p>
</form>`, error ? 400 : 200);
}

function report(r: AuditReport, booking: string | null, saved: boolean): Response {
  const calls = r.calls as CallLoss | null;
  const areas = r.areas.map((a) => `<div class="area"><strong>${esc(a.label)}</strong> <span class="muted">${a.score}/10${a.monthlyGap ? ` · about ${money(a.monthlyGap)} a month` : ''}</span><div class="bar"><i style="width:${a.score * 10}%"></i></div><ul>${a.checks.map((c) => `<li class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✗'} ${esc(c.ok ? c.label : c.fix)}</li>`).join('')}</ul><p class="muted">SIXXAB agent that fixes this: ${esc(a.agent)}</p></div>`).join('');
  return page(`Your audit: ${r.score}/100 | SIXXAB AI`, `
<p class="kicker">Free AI Business Audit</p><h1>${esc(r.site)}</h1>${r.title ? `<p class="muted">${esc(r.title)}</p>` : ''}
<div class="card"><div class="score"><span class="big">${r.score}</span><span class="muted">/ 100</span><span class="grade">Grade ${esc(r.grade)}</span></div>
${calls ? `<p>From your numbers, about <strong>${calls.missedPerMonth} missed calls a month</strong> could be costing <span class="money">${money(calls.lostPerMonth)}</span> a month (${money(calls.lostPerYear)} a year).</p><p class="muted">Estimate: ${Math.round(calls.missedShare * 100)}% of calls missed and ${Math.round(calls.bookShare * 100)}% of those would have booked, at your average job value.</p>` : ''}
${r.top.length ? `<h2>Fix these first</h2><ol>${r.top.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : '<p>Your home page covers every check we run. Nice work.</p>'}
<div class="btns"><a class="btn" href="/login?next=trial">Start a 14-day free trial</a>${booking ? `<a class="btn alt" href="${esc(booking)}">Book a call with SIXXAB</a>` : ''}<a class="btn alt" href="/audit">Audit another site</a></div>
<p class="muted">The trial is free for 14 days with no card. ${saved ? 'We have your audit and will be in touch.' : ''}</p></div>
<div class="card"><h2>Your scores</h2>${areas}</div>
<div class="card"><h2>What one page can't show</h2><ul>${r.cannotMeasure.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted">The SIXXAB Business Audit agent checks these with you in the free trial.</p></div>`);
}

export interface AuditDeps { resolve?: (h: string) => Promise<string[]>; fetchImpl?: typeof fetch; store?: () => Store; homeOrg?: (s: Store) => Promise<string | null>; now?: number }

const defaultResolve = async (h: string) => (await lookup(h, { all: true, verbatim: true })).map((a) => a.address);

/**
 * A GET whose connection can only go to a public address. The check runs inside the socket's own DNS lookup, so the
 * address that is checked is the address that is connected to: a name that answers "public" to the first lookup and
 * "127.0.0.1" to the second (DNS rebinding) is still refused. No proxy, no redirects (fetchSite follows them itself).
 */
export const pinnedFetch = ((input: string, init: { signal?: AbortSignal; headers?: Record<string, string> } = {}) => new Promise<Response>((resolve, reject) => {
  const u = new URL(input);
  const safeLookup = (host: string, opts: { all?: boolean }, cb: (err: Error | null, address: string | LookupAddress[], family?: number) => void) => {
    lookupCb(host, { all: true, verbatim: true }, (err, list) => {
      if (err) return cb(err, '');
      // IPv4 first: serverless hosts often have no IPv6 route, so an IPv6-first answer would fail to connect.
      const ok = list.filter((a) => !isPrivateAddress(a.address)).sort((a, b) => a.family - b.family);
      if (!ok.length || ok.length !== list.length) return cb(new AuditUrlError('Please enter the public address of your website'), '');
      if (opts.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family);
    });
  };
  const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { method: 'GET', headers: init.headers, lookup: safeLookup as never, signal: init.signal, agent: false }, (res: IncomingMessage) => {
    const headers = new Headers();
    for (const [k, v] of Object.entries(res.headers)) if (typeof v === 'string') headers.set(k, v);
    const status = res.statusCode ?? 502;
    const body = status === 204 || status === 304 ? null : (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>);
    resolve(new Response(body, { status: status < 200 || status > 599 ? 502 : status, headers }));
  });
  req.on('error', reject);
  req.end();
})) as unknown as typeof fetch;

async function defaultHome(s: Store): Promise<string | null> {
  const fixed = (process.env.AUDIT_ORG_ID ?? process.env.HELPDESK_ORG_ID ?? process.env.NETWORK_ORG_ID)?.trim();
  if (fixed && UUID.test(fixed)) return fixed;
  const find = (s as Store & { firstOrgWithAction?: (a: string) => Promise<string | null> }).firstOrgWithAction;
  return find ? find.call(s, 'network.home') : null;
}

export async function runAudit(request: Request, d: AuditDeps = {}): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 8_000) return form({}, 'That was too long.');
  const body = new URLSearchParams(raw);
  const v: Values = { site: body.get('site') ?? '', name: body.get('name') ?? '', email: body.get('email') ?? '', calls: body.get('calls') ?? '', job: body.get('job') ?? '' };
  if (body.get('company')) return form();
  const now = d.now ?? Date.now();
  const age = now - Number(body.get('t'));
  if (!Number.isFinite(age) || age < MIN_FILL_MS || age > MAX_AGE_MS) return form(v, 'Please check your details and press the button again.');
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (!auditLimiter.allow(visitor, now)) return form(v, 'You have run a lot of audits just now. Please try again in an hour.');
  let url: URL;
  try { url = normalizeSite(v.site ?? ''); } catch (e) { return form(v, e instanceof AuditUrlError ? e.message : 'Please check the address'); }
  const consent = body.get('consent') === 'yes';
  const email = (v.email ?? '').trim();
  if (consent && email && !EMAIL.test(email)) return form(v, 'Please check your email address.');
  let site;
  try {
    site = await fetchSite(url, d.resolve ?? defaultResolve, d.fetchImpl ?? pinnedFetch);
  } catch (e) {
    console.error('audit fetch failed', url.hostname, e instanceof Error ? `${e.name}: ${e.message}` : e);
    return form(v, e instanceof AuditUrlError ? e.message : 'We couldn\'t read that website. Please check the address.');
  }
  const calls = Number(v.calls) > 0 && Number(v.job) > 0 ? { callsPerWeek: Number(v.calls), avgJobValue: Number(v.job) } : null;
  const r = scoreAudit(url.hostname.replace(/^www\./, ''), readSignals(site), calls);
  let saved = false;
  if (consent && email && saveLimiter.allow(visitor, now)) {
    try {
      const s = (d.store ?? openStore)();
      const home = await (d.homeOrg ?? defaultHome)(s);
      // One lead per email and site a day, however often the form is sent (a marker event with a derived id).
      const marker = home ? await stableId(`audit.lead:${home}:${email.toLowerCase()}:${r.site}:${new Date(now).toISOString().slice(0, 10)}`) : '';
      const fresh = home ? await s.auditOnce({ id: marker, orgId: home, at: new Date(now).toISOString(), actor: 'Free AI Business Audit', action: 'audit.lead', taskId: null, detail: { site: r.site, summary: `Audit run for ${r.site}` } }) : false;
      if (home && !fresh) saved = true;
      if (home && fresh) {
        await addNewContact(s, home, {
          name: (v.name ?? '').trim().slice(0, 120) || email.split('@')[0], company: r.site, email, website: url.origin, source: 'website',
          sourceDetail: 'Free AI Business Audit', research: auditSummary(r), checkFirst: 'Email typed on a public form and not verified: confirm it is theirs before any outreach.', nextStep: 'Follow up on the audit and offer the 14-day free trial',
          value: calls ? missedCallLoss(calls).lostPerMonth : 0,
        }, 'Free AI Business Audit', `Audit lead: ${r.site} scored ${r.score}/100`);
        saved = true;
      }
    } catch (e) {
      console.error('audit lead not saved', e instanceof Error ? e.message : e);
    }
  }
  return report(r, publicConfig().bookingUrl, saved);
}

/**
 * GET /audit?site=… (the landing page's audit box) runs the audit straight away, with no lead saved: the report offers
 * the full form for the calculator and a follow-up. Same limits as the form.
 */
export async function quickAudit(request: Request, d: AuditDeps = {}): Promise<Response> {
  const site = (new URL(request.url).searchParams.get('site') ?? '').trim().slice(0, 300);
  if (!site) return form();
  const now = d.now ?? Date.now();
  const visitor = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (!auditLimiter.allow(visitor, now)) return form({ site }, 'You have run a lot of audits just now. Please try again in an hour.');
  let url: URL;
  try { url = normalizeSite(site); } catch (e) { return form({ site }, e instanceof AuditUrlError ? e.message : 'Please check the address'); }
  try {
    const fetched = await fetchSite(url, d.resolve ?? defaultResolve, d.fetchImpl ?? pinnedFetch);
    return report(scoreAudit(url.hostname.replace(/^www\./, ''), readSignals(fetched), null), publicConfig().bookingUrl, false);
  } catch (e) {
    console.error('audit fetch failed', url.hostname, e instanceof Error ? `${e.name}: ${e.message}` : e);
    return form({ site }, e instanceof AuditUrlError ? e.message : 'We couldn\'t read that website. Please check the address.');
  }
}

export const GET = handle((request) => quickAudit(request));
export const POST = handle((request) => runAudit(request));
