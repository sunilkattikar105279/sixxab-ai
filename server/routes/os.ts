// The Business OS for the signed-in business (sixxab.ai/app, "Business OS" tab).
// GET  /api/os → { access, plans, inbox, reviews, reviewsDue, pages, editions, applied, links }
// POST /api/os { action, ... }
//   trial { plan }                          start the one 14-day free trial (no card, nothing charged)
//   plan { orgId, plan, currency, on }      admins only: switch a paid plan on or off (also sets the invoice plan)
//   edition { edition }                     apply HVAC or dental/clinic: front desk, review ask and a page draft
//   page.save { page }   page.publish { id, on }
//   reviews.settings { reviewUrl, ask }   review.add { review }   review.show { id, show }
//   review.reply { id, text, posted }      review.request { contactId, channel, message, sent }
//   checkout { plan: employee|team|partner, provider: stripe|paypal|razorpay } → { url }   pay for a self-serve plan
//   checkout.confirm { provider, ref }      record a finished checkout when the browser comes back (webhooks also do)
//   booking.create                          make the built-in booking page (/q/<id>) when there is no booking link
//   quote.create { contactId, quote }  quote.sent { id }   lead to cash: a customer quote link, accept and sign
//   studio.draft { words } → { card }       Agent Studio: plain words to a job card (not saved)
//   studio.save { card }   studio.switch { id, on }   save, pause or resume a custom agent
//   partner.profile { profile }             Partner plan: brand, logo, colour, domain, offer, usage markup (claims a join code)
//   partner.leave                           this business stops working with its partner
//   partner.join { code }                   this business becomes a partner's client (starter kit: 60-day AI Team trial)
//   admins only: partner.share { orgId, pct }, partner.payout { orgId, month, amount, currency }
//   wallet.cap { cap }                      the owner's monthly usage cap (null removes it)
//   admins only: wallet.topup { orgId, amount, note }, guarantee.apply { orgId, month },
//                outcome.terms { orgId, on, perBooking, currency, countShowsOnly }, outcome.billed { orgId, month }
// Nothing here sends a message or spends money: requests and replies are drafts the owner sends, or hands to an agent
// whose send waits for approval. Publishing a page is the owner's own action and is audited.
import { activatePlan, dueTrialMail, getOsPayable, hasModule, loadAccess, markTrialMail, OS_PLAN_EVENTS, OS_PLANS, startTrial, trialMail, type OsAccess, type OsModule } from '../../core/os-plans.js';
import { createQuote, loadQuotes, markSent } from '../../core/os-quotes.js';
import { bookingLink, ensureBookingLink } from '../../core/os-links.js';
import { confirmPaypalSubscription, confirmRazorpaySubscription, confirmStripeSession, createPaypalSubscription, createRazorpaySubscription, createStripeCheckout, paymentSetup, type PayEnv } from '../../core/payments.js';
import { mailEnabled, sendMail } from '../mail.js';
import { applyGuaranteeCredit, computeOutcomes, computeOutcomeTerms, guaranteeReview, GUARANTEE_EVENTS, kpiBoard, lastMonths, loadWallet, markOutcomeBilled, monthOf, outcomeBill, OUTCOME_EVENTS, setCap, setOutcomeTerms, topUp } from '../../core/os-revenue.js';
import { loadAppt } from '../../core/appointments.js';
import { loadPlan } from '../../core/billing.js';
import { editionById } from '../../core/os-editions.js';
import { draftFromWords, goalFor, loadStudio, saveCard, switchCard, workflowMap } from '../../core/os-studio.js';
import { earnings, joinPartner, leavePartner, loadPartner, partnerClients, partnerOf, partnerOffer, recordPayout, savePartnerProfile, setShare } from '../../core/os-partner.js';
import { OsError } from '../../core/os-errors.js';
import { buildInbox } from '../../core/os-inbox.js';
import { addReview, draftReply, loadReviews, recordRequest, requestMessage, requestsDue, saveReply, saveReviewSettings, showReview } from '../../core/os-reviews.js';
import { loadPages, savePage, setPageStatus } from '../../core/os-pages.js';
import { applyEdition, appliedEditions, EDITIONS } from '../../core/os-editions.js';
import { loadCrm } from '../../core/crm.js';
import { loadSupport } from '../../core/support.js';
import { isHealthcare, loadBusinessProfile } from '../../core/profile.js';
import { ensureLeadForm } from '../../core/leads.js';
import type { Store } from '../../core/store.js';
import { handle, HttpError, json, readJson, requireAdmin, requireUser } from '../context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function need(a: OsAccess, m: OsModule): void {
  if (!hasModule(a, m)) throw new HttpError(402, a.trialUsed ? `This needs a paid plan. You are on ${a.plan.name}.` : 'This comes with AI Employee and above. Start your free 14-day trial to use it.');
}

/** Phase 2: outcomes and KPIs for this month and last, the wallet, the guarantee and pay-per-booking. */
export async function revenueState(store: Store, orgId: string, now = Date.now()) {
  const [crm, appt, quotes, reviews, plan, wallet, guaranteeEv, outcomeEv, applied, usage, tasks] = await Promise.all([
    loadCrm(store, orgId, now), loadAppt(store, orgId), loadQuotes(store, orgId), loadReviews(store, orgId), loadPlan(store, orgId), loadWallet(store, orgId, now),
    store.listAuditByActions(orgId, GUARANTEE_EVENTS), store.listAuditByActions(orgId, OUTCOME_EVENTS), appliedEditions(store, orgId),
    store.listAuditByActions(orgId, ['model.usage']), store.listTasks(orgId, `${lastMonths(2, now)[1]}-01T00:00:00Z`),
  ]);
  const kpiTargets = applied.map((id) => editionById(id)?.kpis ?? []).flat();
  const months = lastMonths(2, now).map((month) => {
    const o = computeOutcomes({ contacts: crm.contacts, appts: appt.appts, quotes, reviews: reviews.reviews, currency: plan?.currency,
      agentTasks: tasks.filter((t) => t.status === 'done' && (t.updatedAt ?? t.createdAt ?? '').startsWith(month)).length,
      aiCostUsd: usage.filter((e) => e.at.startsWith(month)).reduce((n, e) => n + Number(e.detail.costUsd ?? 0), 0) }, month);
    return { outcomes: o, kpis: kpiBoard(o, kpiTargets), guarantee: guaranteeReview(crm.contacts, month, plan?.monthlyFee ?? 0, guaranteeEv.map((e) => String(e.detail.month)), now) };
  });
  const { terms, billed } = computeOutcomeTerms(outcomeEv);
  const bills = terms?.on ? lastMonths(2, now).map((month) => ({ month, ...outcomeBill(terms, appt.appts, month), billed: billed.includes(month) })) : [];
  return { months, wallet, plan: plan ? { name: plan.name, monthlyFee: plan.monthlyFee, currency: plan.currency } : null, outcomeTerms: terms, outcomeBills: bills };
}

/** Phase 4: the owner's custom agents (with the task each runs with) and the map of what runs in the business. */
export async function studioState(store: Store, orgId: string, access: OsAccess, c: { booking: boolean; reviewLink: boolean; pagesLive: number }) {
  const cards = await loadStudio(store, orgId);
  const pay = paymentSetup(process.env as PayEnv);
  const ctx = { phoneReady: Boolean(process.env.TWILIO_ACCOUNT_SID?.trim()), bookingReady: c.booking, reviewLink: c.reviewLink, pagesLive: c.pagesLive, payReady: pay.stripe.connected || pay.razorpay.connected || pay.paypal.connected };
  return { studio: cards.map((x) => ({ ...x, task: goalFor(x) })), workflows: workflowMap(access, ctx, cards) };
}

/** Phase 3: this business's own partner account (if on the Partner plan) and the partner it belongs to (if any). */
export async function partnerState(store: Store, orgId: string, origin: string, now = Date.now()) {
  const [own, mine, access] = await Promise.all([loadPartner(store, orgId), partnerOf(store, orgId), loadAccess(store, orgId, now)]);
  const month = monthOf(now);
  const nameOf = async (id: string) => (await loadBusinessProfile(store, id))?.name?.trim() || 'Unnamed business';
  const clients = own.profile ? await partnerClients(store, orgId, nameOf, month) : [];
  return {
    profile: own.profile, code: own.code, joinUrl: own.code ? `${origin}/join/${own.code}` : null, sharePct: own.sharePct,
    clients: clients.slice(0, 100), earnings: earnings(clients, own.sharePct, access.status === 'active'), partnerActive: access.status === 'active', payouts: own.payouts.slice(-12).reverse(),
    offer: own.profile ? partnerOffer(own.profile) : null,
    starterLeft: access.status === 'active' ? Math.max(0, 3 - own.seatsUsed) : 0,
    belongsTo: mine?.profile ? { brand: mine.profile.brand, supportEmail: mine.profile.supportEmail, website: mine.profile.website, color: mine.profile.color } : null,
  };
}

/** Everything the Business OS screen shows. Exported with the store as a parameter for tests. */
export async function osState(store: Store, orgId: string, origin: string, now = Date.now()) {
  const [access, crm, support, profile, pages, applied, booking, quotes] = await Promise.all([
    loadAccess(store, orgId, now), loadCrm(store, orgId, now), loadSupport(store, orgId), loadBusinessProfile(store, orgId), loadPages(store, orgId), appliedEditions(store, orgId), bookingLink(store, orgId), loadQuotes(store, orgId),
  ]);
  const pay = paymentSetup(process.env as PayEnv);
  const health = isHealthcare(profile);
  const reviews = await loadReviews(store, orgId, health);
  const business = profile?.name?.trim() || 'your business';
  const due = requestsDue(crm.contacts, reviews, now).slice(0, 25).map((c) => ({ id: c.id, name: c.name, email: Boolean(c.email), phone: Boolean(c.phone), message: requestMessage(reviews.settings, business, c.name) }));
  return {
    access, plans: OS_PLANS, business, healthcare: health,
    inbox: hasModule(access, 'inbox') ? buildInbox(crm.contacts, support.tickets, now) : null,
    reviews: { ...reviews, drafts: Object.fromEntries(reviews.reviews.filter((r) => !r.reply).map((r) => [r.id, draftReply(r, business, health)])) },
    reviewsDue: due,
    pages: pages.map((p) => ({ ...p, url: `${origin}/w/${p.slug}` })),
    editions: EDITIONS.map(({ page: _page, ...e }) => e), applied,
    links: { booking: booking?.url ?? null, bookingBuiltIn: booking?.builtIn ?? false, audit: `${origin}/audit` },
    pay: { stripe: pay.stripe.connected, paypal: pay.paypal.connected, razorpay: pay.razorpay.connected },
    quotes: quotes.slice(0, 50).map((q) => ({ ...q, url: `${origin}/quote/${q.token}` })),
    revenue: await revenueState(store, orgId, now),
    partner: await partnerState(store, orgId, origin, now),
    ...(await studioState(store, orgId, access, { booking: Boolean(booking), reviewLink: Boolean(reviews.settings.reviewUrl), pagesLive: pages.filter((p) => p.status === 'published').length })),
    deals: crm.contacts.filter((c) => !['won', 'lost'].includes(c.stage)).slice(0, 200).map((c) => ({ id: c.id, name: c.name, company: c.company })),
  };
}

interface Body { action?: string; [k: string]: unknown }

export async function osAction(store: Store, orgId: string, label: string, b: Body, origin: string, isAdmin: () => void): Promise<unknown> {
  const access = await loadAccess(store, orgId);
  const str = (k: string) => String(b[k] ?? '');
  // Admin actions name the business they act on; a missing one means the admin's own.
  const target = () => { const t = str('orgId') || orgId; if (!UUID.test(t)) throw new HttpError(400, 'Pick a business'); return t; };
  switch (b.action) {
    case 'trial': {
      const a = await startTrial(store, orgId, str('plan'), label);
      await sendTrialMail(store, orgId, origin).catch((e) => console.error('trial welcome email failed', e instanceof Error ? e.message : e));
      return { access: a };
    }
    case 'checkout': {
      const payable = getOsPayable(`os-${str('plan')}`);
      if (!payable) throw new HttpError(400, 'Pick AI Employee, AI Team or Partner');
      // One paid subscription at a time, so two never bill together: changing plan goes through us for now.
      if (access.status === 'active') throw new HttpError(409, `You're already on ${access.plan.name}. To change plan, write to support and we'll switch it without a double charge.`);
      const env = process.env as PayEnv, back = `${origin}/app?tab=os`, cancelUrl = `${back}&os=cancelled`;
      const opened = b.provider === 'stripe' ? await createStripeCheckout(env, { planId: payable.id, orgId, email: label.includes('@') ? label : undefined, successUrl: `${back}&os=stripe&ref={CHECKOUT_SESSION_ID}`, cancelUrl })
        : b.provider === 'paypal' ? await createPaypalSubscription(env, { planId: payable.id, orgId, returnUrl: `${back}&os=paypal`, cancelUrl })
          : b.provider === 'razorpay' ? await createRazorpaySubscription(env, { planId: payable.id, orgId })
            : (() => { throw new HttpError(400, 'Pay by card, PayPal or Razorpay'); })();
      await store.audit({ id: crypto.randomUUID(), orgId, at: new Date().toISOString(), actor: label, action: 'os.checkout', taskId: null, detail: { provider: b.provider, plan: payable.id, ref: opened.id, summary: `Opened ${String(b.provider)} checkout for ${payable.name}` } });
      return { url: opened.url, ref: opened.id };
    }
    case 'checkout.confirm': {
      const env = process.env as PayEnv, ref = str('ref');
      const paid = b.provider === 'stripe' ? await confirmStripeSession(store, env, orgId, ref, label)
        : b.provider === 'paypal' ? await confirmPaypalSubscription(store, env, orgId, ref, label)
          : b.provider === 'razorpay' ? await confirmRazorpaySubscription(store, env, orgId, ref, label)
            : (() => { throw new HttpError(400, 'Unknown payment provider'); })();
      return { paid, access: await loadAccess(store, orgId) };
    }
    case 'booking.create': return { booking: await ensureBookingLink(store, orgId, origin, label) };
    case 'quote.create': {
      const c = (await loadCrm(store, orgId)).contacts.find((x) => x.id === str('contactId'));
      if (!c) throw new HttpError(404, 'Pick a deal from your CRM');
      const q = await createQuote(store, orgId, c, (b.quote ?? {}) as Record<string, unknown>, label);
      return { quote: { ...q, url: `${origin}/quote/${q.token}` } };
    }
    case 'quote.sent': await markSent(store, orgId, str('id'), label); return { ok: true };
    case 'studio.draft': return { card: draftFromWords(str('words')) };
    case 'studio.save': return { card: await saveCard(store, orgId, access, (b.card ?? {}) as Record<string, unknown>, label) };
    case 'studio.switch': await switchCard(store, orgId, str('id'), b.on !== false, label); return { ok: true };
    case 'partner.profile': return { partner: await savePartnerProfile(store, orgId, (b.profile ?? {}) as Record<string, unknown>, label) };
    case 'partner.join': {
      const r = await joinPartner(store, orgId, str('code'), label, (days) => startTrial(store, orgId, 'team', label, Date.now(), days));
      if (r.starter) await sendTrialMail(store, orgId, origin).catch((e) => console.error('starter trial email failed', e instanceof Error ? e.message : e));
      return r;
    }
    case 'partner.leave': await leavePartner(store, orgId, label); return { ok: true };
    case 'partner.share': { isAdmin(); await setShare(store, target(), Number(b.pct), label); return { ok: true }; }
    case 'partner.payout': { isAdmin(); await recordPayout(store, target(), str('month'), Number(b.amount), b.currency === 'INR' ? 'INR' : 'USD', label); return { ok: true }; }
    case 'wallet.cap': return { wallet: await setCap(store, orgId, b.cap == null || b.cap === '' ? null : Number(b.cap), label) };
    case 'wallet.topup': { isAdmin(); const t = target(); return { wallet: await topUp(store, t, Number(b.amount), str('note'), label) }; }
    case 'guarantee.apply': {
      isAdmin();
      const t = target(), month = str('month');
      const r = (await revenueState(store, t)).months.find((m) => m.guarantee.month === month)?.guarantee;
      if (!r) throw new HttpError(400, 'Pick this month or last month');
      const plan = await loadPlan(store, t);
      await applyGuaranteeCredit(store, t, r, plan?.currency ?? 'USD', label);
      return { ok: true };
    }
    case 'outcome.terms': { isAdmin(); return { terms: await setOutcomeTerms(store, target(), b, label) }; }
    case 'outcome.billed': {
      isAdmin();
      const t = target(), month = str('month');
      const bill = (await revenueState(store, t)).outcomeBills.find((x) => x.month === month);
      if (!bill) throw new HttpError(400, 'Pay per booking is not on for this business, or pick this month or last month');
      const { terms } = computeOutcomeTerms(await store.listAuditByActions(t, OUTCOME_EVENTS));
      await markOutcomeBilled(store, t, month, bill.count, bill.amount, terms?.currency ?? 'USD', label);
      return { ok: true };
    }
    case 'plan': {
      isAdmin();
      const target = str('orgId');
      if (!UUID.test(target)) throw new HttpError(400, 'Pick a business');
      return { access: await activatePlan(store, target, str('plan'), b.currency === 'INR' ? 'INR' : 'USD', b.on !== false, label) };
    }
    case 'edition': {
      const profile = await loadBusinessProfile(store, orgId);
      const r = await applyEdition(store, orgId, str('edition'), profile?.name?.trim() || 'Your business', (profile?.location ?? '').split(',')[0].trim(), label, access.limits.editions);
      // A starter page at a free address (the business and city, then with the trade, then numbered), with a lead form.
      const existing = await loadPages(store, orgId);
      let page = null, pageNote = '';
      if (existing.length >= access.limits.pages) pageNote = 'Your plan\'s pages are all in use, so no starter page was added.';
      else {
        await ensureLeadForm(store, orgId, origin, label);
        const base = r.pageDraft.slug.slice(0, 30) || r.edition;
        for (const slug of [base, `${base}-${r.edition}`, `${base}-${r.edition}-2`, `${base}-${r.edition}-3`]) {
          if (existing.some((p) => p.slug === slug)) continue;
          try { page = await savePage(store, orgId, { ...r.pageDraft, slug }, label, access.limits.pages); break; } catch (e) { if (!(e instanceof OsError)) throw e; pageNote = e.message; }
        }
      }
      return { applied: r.edition, page, pageNote: page ? '' : pageNote };
    }
    case 'page.save': {
      const page = (b.page ?? {}) as Record<string, unknown>;
      // A new page gets the business's lead form so the page's "Send a message" button works.
      await ensureLeadForm(store, orgId, origin, label);
      return { page: await savePage(store, orgId, page, label, access.limits.pages) };
    }
    case 'page.publish': return { page: await setPageStatus(store, orgId, str('id'), b.on !== false, label, access.limits.pages) };
    case 'reviews.settings': need(access, 'reviews'); await saveReviewSettings(store, orgId, b, label); return { ok: true };
    case 'review.add': need(access, 'reviews'); return { id: await addReview(store, orgId, (b.review ?? {}) as Record<string, unknown>, label) };
    case 'review.show': need(access, 'reviews'); await showReview(store, orgId, str('id'), b.show === true, label); return { ok: true };
    case 'review.reply': need(access, 'reviews'); await saveReply(store, orgId, str('id'), str('text'), b.posted === true, label); return { ok: true };
    case 'review.request': {
      need(access, 'reviews');
      const c = (await loadCrm(store, orgId)).contacts.find((x) => x.id === str('contactId'));
      if (!c) throw new HttpError(404, 'Customer not found');
      const month = new Date().toISOString().slice(0, 7);
      const sentThisMonth = (await loadReviews(store, orgId)).requests.filter((q) => q.at.startsWith(month)).length;
      if (sentThisMonth >= access.limits.reviewRequestsPerMonth) throw new HttpError(402, 'You have used this month\'s review requests on your plan');
      await recordRequest(store, orgId, c, str('message'), str('channel') as 'email', b.sent === true, label);
      return { ok: true };
    }
    default: throw new HttpError(400, 'Unknown action');
  }
}

/** Sends the trial email that is due now for this business, if email is set up. Returns whether one went out. */
export async function sendTrialMail(store: Store, orgId: string, origin: string, now = Date.now(), mailer: typeof sendMail = sendMail): Promise<boolean> {
  // A real sender address is needed: the test sender can't reach customers, and a lost email must not count as sent.
  if (!mailEnabled(process.env) || !process.env.MAIL_FROM?.trim()) return false;
  const due = dueTrialMail(await store.listAuditByActions(orgId, OS_PLAN_EVENTS), now);
  if (!due) return false;
  const business = (await loadBusinessProfile(store, orgId))?.name?.trim() || 'your business';
  const brand = (await partnerOf(store, orgId))?.profile?.brand;
  const m = trialMail(due.stage, due.access, business, `${origin}/app?tab=os`, brand);
  const r = await mailer({ to: [due.to], ...m }, process.env, fetch);
  // Marked only once it went out, so a failure is tried again on the next run.
  if (r.sent) await markTrialMail(store, orgId, due.stage);
  return r.sent;
}

const originOf = (request: Request) => new URL(request.url).origin.replace(/^http:\/\/(?!localhost)/, 'https://');

export const GET = handle(async (request) => {
  const { orgId, store } = await requireUser(request);
  return json(await osState(store, orgId, originOf(request)));
});

export const POST = handle(async (request) => {
  const { orgId, label, store } = await requireUser(request);
  const b = await readJson<Body>(request, 60_000);
  try {
    return json(await osAction(store, orgId, label, b, originOf(request), () => requireAdmin(label)));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    // Only problems with the request are shown; anything else (a database error) stays in the server log.
    if (e instanceof OsError) throw new HttpError(400, e.message);
    throw e;
  }
});
