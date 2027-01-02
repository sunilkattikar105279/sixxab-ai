// Workspace > Home (SIXXAB admins): the phone home screen. One card per business line, each with one number from the
// live dashboard and one-tap actions: make ads for that line, open its leads, see what waits for a yes, open its site.
// A banner on top counts what waits for the owner. Nothing here sends, posts or spends; every button only opens a page.
import React, { useEffect, useState } from 'react';
import { api } from '../lib/auth';
import type { PulseView } from '../../core/pulse';
import { SECTORS, SIX_S, sectorOf } from '../../core/sectors';
import { PLANNED_SECTOR_LINES } from '../../core/business-line';
import { BUSINESS_PHOTOS, unsplash } from '../lib/photos';
import { Spinner } from './ui';

export const ONECLICK_LINE_KEY = 'sixxab.oneclick.line';

type Go = 'crm' | 'approvals' | 'marketing';
interface Line {
  line: string; name: string; site: string;
  /** The line's own site; a CRM master with no page yet has none. */
  href?: string;
  stat: (p: PulseView) => string;
  extra?: { label: string; href: string };
  /** More pages of this line, shown as small links under the buttons. */
  more?: { label: string; href: string }[];
}

const kpi = (p: PulseView, id: string, label: string) => p.properties.find((x) => x.id === id)?.kpis.find((k) => k.label === label)?.value;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const leads = (p: PulseView, line: string) => plural(p.lineLeads?.[line]?.prospects ?? 0, 'prospect');

/** Sector platforms with an owner's desk at /<id>/desk, on the same sign-in as this workspace. */
const WITH_DESK = new Set(['tech', 'health', 'energy', 'labs', 'freight', 'skills', 'kitchens', 'junction']);
const LINES: Line[] = [
  { line: 'SIXXAB AI', name: 'sixxab.ai', site: 'sixxab.ai', href: 'https://sixxab.ai/', stat: (p) => `${kpi(p, 'platform', 'Prospects in CRM') ?? '0'} prospects · ${p.sales.openDeals.toLocaleString('en-US')} in the CRM across all lines` },
  {
    line: 'SIXXAB CxO', name: 'CxO Network', site: 'cxo.sixxab.com', href: 'https://cxo.sixxab.com/',
    stat: (p) => (p.workflows.cxo ? `${plural(p.workflows.cxo.applied, 'application')} · ${plural(p.workflows.cxo.active, 'active member')}` : 'No member data yet'),
    extra: { label: 'Members', href: '/cxo' },
  },
  {
    line: 'SIXXAB Money', name: 'SIXXAB Money', site: 'money.sixxab.com', href: 'https://money.sixxab.com/',
    stat: (p) => (p.workflows.moneyJoin ? `${plural(p.workflows.moneyJoin.total, 'join request')} · ${p.workflows.moneyJoin.waiting} waiting` : `${kpi(p, 'money', 'Prospects in CRM') ?? '0'} prospects`),
  },
  {
    line: 'SIXXAB School', name: 'SIXXAB School', site: 'school.sixxab.com', href: 'https://school.sixxab.com/',
    stat: (p) => (p.workflows.school ? `${plural(p.workflows.school.enrolled, 'enrolment')} · ${p.workflows.school.passed} passed` : `${kpi(p, 'school', 'Prospects in CRM') ?? '0'} prospects`),
  },
  {
    line: 'SIXXAB Brands', name: 'SIXXAB Brands', site: 'brands.sixxab.ai', href: 'https://brands.sixxab.ai/brands',
    stat: (p) => { const f = kpi(p, 'brands', 'Founders signed up') ?? '0'; const o = kpi(p, 'brands', 'Store orders') ?? '0'; return `${f} founder${f === '1' ? '' : 's'} · ${o} store order${o === '1' ? '' : 's'}`; },
    extra: { label: 'Brands app', href: '/brands/app' },
    more: [{ label: 'Brand House', href: 'https://brands.sixxab.ai/brands/house' }],
  },
  { line: 'SIXXAB Money Algo', name: 'SIXXAB Money Algo', site: 'algo.sixxab.com', href: 'https://algo.sixxab.com', stat: (p) => `${leads(p, 'SIXXAB Money Algo')} · private pilot` },
  { line: 'SIXXAB Investing', name: 'SIXXAB Investing', site: 'brands.sixxab.ai/brands/backed', href: 'https://brands.sixxab.ai/brands/backed', stat: (p) => `${leads(p, 'SIXXAB Investing')} · founders apply from SIXXAB Brands` },
  { line: 'SIXXAB Library', name: 'SIXXAB Library', site: 'library.sixxab.com', href: 'https://library.sixxab.com/', stat: (p) => `${kpi(p, 'library', 'Prospects in CRM') ?? '0'} prospects · sales on Payhip` },
  {
    line: 'SIXXAB Automation', name: 'AI Automation', site: 'sixxab.ai/automation', href: 'https://sixxab.ai/automation',
    stat: (p) => `${p.workflows.cxo ? plural(p.workflows.cxo.active, 'pod member') : 'No pod members yet'} · audits from $500`,
    extra: { label: 'Pods', href: '/cxo' },
  },
  { line: 'SIXXAB Relaunch', name: 'SIXXAB Revive', site: 'sixxab.ai/relaunch', href: 'https://sixxab.ai/relaunch', stat: (p) => `${leads(p, 'SIXXAB Relaunch')} · audits from $299` },
  { line: 'SIXXAB Modernize', name: 'SIXXAB Modernize', site: 'sixxab.ai/modernize', href: 'https://sixxab.ai/modernize', stat: (p) => `${leads(p, 'SIXXAB Modernize')} · free scan, assessment $2,500` },
  {
    line: 'SIXXAB Workforce', name: 'SIXXAB Workforce AI', site: 'sixxab.ai/workforce', href: 'https://sixxab.ai/workforce',
    stat: (p) => `${leads(p, 'SIXXAB Workforce')} · free check, pilot from $9,000`,
    extra: { label: 'Portal', href: '/workforce/portal' },
  },
  {
    line: 'SIXXAB Local', name: 'SIXXAB Local', site: 'sixxab.ai/local', href: 'https://sixxab.ai/local',
    stat: (p) => `${leads(p, 'SIXXAB Local')} · west Pune, not open yet`,
    extra: { label: 'Desk', href: '/local/desk' },
  },
  { line: 'Sunil Kattikar', name: 'Sunil Kattikar', site: 'sunilkattikar.com', href: 'https://sunilkattikar.com/', stat: () => 'Survival Kits and the book writing service' },
  // The sector platforms built on the Estates model (core/sectors.ts): prospects in their CRM line, and whether the platform is open yet.
  ...SECTORS.map((x): Line => ({
    line: x.line, name: x.name, site: `sixxab.ai${x.path}`, href: `https://sixxab.ai${x.path}`,
    stat: (p) => {
      const r = p.sectors?.find((y) => y.id === x.id);
      const state = x.stage === 'open' ? 'open, out of search' : x.stage === 'demo' ? 'demo' : 'not open yet';
      return `${r ? plural(r.prospects, 'prospect') : '0 prospects'} · ${state}`;
    },
    ...(WITH_DESK.has(x.id) ? { extra: { label: 'Desk', href: `/${x.id}/desk` } } : {}),
  })),
  // Sector masters: a CRM line, prospects and one-click presets, before their platform pages are built.
  ...PLANNED_SECTOR_LINES.map((line): Line => ({ line, name: line, site: 'CRM master · page not built yet', stat: (p) => leads(p, line) })),
];

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function Home({ pending, onPending, go }: { pending: number; onPending: (n: number) => void; go: (t: Go) => void }) {
  useEffect(() => { api<{ approvals: unknown[] }>('/api/approvals').then((r) => onPending(r.approvals.length)).catch(() => undefined); }, [onPending]);
  const [pulse, setPulse] = useState<PulseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ladder, setLadder] = useState<string | null>(null);
  useEffect(() => { api<PulseView>('/api/pulse').then(setPulse).catch((e) => setError(e instanceof Error ? e.message : 'Could not load the numbers.')); }, []);

  const ads = (line: string) => {
    try { sessionStorage.setItem(ONECLICK_LINE_KEY, line); } catch { /* private window */ }
    go('crm');
    setTimeout(() => document.getElementById('oneclick-ads')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 600);
  };

  return (
    <section className="ph">
      <p className="ph-hello">{greeting()}</p>
      <h1 className="ph-title">Your businesses</h1>

      <button type="button" className={`ph-wait${pending ? '' : ' none'}`} onClick={() => go('approvals')}>
        <span><b>{pending ? `${plural(pending, 'thing')} ${pending === 1 ? 'waits' : 'wait'} for your yes` : 'Nothing waits for you'}</b>
          <span className="small">{pending ? 'Drafts, ads and replies your agents made' : 'Your agents will put drafts here'}</span></span>
        <span className="ph-open">Open</span>
      </button>

      {error && <p className="error small">{error}</p>}
      <div className="ph-lines">
        {LINES.map((l) => (
          <article key={l.line} className="ph-line">
            <div className="ph-head">
              {BUSINESS_PHOTOS[l.line] && <img className="ph-pic" src={unsplash(BUSINESS_PHOTOS[l.line].id, 112, 112)} width="56" height="56" alt={BUSINESS_PHOTOS[l.line].alt} loading="lazy" decoding="async" />}
              <div className="ph-name"><b>{l.name}</b><span className="small muted">{l.site}</span></div>
              <span className="ph-stat small">{pulse ? l.stat(pulse) : <Spinner label="" />}</span>
            </div>
            <div className="ph-acts">
              <button type="button" className="ph-act main" onClick={() => ads(l.line)}>Ads</button>
              <button type="button" className="ph-act" onClick={() => go('crm')}>Leads</button>
              {l.extra ? <a className="ph-act" href={l.extra.href}>{l.extra.label}</a> : <button type="button" className="ph-act" onClick={() => go('approvals')}>Inbox</button>}
              {l.href && <a className="ph-act" href={l.href} target="_blank" rel="noopener noreferrer">Site</a>}
              {sectorOf(l.line) && <button type="button" className="ph-act" aria-expanded={ladder === l.line} onClick={() => setLadder(ladder === l.line ? null : l.line)}>6S</button>}
            </div>
            {l.more && <p className="ph-more small">{l.more.map((m) => <a key={m.href} href={m.href} target="_blank" rel="noopener noreferrer">{m.label}</a>)}</p>}
            {ladder === l.line && sectorOf(l.line) && (
              <div className="ph-sixs">
                <p className="small muted">{sectorOf(l.line)!.climbers} on the 6S stages, by monthly revenue:</p>
                <ol>
                  {SIX_S.map((x) => <li key={x.key} className="small"><b>{x.name} · {x.level}</b> {sectorOf(l.line)!.sixS[x.key]}</li>)}
                </ol>
              </div>
            )}
          </article>
        ))}
      </div>
      <p className="muted small">Ads opens one-click ads for that line on the CRM tab. 6S shows what each sector platform gives a business at each stage, from Startup ($0) to SIXXAB ($10M a month). Nothing here posts, sends or spends.</p>
    </section>
  );
}
