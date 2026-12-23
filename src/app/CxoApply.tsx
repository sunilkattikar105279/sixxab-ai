// The two shareable "apply" pages of the CxO Network: cxo.sixxab.com/apply (members) and cxo.sixxab.com/partners
// (the partner program). Each has its own social preview card (scripts/build.mjs) and share buttons. Applying goes
// through the same sign-in and form as the rest of the network; nothing here sends, posts or charges anything.
import React from 'react';
import { Brand } from './ui';
import { NON_SOLICIT_MONTHS, PARTNER_TERMS, POOL_SHARES, TAKE_RATES } from '../../core/network';
import { PARTNER_PRINCIPLES } from '../../core/raise-process';
import { ShareBar } from './CxoShareBar';
import { setPartnerIntent, type SharePage } from './cxoShare';
import { FoundingOffer } from './CxoOffer';

const PARTNER_MAIL = 'mailto:support@sunilkattikar.com?subject=SIXXAB%20CxO%20Network%20partner%20program';
const FUNDRAISING_GUIDE = 'https://sixxab.ai/fundraising';
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function CxoApplyPage({ kind, signedIn }: { kind: Exclude<SharePage, 'network' | 'doors'>; signedIn: boolean }) {
  const partner = kind === 'partners';
  const applyHref = signedIn ? (partner ? '/cxo?tab=profile&partner=1' : '/cxo?tab=profile') : '/login?next=cxo';
  const onApply = partner ? () => setPartnerIntent() : undefined;
  return (
    <div className="cxl">
      <header className="cxl-nav">
        <div className="cxl-nav-brand"><Brand /><span className="cxl-nav-tag">CxO Network</span></div>
        <nav className="cxl-nav-links" aria-label="CxO Network pages">
          <a href="/cxo">The network</a>
          <a href="/cxo#paid">How you get paid</a>
          {partner ? <a href="/cxo/apply">Apply as a member</a> : <a href="/cxo/partners">Partner program</a>}
          <a href="/cxo/doors">Pick your door</a>
          <a href="/cxo#faq">Questions</a>
        </nav>
        <div className="cxl-nav-cta">
          {!signedIn && <a className="cxl-link" href="/login?next=cxo">Sign in</a>}
          <a className="btn-primary cxl-btn-sm" href={applyHref} onClick={onApply}>{partner ? 'Apply as a partner' : 'Apply free'}</a>
        </div>
      </header>
      {partner ? <PartnerBody applyHref={applyHref} onApply={onApply} /> : <MemberBody applyHref={applyHref} />}
      <footer className="cxl-foot">
        <span>© {new Date().getFullYear()} SIXXAB AI</span>
        <a href="/cxo">CxO Network</a>
        <a href="https://sixxab.ai">sixxab.ai</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </footer>
    </div>
  );
}

function Hero({ eyebrow, title, em, sub, img, alt, children }: { eyebrow: string; title: string; em: string; sub: string; img: string; alt: string; children: React.ReactNode }) {
  return (
    <section className="cxl-hero cxl-hero-apply">
      <div className="cxl-hero-copy">
        <p className="cxl-eyebrow">{eyebrow}</p>
        <h1 className="cxl-h1">{title} <em>{em}</em></h1>
        <p className="cxl-sub">{sub}</p>
        {children}
      </div>
      <figure className="cxl-hero-vis cxl-hero-vis-crop">
        <img src={`/media/${img}`} alt={alt} loading="eager" decoding="async" />
      </figure>
    </section>
  );
}

function MemberBody({ applyHref }: { applyHref: string }) {
  return (
    <>
      <Hero eyebrow="SIXXAB CxO Network · Pilot applications open · Free to apply" title="Apply free to the CxO Network" em="and lead AI projects"
        sub="Experienced leaders and emerging talent deliver AI projects for small and mid-sized businesses, with SIXXAB's AI agents on every team. Applying and joining are free. Tell us what you've delivered and a person at SIXXAB reviews your application."
        img="how-boardroom.webp" alt="Leaders around a glowing round table with AI dashboards">
        <div className="cxl-actions">
          <a className="btn-primary" href={applyHref}>Apply to join free</a>
          <a className="btn-ghost cxl-ghost" href="/cxo/doors">Pick your door: every age and skill</a>
        </div>
        <ShareBar page="apply" label="Know someone who fits? Share this page" />
      </Hero>

      <FoundingOffer applyHref={applyHref} />

      <section className="cxl-sec cxl-deep" aria-labelledby="who-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">Who it's for</p>
          <h2 id="who-h" className="cxl-h2">Leaders, specialists and emerging talent</h2>
          <ul className="cxl-cards">
            <li><h3>Experienced leaders</h3><p>CxOs, VPs, directors and senior consultants who lead engagements and own the client outcome.</p></li>
            <li><h3>Specialists</h3><p>AI, automation, data, CRM, voice agents, cloud and security experts who build what the client needs.</p></li>
            <li><h3>Emerging talent</h3><p>Early-career people with AI, technology or business skills who learn on real projects next to senior leaders.</p></li>
          </ul>
        </div>
      </section>

      <section className="cxl-sec" aria-labelledby="after-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">After you apply</p>
          <h2 id="after-h" className="cxl-h2">Four steps from application to payout</h2>
          <ol className="cxl-steps">
            <li><span className="cxl-step-n">1</span><div><h3>Sign in and fill in your profile</h3><p>Your skills, industries, hours a week and the rate you expect, plus your resume (PDF or Word) if you have one handy. It takes about ten minutes and costs nothing.</p></div></li>
            <li><span className="cxl-step-n">2</span><div><h3>A person reviews it</h3><p>Someone at SIXXAB reads every application and activates members for the pilot.</p></div></li>
            <li><span className="cxl-step-n">3</span><div><h3>Get offers that fit</h3><p>Each offer shows your role, hours, weeks and your share before you accept. You take only what you want.</p></div></li>
            <li><span className="cxl-step-n">4</span><div><h3>Deliver and get paid</h3><p>Work with AI agents on your team. Once the client accepts, a person at SIXXAB approves your payout in USD or INR.</p></div></li>
          </ol>
          <div className="cxl-actions cxl-center">
            <a className="btn-primary" href={applyHref}>Apply to join free</a>
            <a className="btn-ghost cxl-ghost" href="/cxo#paid">See how pay splits</a>
          </div>
        </div>
      </section>

      <section className="cxl-sec cxl-closing">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">Pilot · 10 founding seats · Free to join</p>
          <h2 className="cxl-h2">Know a leader who should be here?</h2>
          <p className="cxl-intro">Five experienced leaders and five emerging talent will deliver the first SIXXAB projects, and joining is free. Share this page with someone who'd be great at it.</p>
          <ShareBar page="apply" center />
        </div>
      </section>
    </>
  );
}

function PartnerBody({ applyHref, onApply }: { applyHref: string; onApply?: () => void }) {
  return (
    <>
      <Hero eyebrow="SIXXAB CxO Network · Partner program" title="Become a partner:" em="bring clients, build a pod, grow your own business"
        sub="Partners bring work into the network, lead their own pod of members and, once certified, can run their own business on sixxab.ai with SIXXAB's AI agents behind it. Applying is free."
        img="team-scale.webp" alt="A path of four rising platforms, from one person to a large organization">
        <div className="cxl-actions">
          <a className="btn-primary" href={applyHref} onClick={onApply}>Apply as a partner</a>
          <a className="btn-ghost cxl-ghost" href={PARTNER_MAIL}>Ask about the partner program</a>
        </div>
        <ShareBar page="partners" label="Share the partner program" />
      </Hero>

      <section className="cxl-sec cxl-deep" aria-labelledby="earn-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">How partners earn</p>
          <h2 id="earn-h" className="cxl-h2">The more you bring and build, the more stays with your people</h2>
          <ul className="cxl-cards cxl-cards-2">
            <li><span className="cxl-stat">{pct(1 - TAKE_RATES.partner)}</span><h3>Bring a client</h3><p>When a partner brings the client, SIXXAB keeps {pct(TAKE_RATES.partner)} and the rest goes to the delivery team.</p></li>
            <li><span className="cxl-stat">{POOL_SHARES.pod}%</span><h3>Run a pod</h3><p>Build and vouch for your own team. As pod partner you earn {POOL_SHARES.pod}% of the team pool on every project your pod delivers.</p></li>
            <li><span className="cxl-stat">{pct(1 - TAKE_RATES.member)}</span><h3>Serve your own clients</h3><p>Deliver clients you already have with SIXXAB's agents and network behind you. SIXXAB keeps {pct(TAKE_RATES.member)}.</p></li>
            <li><span className="cxl-stat">Your own</span><h3>Run your business on sixxab.ai</h3><p>Once certified and after your first delivered project, start your own business on sixxab.ai. A person at SIXXAB approves it.</p></li>
          </ul>
          <p className="cxl-note">Examples of how a fee splits, not a promise of earnings. Each offer shows your share before you accept.</p>
        </div>
      </section>

      <section className="cxl-sec" aria-labelledby="path-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">The partner path</p>
          <h2 id="path-h" className="cxl-h2">From member to your own business</h2>
          <ol className="cxl-steps">
            <li><span className="cxl-step-n">1</span><div><h3>Apply and get activated</h3><p>Apply as a partner. A person at SIXXAB reviews your application and activates you as a member.</p></div></li>
            <li><span className="cxl-step-n">2</span><div><h3>Get certified</h3><p>Earn a SIXXAB certification: Foundation, then Practitioner and Lead for bigger roles.</p></div></li>
            <li><span className="cxl-step-n">3</span><div><h3>Deliver your first project</h3><p>Lead or join a team on a real client project with the network.</p></div></li>
            <li><span className="cxl-step-n">4</span><div><h3>Start your own business</h3><p>Ask to run your own business on sixxab.ai. Once a person approves it, you open it straight from your network profile.</p></div></li>
          </ol>
        </div>
      </section>

      <section className="cxl-sec" aria-labelledby="raise-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">Raising money for your business</p>
          <h2 id="raise-h" className="cxl-h2">The same fundraising flow SIXXAB uses, with your workspace behind it</h2>
          <p className="cxl-sub">Once your business runs on sixxab.ai, its Fundraising tab walks you from readiness and materials to a qualified fund list, warm introductions, term sheets and close. SIXXAB's agents draft the work and a SIXXAB CxO can review it with you.</p>
          <ul className="cxl-terms">{PARTNER_PRINCIPLES.map((t) => <li key={t}>{t}</li>)}</ul>
          <div className="cxl-actions cxl-center">
            <a className="btn-ghost cxl-ghost" href={`${FUNDRAISING_GUIDE}#partners`}>See the partner raise process</a>
          </div>
        </div>
      </section>

      <section className="cxl-sec cxl-deep" aria-labelledby="terms-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">Partner terms</p>
          <h2 id="terms-h" className="cxl-h2">The rules, in plain words</h2>
          <ul className="cxl-terms">{PARTNER_TERMS.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="cxl-note">The {NON_SOLICIT_MONTHS}-month rule protects the clients SIXXAB brings to you, so every partner can trust the work they're handed. These are the pilot terms in plain words; the signed partner agreement governs.</p>
          <div className="cxl-actions cxl-center">
            <a className="btn-primary" href={applyHref} onClick={onApply}>Apply as a partner</a>
            <a className="btn-ghost cxl-ghost" href={PARTNER_MAIL}>Ask a question first</a>
          </div>
        </div>
      </section>

      <section className="cxl-sec cxl-closing">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">Partner program</p>
          <h2 className="cxl-h2">Know a leader or firm who'd make a great partner?</h2>
          <ShareBar page="partners" center />
        </div>
      </section>
    </>
  );
}
