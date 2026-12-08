// SIXXAB Brands plans in the workspace: Start, Grow and Scale at their monthly prices, paid in rupees on Razorpay (UPI
// AutoPay, card or netbanking) or in US dollars by card or PayPal. Shown to businesses that came from the brands page or
// already have a brand plan. Checkout opens only when a provider is connected; until then each button says why it can't.
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/auth';
import { clearPickedBrandPlan, pickedBrandPlan } from '../lib/brandstart';
import type { BrandBilling, BrandPlan } from '../../core/brandplans';
import { BRAND_MILESTONES, type BrandMilestone } from '../../core/brandmilestones';
import type { PaySetup } from '../../core/payments';
import { Spinner } from './ui';
import { useLoad } from './useLoad';
import { money } from './AgentRun';

interface View extends BrandBilling { plans: BrandPlan[]; currency: 'INR' | 'USD'; providers: PaySetup; show: boolean; milestones?: BrandMilestone[] }
type Provider = 'stripe' | 'paypal' | 'razorpay';

const CHECKOUT_HOSTS = /^https:\/\/(checkout\.stripe\.com|(www\.)?(sandbox\.)?paypal\.com|rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function BrandPlans() {
  const { data, error, reload } = useLoad<View>('/api/brandplans');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [usd, setUsd] = useState<boolean | null>(null);
  const [picked] = useState(() => pickedBrandPlan());
  const returned = useRef(false);

  // Coming back from Stripe or PayPal: record the payment once, then tidy the address bar.
  useEffect(() => {
    if (returned.current) return;
    returned.current = true;
    const q = new URLSearchParams(location.search);
    const from = q.get('brands');
    if (!from) return;
    history.replaceState(null, '', location.pathname);
    if (from === 'cancelled') { setNotice('Checkout was cancelled. Nothing was charged.'); return; }
    const provider = from === 'stripe' ? 'stripe' : from === 'paypal' ? 'paypal' : '';
    const ref = provider === 'stripe' ? q.get('ref') : q.get('subscription_id');
    if (!provider || !ref) return;
    setBusy('confirm');
    api<{ paid: boolean }>('/api/brandplans', { method: 'POST', body: JSON.stringify({ action: 'confirm', provider, ref }) })
      .then((r) => { if (r.paid) clearPickedBrandPlan(); setNotice(r.paid ? 'Payment received. Your SIXXAB Brands plan is active.' : 'The payment is still processing. This updates once it clears.'); reload(); })
      .catch((e: Error) => setMsg(e.message))
      .finally(() => setBusy(null));
  }, [reload]);

  if (error || !data || (!data.show && !picked)) return null;
  const current = data.subscription?.status === 'active' ? data.subscription : null;
  const inr = usd === null ? data.currency === 'INR' : !usd;
  const { stripe, paypal } = data.providers;
  const rzp = data.providers.razorpay ?? { connected: false, mode: null, note: '' };
  const used = inr ? [rzp] : [stripe, paypal];
  const testOnly = used.some((p) => p.connected && p.mode === 'test');
  const pending = data.pendingRazorpay;
  const pendingPlan = pending ? data.plans.find((p) => p.id === pending.planId) : undefined;

  async function checkout(planId: string, provider: Provider) {
    setBusy(`${planId}:${provider}`); setMsg(null);
    try {
      const r = await api<{ url: string }>('/api/brandplans', { method: 'POST', body: JSON.stringify({ action: 'checkout', planId, provider }) });
      if (!CHECKOUT_HOSTS.test(r.url)) throw new Error('The checkout page address looked wrong, so it was not opened.');
      location.assign(r.url);
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not open checkout.'); setBusy(null); }
  }

  async function mark(milestone: BrandMilestone) {
    setBusy(`m:${milestone}`); setMsg(null);
    try { await api('/api/brandplans', { method: 'POST', body: JSON.stringify({ action: 'milestone', milestone }) }); reload(); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save that.'); } finally { setBusy(null); }
  }

  // Razorpay's page has no way back to the app, so the owner checks the payment here (the webhook records it too).
  async function checkRazorpay(ref: string) {
    setBusy('rzp'); setMsg(null);
    try {
      const r = await api<{ paid: boolean }>('/api/brandplans', { method: 'POST', body: JSON.stringify({ action: 'confirm', provider: 'razorpay', ref }) });
      if (r.paid) clearPickedBrandPlan();
      setNotice(r.paid ? 'Payment received. Your SIXXAB Brands plan is active.' : 'Razorpay hasn\'t charged it yet. If you finished paying, check again in a minute.');
      reload();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not check the payment.'); } finally { setBusy(null); }
  }

  return (
    <section className="panel glass-card" aria-label="SIXXAB Brands plans">
      <p className="eyebrow">SIXXAB Brands</p>
      <h2>{current ? `Your plan: ${current.planName}` : 'Your brand plan'}</h2>
      {current
        ? <p className="muted small">{current.mode === 'test' ? 'Test payment, ' : ''}active since {day(current.startedAt)}, {money(current.amount, current.currency)} a month.</p>
        : <p className="muted small">You're on Free: the Brand Co-founder, the idea and cost check and the six-stage tracker. Pick a plan when you're ready to publish your store and sell.</p>}
      {busy === 'confirm' && <Spinner label="Checking your payment…" />}
      {notice && <p className="notice" role="status">{notice}</p>}
      {testOnly && <p className="notice">Test mode: checkout uses test cards, test UPI and PayPal sandbox accounts, so no real money moves.</p>}
      {pending && !current && (
        <div className="notice">
          <p>Paid for {pendingPlan?.name ?? 'your plan'} on Razorpay? Check it here and the plan starts straight away.</p>
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => checkRazorpay(pending.ref)}>{busy === 'rzp' ? <Spinner label="Checking…" /> : 'Check my payment'}</button>
        </div>
      )}
      <div className="mk-plans">
        {data.plans.map((p) => (
          <div key={p.id} className={`mk-plan${picked === p.id && !current ? ' rec' : ''}${current?.planId === p.id ? ' on' : ''}`}>
            <p className="eyebrow">{current?.planId === p.id ? 'Your plan' : picked === p.id ? 'You picked this' : p.stage}</p>
            <h3>{p.name}</h3>
            <p className="mk-price">{inr ? money(p.priceInr, 'INR') : money(p.priceUsd)}<span className="muted small"> a month</span></p>
            <ul>{p.includes.map((x) => <li key={x}>{x}</li>)}</ul>
            {current?.planId === p.id ? <p className="muted small">Active since {day(current.startedAt)}.</p> : (
              <div className="stack-sm">
                {inr
                  ? <button type="button" className="btn-primary" disabled={!!busy || !rzp.connected} onClick={() => checkout(p.id, 'razorpay')}>{busy === `${p.id}:razorpay` ? <Spinner label="Opening…" /> : 'UPI, card or netbanking'}</button>
                  : (
                    <>
                      <button type="button" className="btn-primary" disabled={!!busy || !stripe.connected} onClick={() => checkout(p.id, 'stripe')}>{busy === `${p.id}:stripe` ? <Spinner label="Opening…" /> : 'Card, Apple Pay or Google Pay'}</button>
                      <button type="button" className="btn-ghost" disabled={!!busy || !paypal.connected} onClick={() => checkout(p.id, 'paypal')}>{busy === `${p.id}:paypal` ? <Spinner label="Opening…" /> : 'PayPal'}</button>
                    </>
                  )}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">
        {inr ? 'Prices in rupees, paid on Razorpay by UPI AutoPay, card or netbanking. Cancel any time.' : 'Prices in US dollars, paid by card or PayPal. Cancel any time.'}{' '}
        <button type="button" className="btn-link" onClick={() => setUsd(inr)}>{inr ? 'Pay in US dollars instead' : 'Pay in rupees instead'}</button>
      </p>
      {used.some((x) => !x.connected) && <p className="muted small">Paid plans open here soon. {used.filter((x) => !x.connected).map((x) => x.note).join(' ')}</p>}
      {msg && <p className="error" role="alert">{msg}</p>}
      <div className="mk-progress" aria-label="Brand progress">
        <h3>Your brand progress</h3>
        <p className="muted small">Tick each one when it happens. Your Brand Co-founder uses it to pick your next step.</p>
        <ul className="mk-pays">
          {BRAND_MILESTONES.map((m) => {
            const done = data.milestones?.includes(m.id);
            return (
              <li key={m.id}>
                <span>{done ? '✓ ' : ''}{m.label}</span>
                {done ? <strong>Done</strong> : <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => mark(m.id)}>{busy === `m:${m.id}` ? <Spinner label="Saving…" /> : 'Mark done'}</button>}
              </li>
            );
          })}
        </ul>
      </div>
      {data.payments.length > 0 && (
        <ul className="mk-pays">
          {data.payments.slice(0, 12).map((p) => <li key={`${p.provider}:${p.ref}`}><span>{day(p.at)} · {p.provider === 'razorpay' ? 'Razorpay' : p.provider === 'paypal' ? 'PayPal' : 'Card'}{p.kind === 'renewal' ? ' renewal' : ''}{p.mode === 'test' ? ' · test' : ''}</span><strong>{money(p.amount, p.currency)}</strong></li>)}
        </ul>
      )}
    </section>
  );
}
