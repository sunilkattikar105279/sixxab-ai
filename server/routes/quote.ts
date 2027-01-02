// The customer's quote page: sixxab.ai/quote/<token> (vercel.json rewrites to ?route=quote&t=<token>). No sign-in: the
// token is a private link the business sends. GET shows the quote, its status, the business's payment and booking links;
// POST accepts (typed full name + agree box) or declines, once. Plain HTML, no scripts, never indexed.
import { answerQuote, expired, findQuote, type Quote } from '../../core/os-quotes.js';
import { esc } from '../../core/os-pages.js';
import { OsError } from '../../core/os-errors.js';
import { loadBusinessProfile } from '../../core/profile.js';
import { bookingLink } from '../../core/os-links.js';
import { GuestLimiter } from '../../core/brandchat.js';
import type { Store } from '../../core/store.js';
import { handle, store } from '../context.js';
import { publicPage } from '../public-page.js';

const limiter = new GuestLimiter(10, 20_000);
const page = (title: string, body: string, status = 200) => publicPage(title, body, status, { index: false });
const gone = () => page('Quote not found', '<div class="card"><h1>This quote link isn\'t valid</h1><p>Please ask the business for a new link.</p></div>', 404);
const amount = (n: number, c: string) => new Intl.NumberFormat(c === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: c, maximumFractionDigits: 2 }).format(n);
const safe = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; } };

function view(q: Quote, business: string, booking: string, token: string, error = '', now = Date.now()): Response {
  const rows = q.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="n">${i.qty}</td><td class="n">${amount(i.price, q.currency)}</td><td class="n">${amount(i.qty * i.price, q.currency)}</td></tr>`).join('');
  const status = q.status === 'accepted' ? `<span class="pill">Accepted by ${esc(q.signedName)} on ${new Date(q.answeredAt ?? '').toDateString()}</span>`
    : q.status === 'declined' ? '<span class="pill no">Declined</span>' : expired(q, now) ? '<span class="pill no">Expired</span>' : `<span class="pill">Valid until ${esc(q.validUntil)}</span>`;
  const pay = q.payUrl && safe(q.payUrl) ? `<a class="btn" href="${esc(safe(q.payUrl))}" rel="noopener">Pay ${amount(q.total, q.currency)}</a>` : '';
  const book = booking && safe(booking) ? `<a class="btn alt" href="${esc(safe(booking))}" rel="noopener">Book a time</a>` : '';
  const open = (q.status === 'draft' || q.status === 'sent') && !expired(q, now);
  const form = open ? `<form class="card" method="post" action="/quote/${token}">
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
<h2>Accept this quote</h2>
<label>Your full name<input name="name" autocomplete="name" maxlength="120" required></label>
<label class="check"><input type="checkbox" name="agree" value="yes" required> <span>I accept this quote and its terms from ${esc(business)}. Typing my name counts as my signature.</span></label>
<input type="hidden" name="t" value="${Date.now()}"><div class="btns"><button type="submit" name="answer" value="accept">Accept and sign</button></div>
</form><form method="post" action="/quote/${token}"><input type="hidden" name="t" value="${Date.now()}"><button class="btn alt" type="submit" name="answer" value="decline">Decline</button></form>` : '';
  return page(`${q.title} from ${business}`, `
<p class="kicker">${esc(business)}</p><h1>${esc(q.title)}</h1><p class="muted">For ${esc(q.customer)} · ${status}</p>
<div class="card"><table><thead><tr><th>Item</th><th class="n">Qty</th><th class="n">Price</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr class="total"><td colspan="3">Total</td><td class="n">${amount(q.total, q.currency)}</td></tr></tfoot></table>
${q.terms ? `<h2>Terms</h2><p>${esc(q.terms).replace(/\n/g, '<br>')}</p>` : ''}
${q.status === 'accepted' && (pay || book) ? `<div class="btns">${pay}${book}</div>` : ''}</div>
${form}
<p class="muted">Payments go straight to ${esc(business)}. Questions? Reply to the message this link came in.</p>`, error ? 400 : 200);
}

async function load(s: Store, token: string) {
  const f = await findQuote(s, token);
  if (!f) return null;
  const [profile, link] = await Promise.all([loadBusinessProfile(s, f.orgId), bookingLink(s, f.orgId)]);
  return { ...f, business: profile?.name?.trim() || 'the business', booking: link?.url ?? '' };
}

const tokenOf = (request: Request) => { const u = new URL(request.url); return (u.searchParams.get('t') ?? u.pathname.split('/').pop() ?? '').toLowerCase(); };

export async function showQuote(request: Request, s: Store): Promise<Response> {
  const token = tokenOf(request);
  const f = await load(s, token);
  return f ? view(f.quote, f.business, f.booking, token) : gone();
}

export async function postQuote(request: Request, s: Store, now = Date.now()): Promise<Response> {
  const token = tokenOf(request);
  const raw = await request.text();
  if (raw.length > 4_000) return gone();
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  // Checked before anything is read, per visitor and link.
  if (!limiter.allow(`${ip}|${token.slice(0, 8)}`, now)) return page('Please wait', '<div class="card"><h1>Too many tries</h1><p>Please wait a while and try again.</p></div>', 429);
  const f = await load(s, token);
  if (!f) return gone();
  const body = new URLSearchParams(raw);
  const accept = body.get('answer') !== 'decline';
  if (accept && body.get('agree') !== 'yes') return view(f.quote, f.business, f.booking, token, 'Tick the box to accept');
  try {
    const q = await answerQuote(s, token, accept, body.get('name') ?? '', ip, now);
    return view(q, f.business, f.booking, token, '', now);
  } catch (e) {
    if (e instanceof OsError) return view(f.quote, f.business, f.booking, token, e.message, now);
    throw e;
  }
}

export const GET = handle((request) => showQuote(request, store()));
export const POST = handle((request) => postQuote(request, store()));
