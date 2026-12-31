// @ts-nocheck
// Simple home page (Dec 31): hand-written in place of the convert-dc output, layout after his "keep it simple, neat and clean" ask.
// The logo below is unchanged. Styles: .sx classes in src/landing/styles.css.
import React from 'react';
import { useDC } from './dc.js';
import { Component } from './logic.js';

const U = (id, w, h) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&h=${h}&q=80`;
// Free Unsplash photos (Unsplash License), no brand marks, hot-linked the same way as brands.sixxab.ai/brands/house.
// Every SIXXAB project with its own photo, in one grid (Dec 31: his ask for a picture on each, plus the projects built Dec 30-31).
const PROJECTS = [
  { href: 'https://cxo.sixxab.com/', name: 'CxO Network', line: 'Fractional leaders on demand', img: 'photo-1517048676732-d65bc937f952', alt: 'A leadership team planning around a table' },
  { href: '/automation', name: 'AI Automation', line: 'One process automated at a fixed price', img: 'photo-1758691737124-05c5bffe46f0', alt: 'A team reviewing work together on a laptop' },
  { href: '/workforce', name: 'SIXXAB Workforce AI', line: 'AI teams for every business function', img: 'photo-1531746790731-6c087fecd65a', alt: 'A white robot hand held out, palm up', isNew: true },
  { href: '/modernize', name: 'SIXXAB Modernize', line: 'Rebuild old apps, data and servers with AI', img: 'photo-1584169417032-d34e8d805e8b', alt: 'A long aisle of equipment cabinets', isNew: true },
  { href: '/relaunch', name: 'SIXXAB Revive', line: 'Get found and grow again', img: 'photo-1753351052363-53ce102830eb', alt: 'A smiling owner standing in her coffee shop' },
  { href: 'https://brands.sixxab.ai/brands', name: 'SIXXAB Brands', line: 'Start and grow your own brand', img: 'photo-1692624569166-675f068a059b', alt: 'A jar of farm honey on a wooden board outdoors' },
  { href: 'https://brands.sixxab.ai/brands/house', name: 'SIXXAB Brand House', line: 'Desks and cabins for founders in Pune', img: 'photo-1760611656615-db3fad24a314', alt: 'A modern office with people working at desks', isNew: true },
  { href: 'https://brands.sixxab.ai/brands/backed', name: 'Backed by SIXXAB', line: 'Apply for backing for your brand', img: 'photo-1521791136064-7986c2920216', alt: 'Two people shaking hands in an office', isNew: true },
  { href: 'https://money.sixxab.com/', name: 'SIXXAB Money', line: 'Your free money coach', img: 'photo-1772588627373-729b0f47e5bb', alt: 'Someone reviewing bills with a calculator and laptop' },
  { href: 'https://school.sixxab.com/', name: 'SIXXAB School', line: 'The School of Real Life', img: 'photo-1758270704080-e3556e6794a7', alt: 'A teacher leading a class of adult learners' },
  { href: 'https://school.sixxab.com/makerlab', name: 'SIXXAB Maker Lab', line: 'Learn by building things', img: 'photo-1791783437744-8ab3cdab2f61', alt: 'A workbench with tools on a pegboard in a teal room' },
  { href: 'https://library.sixxab.com/', name: 'SIXXAB Library', line: 'Books on business and money', img: 'photo-1614620026694-f5f38182ab9f', alt: 'Shelves full of books above a wooden table' },
  { href: 'https://sunilkattikar.com/publish.html', name: 'SIXXAB Publishing', line: 'Write and publish your book', img: 'photo-1434030216411-0b793f4b4173', alt: 'A hand writing notes beside a cup of coffee' },
  { href: '/estates', name: 'SIXXAB Estates', line: 'Buy, rent, invest and build', img: 'photo-1775733924031-521cd86c69cc', alt: 'A modern apartment building with balconies and greenery' },
  { href: '/local', name: 'SIXXAB Local', line: 'One desk for home and society jobs', img: 'photo-1758792930399-72b6a7989891', alt: 'A balcony looking over apartments and green hills', isNew: true },
  { href: '/tech', name: 'SIXXAB Tech', line: 'IT help, briefed and priced for you', img: 'photo-1629904869392-ae2a682d4d01', alt: 'A team working at computers in a sunlit office' },
  { href: '/health', name: 'SIXXAB Health', line: 'Clinics and care, opening soon', img: 'photo-1532938911079-1b06ac7ceec7', alt: 'A doctor in a white coat holding a stethoscope' },
  { href: '/agri', name: 'SIXXAB Agri', line: 'Farms and agri-business, opening soon', img: 'photo-1520052203542-d3095f1b6cf0', alt: 'A farmer in a green rice field below the hills' },
  { href: '/finserv', name: 'SIXXAB Finserv', line: 'Banking and insurance, opening soon', img: 'photo-1512428559087-560fa5ceab42', alt: 'A person using an app on a phone' },
  { href: '/bazaar', name: 'SIXXAB Bazaar', line: 'Retail and wholesale, opening soon', img: 'photo-1562603609-593edb2378a4', alt: 'Garlic and onions laid out at a market' },
  { href: '/campus', name: 'SIXXAB Campus', line: 'Compare courses and colleges', img: 'photo-1663162551013-8bb8ab151e11', alt: 'Students with backpacks walking along a tree-lined path' }
];

export default function Landing(props) {
  const v = useDC(Component, props);
  return (<>
<div className="sx">
<header className="wrap">
<nav aria-label="Main" className="sx-nav">
<a href="/" aria-label="SIXXAB AI home" style={{"display": "flex", "alignItems": "center", "gap": "11px", "lineHeight": "1"}}>
<svg viewBox="0 0 50 42" width="46" height="39" aria-hidden="true" style={{"display": "block"}}><defs><linearGradient id="sxg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{"stopColor": "#F3D27A"}}></stop><stop offset="1" style={{"stopColor": "#C8962F"}}></stop></linearGradient></defs><path fill="url(#sxg)" d="M16,0 L49.4,0 L49,1.6 L36.4,19.6 L48.8,40.3 Q49.2,41.8 47.7,41.8 L32.8,41.8 Q30.6,41.7 31.4,40.4 L33.4,37.7 Q34,37.1 35,37.1 L38.3,37.1 L28.2,19.8 L21.8,11.2 Q21.1,9.2 23,9.1 L27,9.2 L32,15.9 L38.9,8.2 L40.3,5.8 Q40.5,5 39.4,5 L16.4,5 Q13.6,5.4 13.9,8.4 L14.3,10.3 L22.4,20.1 C28.5,26 29.5,31 27.6,35.8 C26.1,39.4 23.5,41.6 20.2,41.7 L1.4,41.8 Q0,41.7 0.4,40.2 L1.6,37.6 L6.4,30.9 L10.3,30.9 Q11.2,31.3 10.8,32.2 L9.2,35.4 Q9,36.8 10.3,36.8 L19.8,36.6 C22.8,35.5 23.6,32 21.9,29 L9.3,14.4 C7.6,12 7.4,6.5 9.5,3.5 C11,1.5 13,0.3 16,0 Z" /></svg>
<span style={{"display": "flex", "flexDirection": "column", "alignItems": "stretch"}}><span style={{"fontFamily": "Montserrat, Manrope, sans-serif", "fontWeight": "700", "fontSize": "20px", "letterSpacing": ".2em", "paddingLeft": ".2em", "whiteSpace": "nowrap", "background": "linear-gradient(180deg, #C9A227, #7A5A17)", "WebkitBackgroundClip": "text", "backgroundClip": "text", "color": "transparent"}}>SIXXAB</span><span style={{"display": "flex", "alignItems": "center", "gap": "7px", "marginTop": "5px", "fontFamily": "Montserrat, Manrope, sans-serif", "fontWeight": "600", "fontSize": "10px", "letterSpacing": ".34em", "paddingLeft": ".34em", "color": "#8A6A0F", "whiteSpace": "nowrap"}}><i style={{"flex": "1", "height": "1.5px", "minWidth": "10px", "background": "#C8962F", "display": "block"}}></i>AI<i style={{"flex": "1", "height": "1.5px", "minWidth": "10px", "background": "#C8962F", "display": "block"}}></i></span></span>
</a>
<div className="links"><a href="#how">How it works</a><a href="#explore">All SIXXAB</a><a href="#pricing">Pricing</a><a href="#faq">Questions</a></div>
<div className="right"><a className="login" href="/login">Log in</a><a className="sx-btn sm" href={v.bookHref} target="_blank" rel="noopener">Book a free call</a>
<button type="button" className="sx-burger" aria-label="Menu" aria-expanded={v.menuOpen ? 'true' : 'false'} onClick={v.toggleMenu}><svg viewBox="0 0 20 14" width="20" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M1 1h18M1 7h18M1 13h18" /></svg></button></div>
</nav>
{v.menuOpen && (<div className="sx-menu"><a href="#how" onClick={v.toggleMenu}>How it works</a><a href="#explore" onClick={v.toggleMenu}>All SIXXAB</a><a href="#pricing" onClick={v.toggleMenu}>Pricing</a><a href="#faq" onClick={v.toggleMenu}>Questions</a><a href="https://cxo.sixxab.com/partners">Partners</a><a href="/login">Log in</a><a href={v.bookHref} target="_blank" rel="noopener">Book a free call</a></div>)}
<div className="sx-hero">
<div>
<p className="sx-pill">SIXXAB AI · Your AI executive team</p>
<h1>More customers.<br />More revenue.<br />One AI <span className="sx-u">executive team.</span><span className="tag">You approve every move.</span></h1>
<p className="lead">AI agents run your marketing, sales, operations and finance every day. Nothing reaches a customer or spends money until you say yes.</p>
<div className="cta"><a className="sx-btn" href={v.bookHref} target="_blank" rel="noopener">Book a free strategy call</a><a className="sx-link" href="/login?next=start">Start your business <span aria-hidden="true">→</span></a></div>
<p className="note">30 minutes with founder Sunil Kattikar. Free, no obligation.</p>
</div>
<div className="sx-pics" aria-hidden="true">
<figure className="p a"><img src={U('photo-1753164597612-5e71b83fda91', 640, 880)} width="640" height="880" alt="" fetchPriority="high" decoding="async" /></figure>
<figure className="p b"><img src={U('photo-1758691737543-09a1b2b715fa', 600, 460)} width="600" height="460" alt="" decoding="async" /></figure>
<div className="p c card"><small>Your AI executive team</small><b>You approve</b><span className="sub">every post, email and payment before it goes out</span><div className="row"><span>Marketing</span><span>Sales</span><span>Finance</span></div></div>
<span className="ring"></span>
</div>
</div>
</header>
<main>
<section className="sx-sec" aria-label="Why SIXXAB"><div className="wrap">
<p className="sx-eyebrow">Why SIXXAB</p>
<p className="sx-statement"><span>Growing a business used to take a full team and a big payroll.</span> Now it takes one founder and AI agents you approve.</p>
</div></section>
<section id="how" className="sx-sec"><div className="wrap">
<p className="sx-eyebrow">How it works</p>
<h2 className="sx-h2">One team of agents, <em>from first customer to $10M.</em></h2>
<ol className="sx-steps">{v.steps.map((s) => (<li key={s.n}><span className="n">{s.n}</span><h3>{s.k}</h3><p>{s.v}</p></li>))}</ol>
</div></section>
<section id="explore" className="sx-sec"><div className="wrap">
<div className="sx-head"><div><p className="sx-eyebrow">All SIXXAB</p><h2 className="sx-h2">Pick what you <em>want to grow.</em></h2></div></div>
<div className="sx-grid sx-projects">{PROJECTS.map((t) => (<a key={t.name} className="sx-tile ph" href={t.href}><span className="im"><img src={U(t.img, 640, 400)} srcSet={`${U(t.img, 360, 225)} 360w, ${U(t.img, 640, 400)} 640w`} sizes="(max-width: 920px) 50vw, 380px" width="640" height="400" alt={t.alt} loading="lazy" decoding="async" />{t.isNew && <em className="new">New</em>}</span><b>{t.name}</b><span>{t.line}</span></a>))}</div>
</div></section>
<section id="pricing" className="sx-sec"><div className="wrap">
<p className="sx-eyebrow">Pricing</p>
<h2 className="sx-h2">One plan <em>for each stage.</em></h2>
<div className="sx-plans">{v.plans.map((p) => (<div key={p.name} className={p.hl ? 'sx-plan hl' : 'sx-plan'}><span className="who">{p.who}</span><h3>{p.name}</h3><div className="price">{p.price} <small>/ month, from</small></div><ul>{p.features.map((f) => (<li key={f}>{f}</li>))}</ul><a className={p.hl ? 'sx-btn' : 'sx-ghost'} href={p.href}>{p.cta}</a></div>))}</div>
<p className="sx-fine">Prices in US dollars. Every plan is a 12-month contract.</p>
</div></section>
<section id="faq" className="sx-sec"><div className="wrap sx-faq">
<div><p className="sx-eyebrow">Questions</p><h2 className="sx-h2">Questions, <em>answered.</em></h2><p className="sx-sub"><a className="sx-link" href="mailto:support@sunilkattikar.com">Still curious? Email Sunil</a></p></div>
<div>{v.faq.map((f) => (<details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>))}</div>
</div></section>
<section id="begin" className="sx-close"><div className="wrap">
<h2 className="sx-h2">Your next 90 days, <em>planned in one call.</em></h2>
<p className="sx-sub">Book 30 minutes with Sunil Kattikar, founder of SIXXAB AI, and leave with the plan that fits your business.</p>
<div className="cta"><a className="sx-btn" href={v.bookHref} target="_blank" rel="noopener">Book a free strategy call</a><a className="sx-link" href="mailto:support@sunilkattikar.com?subject=SIXXAB%20AI%20strategy%20call">Or email Sunil</a></div>
</div></section>
</main>
<footer className="wrap sx-foot"><span>© 2026 SIXXAB AI · sixxab.ai</span><nav aria-label="Footer"><a href="https://money.sixxab.com/">SIXXAB Money</a><a href="https://school.sixxab.com/">SIXXAB School</a><a href="https://library.sixxab.com/">SIXXAB Library</a><a href="https://brands.sixxab.ai/brands">SIXXAB Brands</a><a href="https://sunilkattikar.com/">Founder</a><a href="/investors">Investors</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="mailto:support@sunilkattikar.com">Contact</a></nav></footer>
</div>
</>);
}
