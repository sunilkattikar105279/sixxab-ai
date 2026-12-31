// SIXXAB Brands plans: Free, Store and Pro, monthly or yearly, paid in rupees on Razorpay (UPI AutoPay, card or netbanking).
// Dollar prices are not set yet, so card and PayPal checkout stay off for brand plans. Shown in the workspace to businesses
// that came from the brands page or have a brand plan, and always on the Brands dashboard's Plan tab (always).
// Checkout opens only when Razorpay is connected; until then the button says why it can't.
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/auth';
import { clearPickedBrandPlan, pickedBrandPlan } from '../lib/brandstart';
import type { BrandBilling, BrandPlan } from '../../core/brandplans';
import { BRAND_MILESTONES, type BrandMilestone } from '../../core/brandmilestones';
import type { PaySetup } from '../../core/payments';
import { Spinner } from './ui';
import { useLoad } from './useLoad';
import { money } from './AgentRun';
import { SUCCESS_FEE_TEXT } from '../../core/brandfee-shared';

interface View extends BrandBilling { plans: BrandPlan[]; free?: { name: string; includes: string[] }; currency: 'INR' | 'USD'; providers: PaySetup; show: boolean; milestones?: BrandMilestone[] }
type Provider = 'stripe' | 'paypal' | 'razorpay';

const CHECKOUT_HOSTS = /^https:\/\/(checkout\.stripe\.com|(www\.)?(sandbox\.)?paypal\.com|rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function BrandPlans({ always = false, back, onChange }: { always?: boolean; back?: 'brands'; onChange?: () => void } = {}) {
  const { data, error, reload } = useLoad<View>('/api/brandplans');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [picked] = useState(() => pickedBrandPlan());
  const [yearly, setYearly] = useState(() => Boolean(picked?.endsWith('-yearly')));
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
      .then((r) => { if (r.paid) clearPickedBrandPlan(); setNotice(r.paid ? 'Payment received. Your SIXXAB Brands plan is active.' : 'The payment is still processing. This updates once it clears.'); reload(); onChange?.(); })
      .catch((e: Error) => setMsg(e.message))
      .finally(() => setBusy(null));
  }, [reload, onChange]);

  if (error || !data || (!data.show && !picked && !always)) return null;
  const current = data.subscription?.status === 'active' ? data.subscription : null;
  const rzp = data.providers.razorpay ?? { connected: false, mode: null, note: '' };
  const testOnly = rzp.connected && rzp.mode === 'test';
  const pending = data.pendingRazorpay;
  const pendingPlan = pending ? data.plans.find((p) => p.id === pending.planId) : undefined;
  const period = yearly ? 'yearly' : 'monthly';
  const tiers = data.plans.filter((p) => p.period === period);

  async function checkout(planId: string, provider: Provider) {
    setBusy(`${planId}:${provider}`); setMsg(null);
    try {
      const r = await api<{ url: string }>('/api/brandplans', { method: 'POST', body: JSON.stringify({ action: 'checkout', planId, provider, back }) });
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
      onChange?.();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not check the payment.'); } finally { setBusy(null); }
  }

  const onPlan = (p: BrandPlan) => current?.tier === p.tier;
  return (
    <section className="panel glass-card" aria-label="SIXXAB Brands plans">
      <p className="eyebrow">SIXXAB Brands</p>
      <h2>{current ? `Your plan: ${current.planName}` : 'Your brand plan'}</h2>
      {current
        ? <p className="muted small">{current.mode === 'test' ? 'Test payment, ' : ''}active since {day(current.startedAt)}, {money(current.amount, current.currency)} {current.period === 'yearly' ? 'a year' : 'a month'}.</p>
        : <p className="muted small">You're on Free. Pick Store when you're ready to publish your store and take orders, or Pro for a bigger catalog.</p>}
      {!back && <p className="small"><a href="/brands/app">Open your Brands dashboard</a> for your co-founder chat, makers, store and orders.</p>}
      {busy === 'confirm' && <Spinner label="Checking your payment…" />}
      {notice && <p className="notice" role="status">{notice}</p>}
      {testOnly && <p className="notice">Test mode: checkout uses test cards and test UPI, so no real money moves.</p>}
      {pending && !current && (
        <div className="notice">
          <p>Paid for {pendingPlan?.name ?? 'your plan'} on Razorpay? Check it here and the plan starts straight away.</p>
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => checkRazorpay(pending.ref)}>{busy === 'rzp' ? <Spinner label="Checking…" /> : 'Check my payment'}</button>
        </div>
      )}
      <div className="bp-toggle" role="group" aria-label="Billing period">
        <button type="button" className={yearly ? 'btn-ghost' : 'btn-primary'} aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
        <button type="button" className={yearly ? 'btn-primary' : 'btn-ghost'} aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly, save 20%</button>
      </div>
      <div className="mk-plans">
        <div className={`mk-plan${!current ? ' on' : ''}`} data-plan="brand-free">
          <p className="eyebrow">{current ? 'Free' : 'Your plan'}</p>
          <h3>Free</h3>
          <p className="mk-price">{money(0, 'INR')}<span className="muted small"> a month</span></p>
          <ul>{(data.free?.includes ?? []).map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        {tiers.map((p) => (
          <div key={p.id} data-plan={p.id} className={`mk-plan${picked && picked.startsWith(`brand-${p.tier}`) && !current ? ' rec' : ''}${onPlan(p) ? ' on' : ''}`}>
            <p className="eyebrow">{onPlan(p) ? 'Your plan' : p.stage}</p>
            <h3>{p.name}</h3>
            <p className="mk-price">{money(p.perMonthInr, 'INR')}<span className="muted small"> a month</span></p>
            <p className="muted small">{p.period === 'yearly' ? `${money(p.priceInr, 'INR')} billed once a year` : 'Billed every month'}</p>
            <ul>{p.includes.map((x) => <li key={x}>{x}</li>)}</ul>
            {onPlan(p) && current ? <p className="muted small">Active since {day(current.startedAt)}.</p> : (
              <div className="stack-sm">
                <button type="button" className="btn-primary" disabled={!!busy || !rzp.connected} onClick={() => checkout(p.id, 'razorpay')}>{busy === `${p.id}:razorpay` ? <Spinner label="Opening…" /> : `Get ${p.name}: UPI, card or netbanking`}</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">Prices in rupees, paid on Razorpay by UPI AutoPay, card or netbanking. Cancel any time. Prices in US dollars are coming soon.</p>
      <p className="muted small" data-fee="plans">{SUCCESS_FEE_TEXT}</p>
      {!rzp.connected && <p className="muted small">Paid plans open here soon. {rzp.note}</p>}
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
