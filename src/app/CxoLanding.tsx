// The public landing page of the SIXXAB CxO Network (cxo.sixxab.com, signed out). It explains the idea, how the work
// flows, and how members and partners get paid. The pay example uses the same split as the platform (core/network.ts),
// so the page can never promise a different number than an offer would show. Kept out of search until launch.
import React, { useMemo, useState } from 'react';
import { Brand } from './ui';
import { MONTHLY_CREDIT_CAP, NON_SOLICIT_MONTHS, POOL_SHARES, TAKE_RATES, computeSplit, type Source } from '../../core/network';
import { ShareBar } from './CxoShareBar';
import { FOUNDATION_LIST, FoundingOffer } from './CxoOffer';
import { FOUNDING_OFFER } from '../../core/offer';

const APPLY = '/login?next=cxo';
const pct = (n: number) => `${Math.round(n * 100)}%`;
const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** The example team used on the page: one engagement lead, one specialist and two associates. */
const TEAM = [
  { memberId: 'lead', role: 'lead' as const },
  { memberId: 'spec', role: 'specialist' as const },
  { memberId: 'assoc1', role: 'associate' as const },
  { memberId: 'assoc2', role: 'associate' as const },
];

const SOURCE_LABEL: Record<Source, string> = { sixxab: 'SIXXAB', partner: 'A partner', member: 'You' };

export default function CxoLanding() {
  return (
    <div className="cxl">
      <Nav />
      <Hero />
      <FoundingOffer applyHref={APPLY} />
      <Idea />
      <How />
      <Fractional />
      <Paid />
      <Partners />
      <Teams />
      <Trust />
      <Founder />
      <Faq />
      <Closing />
      <footer className="cxl-foot">
        <span>© {new Date().getFullYear()} SIXXAB AI</span>
        <a href="https://sixxab.ai">sixxab.ai</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </footer>
    </div>
  );
}

function Nav() {
  return (
    <header className="cxl-nav">
      <div className="cxl-nav-brand"><Brand /><span className="cxl-nav-tag">CxO Network</span></div>
      <nav className="cxl-nav-links" aria-label="Sections">
        <a href="#free">Free to join</a>
        <a href="#idea">The idea</a>
        <a href="#how">How it works</a>
        <a href="#paid">How you get paid</a>
        <a href="#partners">Partners</a>
        <a href="#faq">Questions</a>
      </nav>
      <div className="cxl-nav-cta">
        <a className="cxl-link" href={APPLY}>Sign in</a>
        <a className="btn-primary cxl-btn-sm" href={APPLY}>Apply free</a>
      </div>
    </header>
  );
}

function Hero() {
  const ex = computeSplit(10000, 'sixxab', TEAM, 'pod');
  const lead = ex.lines.find((l) => l.role === 'lead')!.cents / 100;
  const spec = ex.lines.find((l) => l.role === 'specialist')!.cents / 100;
  return (
    <section className="cxl-hero">
      <div className="cxl-hero-copy">
        <p className="cxl-eyebrow">SIXXAB CxO Network · Pilot now open · Free to join</p>
        <h1 className="cxl-h1">Leadership on demand, <em>powered by AI agents</em></h1>
        <p className="cxl-sub">
          Join a network of experienced leaders and emerging talent who deliver AI projects for small and mid-sized businesses.
          SIXXAB brings the clients and the agents. You bring the judgment, and your team keeps most of what the work earns.
        </p>
        <div className="cxl-actions">
          <a className="btn-primary" href={APPLY}>Apply to join free</a>
          <a className="btn-ghost cxl-ghost" href="#free">See the founding offer</a>
        </div>
        <ul className="cxl-chips" aria-label="At a glance">
          <li><strong>Free</strong> to apply and join</li>
          <li><strong>Up to 85%</strong> of every fee to the team</li>
          <li><strong>USD or INR</strong> payouts</li>
          <li><strong>AI agents</strong> on every project</li>
        </ul>
      </div>
      <figure className="cxl-hero-vis">
        <img src="/media/partner-certification.webp" alt="SIXXAB leaders connected across a glowing globe, with a gold certification seal" width="1400" height="781" loading="eager" decoding="async" />
        <div className="cxl-float cxl-float-a" aria-hidden="true">
          <span className="cxl-float-k">New offer</span>
          <strong>Engagement lead</strong>
          <span>AI front desk for a dental clinic · 6 weeks</span>
          <span className="cxl-float-v">Your share {usd(lead)}</span>
        </div>
        <div className="cxl-float cxl-float-b" aria-hidden="true">
          <span className="cxl-float-k">Payout approved</span>
          <strong>{usd(spec)}</strong>
          <span>Specialist · paid in USD</span>
        </div>
        <figcaption className="sr-only">Example offer and payout cards for a $10,000 project.</figcaption>
      </figure>
    </section>
  );
}

function Section({ id, eyebrow, title, intro, children, tone }: { id: string; eyebrow: string; title: React.ReactNode; intro?: React.ReactNode; children: React.ReactNode; tone?: 'deep' }) {
  return (
    <section id={id} className={`cxl-sec${tone === 'deep' ? ' cxl-deep' : ''}`} aria-labelledby={`${id}-h`}>
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">{eyebrow}</p>
        <h2 id={`${id}-h`} className="cxl-h2">{title}</h2>
        {intro && <p className="cxl-intro">{intro}</p>}
        {children}
      </div>
    </section>
  );
}

function Idea() {
  return (
    <Section id="idea" eyebrow="The idea" title="One network. Every leadership skill a growing business needs."
      intro="Small and mid-sized businesses need AI, strategy and transformation, but can't hire a full C-suite or a big consulting firm. The CxO Network gives them a matched team in days, and gives you meaningful work without having to sell it.">
      <div className="cxl-split">
        <ol className="cxl-cards cxl-cards-num">
          <li>
            <h3>Businesses ask</h3>
            <p>A clinic, law firm or contractor comes to SIXXAB with a need: an AI front desk, a growth plan, a move to the cloud.</p>
          </li>
          <li>
            <h3>The network matches</h3>
            <p>SIXXAB's matching agents shortlist members by skill, industry, availability and track record. A person approves every team.</p>
          </li>
          <li>
            <h3>Agents multiply the team</h3>
            <p>Every member works with SIXXAB's AI agents for research, proposals, delivery and follow-up, so a small team delivers like a big one.</p>
          </li>
        </ol>
        <figure className="cxl-vis">
          <img src="/media/ai-agency.webp" alt="A SIXXAB hub of people and AI agents serving a ring of local businesses" width="1400" height="781" loading="lazy" decoding="async" />
          <figcaption>Every project comes from a real business that SIXXAB has signed and bills.</figcaption>
        </figure>
      </div>
      <div className="cxl-band">
        <p><strong>Built to share the value.</strong> Most of every project fee goes to the people who deliver it: {pct(1 - TAKE_RATES.sixxab)} to {pct(1 - TAKE_RATES.member)}, depending on who brought the client. Better work earns bigger roles, certifications and Credits, not a race to the lowest bid.</p>
      </div>
    </Section>
  );
}

function How() {
  const steps: [string, string][] = [
    ['Apply', 'Share your skills, industries, the hours you can give each week, and whether you want to be paid in dollars or rupees.'],
    ['Get reviewed and certified', 'A person at SIXXAB reviews every application. Certification goes from Foundation to Practitioner to Lead.'],
    ['Get matched', 'Offers show your role, hours, weeks and your share before you say yes. Accept only what fits.'],
    ['Deliver with AI agents', 'Work from your SIXXAB workspace with agents beside you. The client rates the work at the end.'],
    ['Get paid', 'Once the client accepts the delivery, a person at SIXXAB approves the payout and you are paid in USD or INR.'],
  ];
  return (
    <Section id="how" eyebrow="How it works" title="From application to payout in five steps" tone="deep">
      <div className="cxl-split cxl-split-rev">
        <figure className="cxl-vis cxl-vis-tall">
          <img src="/media/how-boardroom.webp" alt="A team of people and AI agents around a gold table while the engagement lead approves the plan" width="1000" height="1241" loading="lazy" decoding="async" />
        </figure>
        <ol className="cxl-steps">
          {steps.map(([h, p], i) => (
            <li key={h}>
              <span className="cxl-step-n" aria-hidden="true">{i + 1}</span>
              <div><h3>{h}</h3><p>{p}</p></div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}

function Fractional() {
  const seats = ['CEO', 'COO', 'CFO', 'CTO', 'CIO', 'CMO', 'CRO', 'CDO', 'Chief AI Officer', 'CHRO', 'CISO', 'CPO', 'Chief Strategy Officer', 'General Counsel', 'Chief Customer Officer', 'Supply chain', 'ESG'];
  const phases: [string, string][] = [
    ['Startup', 'Understand fractional work, tell your executive story, learn the workspace and AI basics.'],
    ['Struggle', 'Pick your offer and pricing, build your brand and practice, set up your personal agent.'],
    ['Scale', 'Run discovery calls, write proposals, handle objections and use AI diagnostics.'],
    ['Success', 'Deliver the first 90 days, report to boards and owners, run on data and agents.'],
    ['Significance', 'Run three to five clients, lead teams, manage cyber risk and AI governance.'],
    ['SIXXAB', 'Renew and get referrals, mentor pods, publish and lead an agent team.'],
  ];
  return (
    <Section id="fractional" eyebrow="Fractional CxO practice" title="Build a practice of three to five clients, with a personal CxO agent"
      intro="Growing businesses need a CFO, CTO or CMO for a day a week, not a full-time hire. SIXXAB brings them from its CRM and consulting leads, matches the seat to a certified member, and gives every CxO a personal AI agent that drafts the diagnostic, strategy and roadmap with them.">
      <ul className="cxl-cards cxl-cards-3">
        <li><h3>Every seat</h3><p>{seats.join(', ')}. Pick the seat you lead and up to two more you can cover.</p></li>
        <li><h3>Ways to work</h3><p>Advisory (a few hours a week), fractional (about a day), embedded (two days), interim or a fixed sprint. You agree each fee with the client.</p></li>
        <li><h3>Your personal agent</h3><p>Works from your plan and client notes to draft diagnostics, strategy on a page, 30/60/90-day roadmaps and board updates. It drafts; you decide what goes to the client.</p></li>
      </ul>
      <h3 className="cxl-h3">The Academy: six phases, soft, hard, tech and AI skills</h3>
      <ol className="cxl-steps">
        {phases.map(([h, p], i) => (
          <li key={h}><span className="cxl-step-n" aria-hidden="true">{i + 1}</span><div><h3>{h}</h3><p>{p}</p></div></li>
        ))}
      </ol>
      <div className="cxl-band">
        <p><strong>Certification you earn, reviewed by a person.</strong> Fractional CxO Foundation, Certified Fractional CxO, then Senior Fractional CxO, plus role tracks for every seat. Lessons, quizzes and an AI coach help you practise; the Head of Coaching reviews your assignments and decides each level. Three to five clients and $10k to $20k a month is the goal the program is built around, not a promise of income.</p>
      </div>
    </Section>
  );
}

function Paid() {
  const [source, setSource] = useState<Source>('sixxab');
  const [fee, setFee] = useState(10000);
  const [pod, setPod] = useState(true);
  const split = useMemo(() => computeSplit(fee, source, TEAM, pod ? 'pod' : null), [fee, source, pod]);
  const sum = (role: string) => split.lines.filter((l) => l.role === role).reduce((n, l) => n + l.cents, 0) / 100;
  const parts = [
    { key: 'sixxab', label: 'SIXXAB', note: 'Finds the client, runs the platform and agents, bills and collects', usd: split.takeCents / 100 },
    { key: 'lead', label: 'Engagement lead', note: '1 person', usd: sum('lead') },
    { key: 'specialist', label: 'Specialist', note: '1 person', usd: sum('specialist') },
    { key: 'associate', label: 'Associates', note: `2 people, ${usd(sum('associate') / 2)} each`, usd: sum('associate') },
    ...(pod ? [{ key: 'pod', label: 'Pod partner', note: 'Built and vouches for the team', usd: sum('pod') }] : []),
  ];
  return (
    <Section id="paid" eyebrow="How you get paid" title="Most of every fee goes to the people who deliver"
      intro="Each project fee splits two ways: SIXXAB's share for finding the client, running the platform and billing, and the team pool for the people who do the work. Try it with your own numbers.">
      <div className="cxl-calc glass-card">
        <div className="cxl-calc-controls">
          <fieldset className="cxl-seg">
            <legend>Who brought the client?</legend>
            {(Object.keys(TAKE_RATES) as Source[]).map((s) => (
              <button key={s} type="button" aria-pressed={source === s} className={source === s ? 'on' : ''} onClick={() => setSource(s)}>
                {SOURCE_LABEL[s]}<span>SIXXAB keeps {pct(TAKE_RATES[s])}</span>
              </button>
            ))}
          </fieldset>
          <label className="cxl-range">
            <span>Project fee <strong>{usd(fee)}</strong></span>
            <input type="range" min={5000} max={50000} step={2500} value={fee} onChange={(e) => setFee(Number(e.target.value))} aria-label="Project fee in US dollars" />
          </label>
          <label className="cxl-toggle">
            <input type="checkbox" checked={pod} onChange={(e) => setPod(e.target.checked)} />
            <span>Team comes from a partner's pod</span>
          </label>
        </div>
        <div className="cxl-bar" role="img" aria-label={parts.map((p) => `${p.label} ${usd(p.usd)}`).join(', ')}>
          {parts.map((p) => <span key={p.key} className={`cxl-bar-${p.key}`} style={{ flexGrow: Math.max(p.usd, 1) }} />)}
        </div>
        <ul className="cxl-legend">
          {parts.map((p) => (
            <li key={p.key}>
              <i className={`cxl-dot cxl-bar-${p.key}`} aria-hidden="true" />
              <div>
                <span className="cxl-legend-l">{p.label} <em>{pct(p.usd / fee)}</em></span>
                <strong>{usd(p.usd)}</strong>
                <span className="cxl-legend-n">{p.note}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="cxl-pool">Team pool: <strong>{usd(split.poolCents / 100)}</strong> of {usd(fee)}, shared {POOL_SHARES.lead}/{POOL_SHARES.specialist}/{POOL_SHARES.associate}/{POOL_SHARES.pod} between lead, specialists, associates and pod partner. With no pod partner, that share goes to the team.</p>
        <p className="fine">An example for a team of one engagement lead, one specialist and two associates, not a promise of earnings. Your offer shows your exact share before you accept, and the signed engagement terms set the final amount.</p>
      </div>
      <ul className="cxl-cards cxl-cards-3">
        <li>
          <h3>SIXXAB bills the client</h3>
          <p>Clients sign with and pay SIXXAB, so you never chase an invoice or negotiate a rate on your own.</p>
        </li>
        <li>
          <h3>Paid in your currency</h3>
          <p>Choose US dollars or Indian rupees. Payouts go out after the client accepts the delivery and a person at SIXXAB approves the payout.</p>
        </li>
        <li>
          <h3>SIXXAB Credits on top</h3>
          <p>Earn Credits for certifications, referrals and great work, up to {MONTHLY_CREDIT_CAP} a month, and use them inside SIXXAB. Credits have no cash value and can't be transferred or cashed out.</p>
        </li>
      </ul>
    </Section>
  );
}

function Partners() {
  return (
    <Section id="partners" eyebrow="Partner program" title="Bring clients. Build a pod. Earn on every project." tone="deep"
      intro="Partners are leaders and firms who bring work into the network and build their own bench of members. The more you bring and build, the more of each project stays with your people.">
      <div className="cxl-split">
        <ul className="cxl-cards cxl-cards-2">
          <li>
            <span className="cxl-stat">{pct(1 - TAKE_RATES.partner)}</span>
            <h3>Bring a client</h3>
            <p>When a partner brings the client, SIXXAB keeps {pct(TAKE_RATES.partner)} and the rest goes to the delivery team.</p>
          </li>
          <li>
            <span className="cxl-stat">{POOL_SHARES.pod}%</span>
            <h3>Run a pod</h3>
            <p>Build and vouch for your own team. As pod partner you earn {POOL_SHARES.pod}% of the team pool on every project your pod delivers.</p>
          </li>
          <li>
            <span className="cxl-stat">{pct(1 - TAKE_RATES.member)}</span>
            <h3>Serve your own clients</h3>
            <p>Deliver your existing clients with SIXXAB's agents and network behind you. SIXXAB keeps {pct(TAKE_RATES.member)}.</p>
          </li>
          <li>
            <span className="cxl-stat">3 levels</span>
            <h3>Get certified</h3>
            <p>Foundation, Practitioner and Lead certifications open bigger roles and earn Credits along the way.</p>
          </li>
        </ul>
        <figure className="cxl-vis">
          <img src="/media/team-scale.webp" alt="A path of four rising platforms, from one person to a large organization" width="1600" height="893" loading="lazy" decoding="async" />
          <figcaption>Grow from a single seat to a pod that delivers for many clients.</figcaption>
        </figure>
      </div>
      <p className="cxl-note cxl-note-center">Certified partners who have delivered a project with the network can run their own business on sixxab.ai. Clients you meet through SIXXAB stay SIXXAB's for {NON_SOLICIT_MONTHS} months after your last engagement with them.</p>
      <div className="cxl-actions cxl-center">
        <a className="btn-ghost cxl-ghost" href="/cxo/partners">See the partner program and terms</a>
      </div>
    </Section>
  );
}

function Teams() {
  const roles: [string, string, string][] = [
    ['Engagement lead', `${POOL_SHARES.lead}% of the pool`, 'A CxO or senior leader who owns the outcome and the client relationship.'],
    ['Specialists', `${POOL_SHARES.specialist}% of the pool`, 'Deep skill in AI, data, cloud, security, finance or operations.'],
    ['Associates', `${POOL_SHARES.associate}% of the pool`, 'Emerging talent who build, test and document, and learn on real projects.'],
    ['Pod partner', `${POOL_SHARES.pod}% of the pool`, 'The partner who built the team and stands behind its quality.'],
    ['AI agents', 'Included', 'Research, proposals, delivery and follow-up, with a person approving what reaches the client.'],
  ];
  return (
    <Section id="teams" eyebrow="Hybrid teams" title="Experience and fresh talent on every team">
      <div className="cxl-split">
        <figure className="cxl-pod">
          <PodArt />
          <figcaption className="sr-only">A hybrid team: an engagement lead, specialists and associates around SIXXAB's AI agents, serving one client.</figcaption>
        </figure>
        <ul className="cxl-roles">
          {roles.map(([h, s, p]) => (
            <li key={h}>
              <div className="cxl-role-top"><h3>{h}</h3><span>{s}</span></div>
              <p>{p}</p>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

function Trust() {
  const points: [string, string][] = [
    ['People decide', 'A person activates every member, approves every team and signs off every client update.'],
    ['Payouts are checked', 'Every payout batch is prepared from the agreed split and approved by a person before anyone is paid.'],
    ['Clients stay private', 'Client names are shared with the team only once an engagement starts.'],
    ['Quality is rated', 'Clients rate every engagement, and ratings shape the next match.'],
  ];
  return (
    <Section id="trust" eyebrow="Trust" title="People decide. Agents do the legwork." tone="deep">
      <ul className="cxl-cards cxl-cards-4">
        {points.map(([h, p]) => <li key={h}><h3>{h}</h3><p>{p}</p></li>)}
      </ul>
    </Section>
  );
}

function Founder() {
  return (
    <section className="cxl-sec" aria-label="Founder">
      <div className="cxl-wrap cxl-founder glass-card">
        <img src="/media/founder-sunil.webp" alt="Sunil Kattikar, founder of SIXXAB AI" width="600" height="702" loading="lazy" decoding="async" />
        <div>
          <p className="cxl-eyebrow">Founded by Sunil Kattikar</p>
          <h2 className="cxl-h3">Built by a transformation leader, for the leaders who come next</h2>
          <p>Sunil spent 26 years leading digital transformation, cloud and AI programs, including 17 years at Infosys. The CxO Network puts that kind of experience, and the next generation of talent, in reach of every growing business.</p>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const qs: [string, string][] = [
    ['Who can apply?', 'Experienced leaders, such as CxOs, VPs, directors and senior consultants, and emerging talent with AI, technology or business skills. The pilot pays in US dollars or Indian rupees.'],
    ['Do I have to find clients?', 'No. SIXXAB brings the work. If you bring your own client, more of the fee stays with your team.'],
    ['How do I know what I will earn?', 'Every offer shows your role, hours, weeks and your share before you accept. The signed engagement terms set the final amount.'],
    ['When do I get paid?', 'After the client accepts the delivery and a person at SIXXAB approves the payout batch.'],
    ['What are SIXXAB Credits?', `Rewards for certifications, referrals and great work, up to ${MONTHLY_CREDIT_CAP} a month, used inside SIXXAB. They have no cash value and can't be transferred or cashed out.`],
    ['Does it cost anything to join?', `No. Applying and joining are free, and you don't pay to receive offers or accept work. The first ${FOUNDING_OFFER.seats} members also take the Foundation certification free (normally ${FOUNDATION_LIST}). SIXXAB earns its share from the client projects it bills.`],
    ['How big is the pilot?', 'Ten members: five experienced leaders and five emerging talent, delivering the first SIXXAB projects.'],
    ['Can I run my own business on sixxab.ai?', 'Yes, as a partner. Once you hold a SIXXAB certification and have delivered your first project with the network, you can ask to start your own business on sixxab.ai. A person at SIXXAB approves each one.'],
    ['Can I work directly with a client I met through SIXXAB?', `Not for ${NON_SOLICIT_MONTHS} months after your last engagement with them. If they want more work, it comes through SIXXAB and you still earn your share. Clients you already had, or win yourself, are yours.`],
  ];
  return (
    <Section id="faq" eyebrow="Questions" title="Good to know">
      <div className="cxl-faq">
        {qs.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

function Closing() {
  return (
    <section className="cxl-sec cxl-closing">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">Pilot · {FOUNDING_OFFER.seats} founding seats · Free to join</p>
        <h2 className="cxl-h2">Lead the AI projects growing businesses are waiting for</h2>
        <p className="cxl-intro">Five experienced leaders and five emerging talent will deliver the first SIXXAB projects. Joining is free, and founding members take the Foundation certification free. Apply today and a person at SIXXAB will review your application.</p>
        <div className="cxl-actions cxl-center">
          <a className="btn-primary" href={APPLY}>Apply to join free</a>
          <a className="btn-ghost cxl-ghost" href={APPLY}>I already applied</a>
        </div>
        <ShareBar page="network" label="Know someone who fits? Share the network" center />
      </div>
    </section>
  );
}

/** An original illustration of a hybrid team: lead, specialists and associates around SIXXAB's AI agents, serving a client. */
function PodArt() {
  const person = (x: number, y: number, r: number, fill: string) => (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r * 1.55} fill="url(#cxl-halo)" />
      <circle r={r} fill="#0f2747" stroke={fill} strokeWidth={2} />
      <circle cy={-r * 0.28} r={r * 0.3} fill={fill} />
      <path d={`M ${-r * 0.55} ${r * 0.55} Q 0 ${-r * 0.05} ${r * 0.55} ${r * 0.55} Z`} fill={fill} />
    </g>
  );
  const nodes: { x: number; y: number; r: number; label: string; c: string }[] = [
    { x: 300, y: 70, r: 34, label: 'Engagement lead', c: '#F3D27A' },
    { x: 120, y: 170, r: 26, label: 'Specialist', c: '#E7C766' },
    { x: 480, y: 170, r: 26, label: 'Specialist', c: '#E7C766' },
    { x: 170, y: 330, r: 22, label: 'Associate', c: '#C9A227' },
    { x: 430, y: 330, r: 22, label: 'Associate', c: '#C9A227' },
  ];
  return (
    <svg viewBox="0 0 600 430" role="img" aria-label="A hybrid team around SIXXAB's AI agents">
      <defs>
        <radialGradient id="cxl-core" cx="50%" cy="45%" r="55%"><stop offset="0" stopColor="#F3D27A" /><stop offset=".55" stopColor="#C8962F" /><stop offset="1" stopColor="#7a5a17" /></radialGradient>
        <radialGradient id="cxl-halo" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#E7C766" stopOpacity=".28" /><stop offset="1" stopColor="#E7C766" stopOpacity="0" /></radialGradient>
        <radialGradient id="cxl-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#E7C766" stopOpacity=".35" /><stop offset="1" stopColor="#071426" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="300" cy="215" r="190" fill="url(#cxl-glow)" />
      <ellipse cx="300" cy="215" rx="200" ry="150" fill="none" stroke="#C9A227" strokeOpacity=".25" strokeDasharray="3 7" />
      <ellipse cx="300" cy="215" rx="130" ry="96" fill="none" stroke="#C9A227" strokeOpacity=".18" />
      {nodes.map((n, i) => <line key={i} x1={300} y1={215} x2={n.x} y2={n.y} stroke="#E7C766" strokeOpacity={0.5} strokeWidth={1.6} />)}
      <line x1={300} y1={215} x2={545} y2={330} stroke="#E7C766" strokeOpacity={0.5} strokeWidth={1.6} strokeDasharray="5 5" />
      <line x1={300} y1={215} x2={78} y2={322} stroke="#E7C766" strokeOpacity={0.5} strokeWidth={1.6} strokeDasharray="5 5" />
      <g transform="translate(300 215)">
        <circle r="62" fill="url(#cxl-halo)" />
        <polygon points="0,-46 40,-23 40,23 0,46 -40,23 -40,-23" fill="url(#cxl-core)" stroke="#FFF1C8" strokeOpacity=".6" />
        <text y="-4" textAnchor="middle" fontFamily="Montserrat, Manrope, sans-serif" fontWeight="700" fontSize="15" fill="#1a1405" letterSpacing="1.5">AI</text>
        <text y="14" textAnchor="middle" fontFamily="Manrope, sans-serif" fontWeight="700" fontSize="10" fill="#1a1405" letterSpacing="1">AGENTS</text>
        {[0, 72, 144, 216, 288].map((a) => (
          <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 74} cy={Math.sin((a * Math.PI) / 180) * 56} r="4" fill="#F3D27A" />
        ))}
      </g>
      {nodes.map((n, i) => (
        <g key={i}>
          {person(n.x, n.y, n.r, n.c)}
          <text x={n.x} y={i === 0 ? n.y - n.r - 14 : n.y + n.r + 20} textAnchor="middle" fontFamily="Manrope, sans-serif" fontSize="13" fill="#F3EBD8">{n.label}</text>
        </g>
      ))}
      <g transform="translate(545 330)">
        <circle r="44" fill="url(#cxl-halo)" />
        <path d="M -24 18 V -6 L 0 -22 L 24 -6 V 18 Z" fill="#0f2747" stroke="#E7C766" strokeWidth="2" />
        <rect x="-7" y="2" width="14" height="16" fill="#E7C766" />
        <text y="42" textAnchor="middle" fontFamily="Manrope, sans-serif" fontSize="13" fill="#F3EBD8">Client</text>
      </g>
      <g transform="translate(55 330)">
        <circle r="40" fill="url(#cxl-halo)" />
        <circle r="22" fill="#0f2747" stroke="#F3D27A" strokeWidth="2" strokeDasharray="4 3" />
        <path d="M -9 -2 L -2 6 L 10 -8" fill="none" stroke="#F3D27A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <text y="42" textAnchor="middle" fontFamily="Manrope, sans-serif" fontSize="13" fill="#F3EBD8">Pod partner</text>
      </g>
    </svg>
  );
}
