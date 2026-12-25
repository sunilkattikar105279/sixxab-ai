// CRM tab: One-click ads. Pick a business line, set the daily budget and what the ads should get, press one button.
// That press saves the line's ready-made ads brief, approves it and has the Ads Agent write this round's ads into the
// studio queue. Each ad still waits for the owner's yes below, posts wait for Publish, and no paid campaign starts here:
// launching needs the owner's own ad accounts, and the Launch button says so until they are connected.
import React, { useState } from 'react';
import { api } from '../lib/auth';
import type { AdGoal } from '../../core/adbrief';
import { sectorOf } from '../../core/sectors';
import { budgetLimits, budgetSplit, clampBudget, landingLink, LINE_PRESETS, maxCostPerLead, presetFor, startingBudget } from '../../core/oneclick';
import type { AdsView } from './AdsFlow';
import { Fold } from './Fold';
import { Spinner } from './ui';

const SHORT: Record<string, string> = { meta: 'Meta', google: 'Google', linkedin: 'LinkedIn', youtube: 'YouTube' };
const names = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
const GOALS: [AdGoal, string][] = [['calls', 'Calls'], ['leads', 'Leads'], ['messages', 'Messages']];
const cash = (n: number, c: string, digits = 0) => {
  try { return new Intl.NumberFormat(c === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: c, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n); } catch { return `${n} ${c}`; }
};

export function OneClickAds({ a, currency, reload }: { a: AdsView; currency: 'USD' | 'INR'; reload: () => void }) {
  const asked = (() => { try { const l = sessionStorage.getItem('sixxab.oneclick.line'); sessionStorage.removeItem('sixxab.oneclick.line'); return LINE_PRESETS.find((p) => p.line === l); } catch { return undefined; } })();
  const start = asked ?? LINE_PRESETS.find((p) => p.offer === a.brief.offer) ?? LINE_PRESETS[0];
  const [line, setLine] = useState(start.line);
  const [budget, setBudget] = useState(() => (start.offer === a.brief.offer ? clampBudget(a.brief.dailyBudget, currency) : startingBudget(start, currency)));
  const [goal, setGoal] = useState<AdGoal>(start.offer === a.brief.offer ? a.brief.goal : start.goal);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const p = presetFor(line);
  const site = p.landing.replace(/^https:\/\//, '').replace(/\/$/, '');
  const copyLink = async () => { try { await navigator.clipboard.writeText(landingLink(line)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ } };
  const { step, min, max } = budgetLimits(currency);
  const split = budgetSplit(budget, p.split);
  const cap = maxCostPerLead(p, currency);

  const pick = (l: typeof line) => {
    const np = presetFor(l);
    setLine(l); setBudget(startingBudget(np, currency)); setGoal(np.goal); setMsg(null);
  };

  async function make() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ ads?: AdsView }>('/api/appointments', { method: 'POST', body: JSON.stringify({ action: 'oneclick', line, dailyBudget: budget, goal }) });
      const ads = r.ads;
      if (ads?.goal && ads.allowance.planName) {
        await api('/api/agents', { method: 'POST', body: JSON.stringify({ agentId: 'ads-agent', goal: ads.goal }) });
        setMsg({ ok: true, text: `Done. The ${p.short} brief is approved and the Ads Agent wrote this round. Each ad waits for your yes in the ads flow below once the studio makes it. Nothing is posted or spent.` });
      } else {
        setMsg({ ok: true, text: `The ${p.short} brief is saved and approved. Pick a marketing plan on the Marketing tab, then press again and the Ads Agent writes the ads.` });
      }
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not make the ads.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Fold id="oneclick-ads" title="One-click ads" eyebrow="Pick a line · set a budget · one press · you approve each ad" hint={`${p.short} · ${cash(budget, currency)} a day`} open>
      <div className="oc">
        <div className="oc-row" role="group" aria-label="Business line">
          {LINE_PRESETS.map((x) => (
            <button key={x.line} type="button" className={`oc-chip${x.line === line ? ' on' : ''}`} aria-pressed={x.line === line} onClick={() => pick(x.line)}>{x.short}</button>
          ))}
        </div>

        <p className="oc-offer">{p.offer}<span className="muted small"> · {p.price}</span></p>

        <div className="oc-budget">
          <span className="oc-lbl">Daily budget</span>
          <div className="oc-step">
            <button type="button" className="oc-round" aria-label="Less" disabled={budget <= min} onClick={() => setBudget(clampBudget(budget - step, currency))}>−</button>
            <div className="oc-amount">
              <b>{cash(budget, currency)}</b>
              <span className="muted small">about {cash(budget * 30, currency)} a month · cap {cash(max, currency)} a day</span>
            </div>
            <button type="button" className="oc-round" aria-label="More" disabled={budget >= max} onClick={() => setBudget(clampBudget(budget + step, currency))}>+</button>
          </div>
        </div>

        <div className="oc-row" role="group" aria-label="What the ads should get">
          {GOALS.map(([g, l]) => <button key={g} type="button" className={`oc-chip${g === goal ? ' on' : ''}`} aria-pressed={g === goal} onClick={() => setGoal(g)}>{l}</button>)}
        </div>

        <div>
          <span className="oc-lbl">Where it runs</span>
          <ul className="oc-split">
            {split.map((r) => (
              <li key={r.platform}><span>{r.label}</span><span className="oc-bar"><i style={{ width: `${r.pct}%` }} /></span><span className="oc-pct">{r.pct}%</span><b>{cash(r.daily, currency, 2)}</b></li>
            ))}
          </ul>
        </div>

        <p className="oc-site small">Ads send people to <b>{site}</b>, {p.short}'s own site. <button type="button" className="btn-ghost small" onClick={copyLink}>{copied ? 'Copied' : 'Copy tagged link for Ads Manager'}</button></p>

        {sectorOf(line) && sectorOf(line)!.stage !== 'open' && <p className="oc-guard">{sectorOf(line)!.name} isn't open yet, so its page says "not open yet". Ads made now wait in the studio until it opens.</p>}

        <p className="oc-guard">Pauses any campaign once a lead costs more than {cash(cap, currency)}, and tells you. Raising a budget always waits for you.</p>

        <button type="button" className="btn-primary oc-go" disabled={busy} onClick={make}>
          {busy ? <Spinner label="Making your ads…" /> : `Make my ${p.short} ads`}
        </button>
        <p className="muted small">This press approves the {p.short} ads brief and has the Ads Agent write 3 image ads and 1 UGC video. Each ad waits for your yes, and nothing is posted or spent.</p>
        {msg && <p className={msg.ok ? 'notice' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}

        <button type="button" className="btn-ghost oc-go" disabled title="Connect your ad accounts first">Launch {cash(budget, currency)} a day on {split.length} platform{split.length === 1 ? '' : 's'}</button>
        <p className="muted small">Launching needs your own {names(split.map((r) => SHORT[r.platform]))} ad accounts connected, and the spend runs there. Until then, copy each approved ad's tracked link into Ads Manager.</p>
      </div>
    </Fold>
  );
}
