// Partner pages (public, no scripts): sixxab.ai/partners, the partner program, and sixxab.ai/join/<code>, a partner's
// own branded invitation (vercel.json rewrites both to ?route=partners). The join page sends the visitor to sign in with
// the code; the Business OS tab then asks them to confirm joining (nothing links a business without its own click).
import { codeOwner, loadPartner, partnerOffer, DEFAULT_SHARE_PCT, STARTER_DAYS, STARTER_SEATS } from '../../core/os-partner.js';
import { planById } from '../../core/os-plans.js';
import { esc } from '../../core/os-pages.js';
import type { Store } from '../../core/store.js';
import { handle, store } from '../context.js';
import { publicPage } from '../public-page.js';

const partnerPlan = planById('partner')!;

export function programPage(): Response {
  return publicPage('SIXXAB Partner Program: your brand, our AI team', `
<p class="kicker">SIXXAB Partner Program</p><h1>Sell the AI-powered business operating system under your own brand</h1>
<p class="lede">For agencies, consultants and CxO Network members. Your clients get an AI receptionist, inbox, reviews, website pages, quotes and agents. You keep the relationship and earn every month.</p>
<div class="card"><h2>What you get</h2><ul>
<li>Your brand on client pages and emails: name, logo, colour, support email and your own domain</li>
<li>A client list with each client's plan, trial and payments</li>
<li>${DEFAULT_SHARE_PCT}% revenue share on what your clients pay, paid monthly</li>
<li>Your own markup on texts, calls and emails</li>
<li>Starter kit: your first ${STARTER_SEATS} clients get a ${STARTER_DAYS}-day AI Team trial</li>
<li>Everything in AI Team for your own business</li></ul>
<p><strong>$${partnerPlan.usd}</strong> a month (₹${(partnerPlan.inr ?? 0).toLocaleString('en-IN')} in India), with a 14-day free trial and no card.</p>
<div class="btns"><a class="btn" href="/login?next=trial">Start your free partner trial</a><a class="btn alt" href="mailto:support@sunilkattikar.com?subject=SIXXAB%20Partner%20Program">Talk to us first</a></div></div>
<div class="card"><h2>How it works</h2><ol>
<li>Start the Partner trial and add your brand in the Business OS tab.</li>
<li>Share your join link. Each business that signs up with it becomes your client.</li>
<li>Set up their industry edition, pages and booking link. SIXXAB's agents do the daily work; every customer message and every payment still waits for the business's yes.</li>
<li>Get your revenue share each month.</li></ol></div>
<div class="card"><h2>Partner terms in brief</h2><ul>
<li>Month to month. Cancel any time; your clients keep their accounts.</li>
<li>Revenue share is on payments SIXXAB actually receives, after refunds and credits, paid out by the 15th of the next month.</li>
<li>You may not promise results or use SIXXAB to send messages people did not agree to receive (SMS, calling and WhatsApp rules apply).</li>
<li>Healthcare clients: business and scheduling data only, no patient records.</li>
<li>The full partner agreement is sent before your first payout.</li></ul></div>
<p class="muted">Questions? <a href="/#contact">Reach us your way</a>.</p>`, 200, { description: 'Sell the AI-powered business operating system under your own brand. Revenue share, your own markup and 3 free client seats for 60 days.', canonical: 'https://sixxab.ai/partners' });
}

export async function joinPage(s: Store, code: string): Promise<Response> {
  const c = code.toUpperCase();
  const org = await codeOwner(s, c);
  const p = org ? (await loadPartner(s, org)).profile : null;
  if (!p) return publicPage('Invitation not found', '<div class="card"><h1>This invitation link isn\'t valid</h1><p>Ask your partner for a new link, or <a href="/">visit SIXXAB AI</a>.</p></div>', 404, { index: false });
  const offer = partnerOffer(p);
  const logo = p.logoUrl ? `<img src="${esc(p.logoUrl)}" alt="${esc(p.brand)}" width="160" height="48" style="height:48px;width:auto;max-width:200px;object-fit:contain">` : '';
  const plans = offer.plans.map((x) => `<li><strong>${esc(x.name)}</strong>: ${x.usd ? `$${x.usd}/month${x.inr ? ` (₹${x.inr.toLocaleString('en-IN')} in India)` : ''}` : 'free'} · ${esc(x.features.slice(0, 2).join(', '))}</li>`).join('');
  return publicPage(`${p.brand} invites you to your AI business operating system`, `
${logo}<p class="kicker">${esc(p.brand)} · powered by SIXXAB AI</p>
<h1>Every customer answered. Every deal followed up.</h1>
<p class="lede">${esc(p.brand)} sets up your AI receptionist, inbox, reviews, website and quotes, and supports you personally.</p>
<div class="card"><h2>Plans</h2><ul>${plans}</ul>
<div class="btns"><a class="btn" style="background:${esc(p.color)}" href="/login?next=trial&partner=${encodeURIComponent(c)}">Start free with ${esc(p.brand)}</a>
${p.supportEmail ? `<a class="btn alt" href="mailto:${esc(p.supportEmail)}">Email ${esc(p.brand)}</a>` : ''}</div>
<p class="muted">No card needed. Nothing reaches your customers or spends money until you say yes.</p></div>`, 200, { index: false });
}

export async function showPartners(request: Request, s: Store): Promise<Response> {
  const u = new URL(request.url);
  const code = (u.searchParams.get('code') ?? '').trim();
  return code ? joinPage(s, code) : programPage();
}

export const GET = handle((request) => showPartners(request, store()));
