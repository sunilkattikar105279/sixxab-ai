// @ts-nocheck
// Generated from the approved design artboard by scripts/convert-dc.mjs. Do not hand-edit layout here.
import React from 'react';
import { useDC } from './dc.js';
import { Component } from './logic.js';

export default function Landing(props) {
  const v = useDC(Component, props);
  return (<>
<div style={{"width": "100%", "minWidth": "0", "background": "#F6F8FA", "color": "#0F1F33", "fontFamily": "'Manrope', system-ui, sans-serif"}}>
<header className="hero" style={{"position": "relative", "background": "#F6F8FA", "minHeight": "min(86vh, 860px)", "overflow": "hidden", "display": "flex", "flexDirection": "column", "paddingBottom": "32px"}}>
<nav aria-label="Main" style={{"position": "relative", "zIndex": "5", "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "16px", "padding": "36px clamp(22px, 8vw, 120px) 0"}}>
<a href="/" aria-label="SIXXAB AI home" style={{"display": "flex", "alignItems": "center", "gap": "11px", "lineHeight": "1"}}>
<svg viewBox="0 0 50 42" width="46" height="39" aria-hidden="true" style={{"display": "block"}}><defs><linearGradient id="sxg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{"stopColor": "#F3D27A"}}></stop><stop offset="1" style={{"stopColor": "#C8962F"}}></stop></linearGradient></defs><path fill="url(#sxg)" d="M16,0 L49.4,0 L49,1.6 L36.4,19.6 L48.8,40.3 Q49.2,41.8 47.7,41.8 L32.8,41.8 Q30.6,41.7 31.4,40.4 L33.4,37.7 Q34,37.1 35,37.1 L38.3,37.1 L28.2,19.8 L21.8,11.2 Q21.1,9.2 23,9.1 L27,9.2 L32,15.9 L38.9,8.2 L40.3,5.8 Q40.5,5 39.4,5 L16.4,5 Q13.6,5.4 13.9,8.4 L14.3,10.3 L22.4,20.1 C28.5,26 29.5,31 27.6,35.8 C26.1,39.4 23.5,41.6 20.2,41.7 L1.4,41.8 Q0,41.7 0.4,40.2 L1.6,37.6 L6.4,30.9 L10.3,30.9 Q11.2,31.3 10.8,32.2 L9.2,35.4 Q9,36.8 10.3,36.8 L19.8,36.6 C22.8,35.5 23.6,32 21.9,29 L9.3,14.4 C7.6,12 7.4,6.5 9.5,3.5 C11,1.5 13,0.3 16,0 Z" /></svg>
<span style={{"display": "flex", "flexDirection": "column", "alignItems": "stretch"}}><span style={{"fontFamily": "Montserrat, Manrope, sans-serif", "fontWeight": "700", "fontSize": "20px", "letterSpacing": ".2em", "paddingLeft": ".2em", "whiteSpace": "nowrap", "background": "linear-gradient(180deg, #C9A227, #7A5A17)", "WebkitBackgroundClip": "text", "backgroundClip": "text", "color": "transparent"}}>SIXXAB</span><span style={{"display": "flex", "alignItems": "center", "gap": "7px", "marginTop": "5px", "fontFamily": "Montserrat, Manrope, sans-serif", "fontWeight": "600", "fontSize": "10px", "letterSpacing": ".34em", "paddingLeft": ".34em", "color": "#8A6A0F", "whiteSpace": "nowrap"}}><i style={{"flex": "1", "height": "1.5px", "minWidth": "10px", "background": "#C8962F", "display": "block"}}></i>AI<i style={{"flex": "1", "height": "1.5px", "minWidth": "10px", "background": "#C8962F", "display": "block"}}></i></span></span>
</a>
<div className="navlinks" style={{"alignItems": "center", "gap": "26px", "fontSize": "14px", "fontVariationSettings": "'wght' 506", "whiteSpace": "nowrap"}}>
<a href="#team">Your AI team</a>
<a href="#pricing">Pricing</a>
<a href="/audit">Free AI audit</a>
<a href="#explore">All SIXXAB</a>
<a href="#contact">Contact</a>
</div>
<div className="navlinks" style={{"alignItems": "center", "gap": "18px", "fontSize": "14px", "fontVariationSettings": "'wght' 506", "whiteSpace": "nowrap"}}>
<a href="/login">Log in</a>
<a href="/login?next=trial" style={{"display": "inline-flex", "alignItems": "center", "justifyContent": "center", "minHeight": "44px", "padding": "10px 18px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "14px", "fontVariationSettings": "'wght' 600", "background": "linear-gradient(180deg, #14897F, #0F766E)", "color": "#FFFFFF"}}>Start free trial</a>
</div>
<button type="button" className="burger" aria-label="Menu" aria-expanded={v.menuOpen} onClick={v.toggleMenu} style={{"width": "48px", "height": "44px", "alignItems": "center", "justifyContent": "center", "borderRadius": "999px", "border": "1.6px solid rgba(15,118,110,.72)", "background": "rgba(15,31,51,0.04)", "color": "#0F1F33", "cursor": "pointer"}}>
<svg viewBox="0 0 22 14" width="20" height="14" aria-hidden="true" style={{"fill": "none", "stroke": "currentColor", "strokeWidth": "1.5", "strokeLinecap": "round"}}><path d="M1 1 H21" /><path d="M1 7 H21" /><path d="M1 13 H21" /></svg>
</button>
</nav>
{v.menuOpen ? (<>
<div style={{"position": "absolute", "zIndex": "6", "top": "96px", "right": "22px", "width": "min(300px, 82vw)", "padding": "14px", "borderRadius": "22px", "display": "flex", "flexDirection": "column", "gap": "2px", "background": "linear-gradient(180deg, rgba(15,31,51,0.1), rgba(15,31,51,0.045)), linear-gradient(180deg, rgba(246,248,250,0.72), rgba(246,248,250,0.82))", "backdropFilter": "blur(26px)", "boxShadow": "0 14px 38px rgba(4,12,24,.45)"}}>
<a href="/login?next=trial" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Start free 14-day trial</a>
<a href="/audit" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Free AI Business Audit</a>
<a href={v.bookHref} target="_blank" rel="noopener" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Book a free strategy call</a>
<a href="#contact" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Contact us</a>
<a href="#team" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Your AI team</a>
<a href="#how" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>How it works</a>
<a href="#paths" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Growth stages</a>
<a href="#pricing" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Pricing</a>
<a href="#explore" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>All SIXXAB</a>
<a href="#partners" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Partners</a>
<a href="/investors" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Investors</a>
<a href="/login" style={{"padding": "13px 14px", "minHeight": "44px", "boxSizing": "border-box", "fontSize": "16px"}}>Log in</a>
<a href="/login?next=start" style={{"marginTop": "8px", "padding": "13px 18px", "textAlign": "center", "border": "1.6px solid rgba(15,118,110,.72)", "borderRadius": "999px", "fontSize": "16px"}}>Start your business</a>
</div>
</>) : null}
<div style={{"position": "relative", "zIndex": "1", "flex": "1", "display": "flex", "flexDirection": "column", "justifyContent": "center", "padding": "0 clamp(22px, 8vw, 120px)"}}>
<div className="split" style={{"width": "100%", "maxWidth": "1200px", "margin": "0 auto", "display": "grid", "gridTemplateColumns": "minmax(0,1.2fr) minmax(0,1fr)", "gap": "clamp(24px, 4vw, 56px)", "alignItems": "center"}}>
<div className="hero-copy" style={{"display": "flex", "flexDirection": "column", "gap": "22px"}}>
<p style={{"margin": "0", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>The AI-powered business operating system · US and India</p>
<h1 className="h1 tagline" style={{"margin": "0", "fontSize": "clamp(32px, 3.9vw, 54px)", "lineHeight": "1.08", "fontWeight": "400", "fontVariationSettings": "'wght' 440", "letterSpacing": "-.015em", "maxWidth": "26ch", "overflowWrap": "break-word", "minWidth": "0"}}><span style={{"display": "block"}}>Every customer answered.</span> <span style={{"display": "block"}}>Every deal followed up.</span> <span style={{"display": "block"}}>Your business, run by AI.</span><span style={{"display": "block", "marginTop": "14px", "fontSize": "clamp(16px, 1.3vw, 18px)", "lineHeight": "1.4", "letterSpacing": "0", "fontVariationSettings": "'wght' 560", "color": "#0B5E57"}}>You approve every move.</span></h1>
<p style={{"margin": "0", "maxWidth": "46ch", "fontSize": "clamp(17px, 1.35vw, 19px)", "lineHeight": "1.55", "color": "#475569"}}>Calls, WhatsApp, email, chat and web forms answered in seconds. Follow-ups, quotes, reviews and your website handled by AI agents. Nothing reaches a customer or spends money until you say yes.</p>
<div style={{"display": "flex", "flexWrap": "wrap", "alignItems": "center", "gap": "12px", "marginTop": "4px"}}>
<a href="/login?next=trial" style={{"display": "inline-flex", "alignItems": "center", "justifyContent": "center", "minHeight": "48px", "padding": "12px 26px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "16px", "fontVariationSettings": "'wght' 600", "border": "1.6px solid #0F766E", "background": "linear-gradient(180deg, #14897F, #0F766E)", "color": "#FFFFFF"}}>Start free 14-day trial</a>
<a href="/audit" style={{"display": "inline-flex", "alignItems": "center", "justifyContent": "center", "minHeight": "48px", "padding": "12px 24px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "16px", "fontVariationSettings": "'wght' 540", "border": "1.6px solid rgba(15,31,51,.3)", "background": "transparent", "color": "#0F1F33"}}>Get your free AI audit</a>
</div>
<p style={{"margin": "0", "fontSize": "14px", "lineHeight": "1.5", "color": "#475569"}}>No card needed. Prefer to talk first? <a href={v.bookHref} target="_blank" rel="noopener" style={{"color": "#0B5E57", "textDecoration": "underline", "textUnderlineOffset": "3px"}}>Book a free strategy call</a> with founder Sunil Kattikar, or <a href="#contact" style={{"color": "#0B5E57", "textDecoration": "underline", "textUnderlineOffset": "3px"}}>reach us your way</a>.</p>
<p style={{"margin": "0", "fontSize": "14px", "lineHeight": "1.5", "color": "#475569"}}>Looking for Money, School, Estates or another SIXXAB business? <a href="#explore" style={{"color": "#0B5E57", "textDecoration": "underline", "textUnderlineOffset": "3px"}}>See all 24</a></p>
</div>
<figure className="hero-vis" style={{"margin": "0", "display": "flex", "justifyContent": "center"}}><img src="/media/hero-growth.webp" alt="A founder approving the work of AI agents as they carry the business up a rising gold growth curve" width="1000" height="1241" loading="eager" decoding="async" fetchPriority="high" /></figure>
</div>
</div>
</header>
<section aria-label="Why businesses trust SIXXAB" style={{"padding": "0 clamp(22px, 8vw, 120px) 8px"}}><ul className="trust" style={{"listStyle": "none", "margin": "0 auto", "padding": "22px 0", "maxWidth": "1200px", "display": "grid", "gridTemplateColumns": "repeat(4, minmax(0,1fr))", "gap": "20px", "borderTop": "1px solid rgba(15,118,110,.22)", "borderBottom": "1px solid rgba(15,118,110,.22)"}}><li style={{"display": "flex", "flexDirection": "column", "gap": "4px"}}><b style={{"fontSize": "15px", "color": "#0F1F33", "fontVariationSettings": "'wght' 650"}}>Live pilots</b><span style={{"fontSize": "14px", "lineHeight": "1.45", "color": "#475569"}}>Running with an orthopaedic hospital and a pathology lab</span></li><li style={{"display": "flex", "flexDirection": "column", "gap": "4px"}}><b style={{"fontSize": "15px", "color": "#0F1F33", "fontVariationSettings": "'wght' 650"}}>Approval built in</b><span style={{"fontSize": "14px", "lineHeight": "1.45", "color": "#475569"}}>Customer messages and spending wait for your yes</span></li><li style={{"display": "flex", "flexDirection": "column", "gap": "4px"}}><b style={{"fontSize": "15px", "color": "#0F1F33", "fontVariationSettings": "'wght' 650"}}>Every action recorded</b><span style={{"fontSize": "14px", "lineHeight": "1.45", "color": "#475569"}}>With the AI cost of each task, so nothing is hidden</span></li><li style={{"display": "flex", "flexDirection": "column", "gap": "4px"}}><b style={{"fontSize": "15px", "color": "#0F1F33", "fontVariationSettings": "'wght' 650"}}>26 years of transformation</b><span style={{"fontSize": "14px", "lineHeight": "1.45", "color": "#475569"}}>Founder Sunil Kattikar led cloud and AI programs, 17 years at Infosys</span></li></ul></section>
<section id="outcomes" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<div className="split" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1.2fr) minmax(0,1fr)", "gap": "clamp(24px, 4vw, 56px)", "alignItems": "center"}}>
<div><p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>What you get</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>The team you need, without the payroll.</h2><p style={{"margin": "0", "maxWidth": "52ch", "fontSize": "17px", "lineHeight": "1.6", "color": "#475569"}}>More customers, every day. Agents keep your business in front of the right people with posts, emails, follow-ups and replies, and every message waits for your yes.</p></div>
<figure className="vis-how" style={{"margin": "0", "display": "flex", "justifyContent": "center"}}><img src="/media/more-customers.webp" alt="AI agents guiding streams of customers along golden paths into a business" width="1000" height="1241" loading="lazy" decoding="async" /></figure>
</div>
<div className="g3" style={{"display": "grid", "gridTemplateColumns": "repeat(3, minmax(0, 1fr))", "gap": "16px", "marginTop": "36px"}}>
{(v.outcomes || []).map((c, $index) => (<React.Fragment key={$index}>
<div style={{"padding": "28px", "borderRadius": "22px", "border": "1px solid rgba(15,118,110,.16)", "background": "rgba(15,31,51,0.03)", "display": "flex", "flexDirection": "column", "gap": "10px"}}>
<span style={{"fontSize": "12px", "color": c.color, "fontVariationSettings": "'wght' 560"}}>{c.tag}</span>
<h3 style={{"margin": "0", "fontSize": "20px", "lineHeight": "1.3", "fontWeight": "400", "fontVariationSettings": "'wght' 540"}}>{c.title}</h3>
<p style={{"margin": "0", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>{c.body}</p>
</div>
</React.Fragment>))}
</div>
</div>
</section>
<section id="how" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<div className="split" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1.2fr) minmax(0,1fr)", "gap": "clamp(24px, 4vw, 56px)", "alignItems": "center"}}>
<div><p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>How it works</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>Agents do the work. You make the calls.</h2><p style={{"margin": "0", "maxWidth": "52ch", "fontSize": "17px", "lineHeight": "1.6", "color": "#475569"}}>Your executive agents sit around one table, each with a job. You sit at the head: their plans come to you, and nothing goes out until you approve it.</p></div>
<figure className="vis-how" style={{"margin": "0", "display": "flex", "justifyContent": "center"}}><img src="/media/how-boardroom.webp" alt="AI executive agents around a gold boardroom table while the founder approves their plan" width="1000" height="1241" loading="lazy" decoding="async" /></figure>
</div>
<ol className="g4" style={{"listStyle": "none", "margin": "36px 0 0", "padding": "0", "display": "grid", "gridTemplateColumns": "repeat(4, minmax(0, 1fr))", "gap": "16px"}}>
{(v.steps || []).map((st, $index) => (<React.Fragment key={$index}>
<li style={{"padding": "28px", "borderRadius": "22px", "border": "1px solid rgba(15,118,110,.16)", "background": "rgba(15,31,51,0.03)", "display": "flex", "flexDirection": "column", "gap": "10px"}}>
<span style={{"fontSize": "32px", "lineHeight": "1", "color": "#0B5E57", "fontVariationSettings": "'wght' 260"}}>{st.n}</span>
<h3 style={{"margin": "0", "fontSize": "18px", "lineHeight": "1.3", "fontWeight": "400", "fontVariationSettings": "'wght' 540"}}>{st.k}</h3>
<p style={{"margin": "0", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>{st.v}</p>
</li>
</React.Fragment>))}
</ol>
<p style={{"margin": "24px 0 0", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>Autonomy is earned: each kind of task runs on its own only after you have approved enough of its work.</p>
</div>
</section>
<section id="team" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>One founder. A whole business run by agents.</p>
<h2 className="h2" style={{"margin": "0", "maxWidth": "22ch", "fontSize": "clamp(30px, 3vw, 44px)", "lineHeight": "1.15"}}>You lead. Your AI executive team does the work.</h2>
<div className="split" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1.15fr) minmax(0,1fr)", "gap": "clamp(28px, 4vw, 64px)", "alignItems": "center", "marginTop": "72px"}}>
<figure className="vis" style={{"margin": "0"}}><img src="/media/team-marketing-sales.webp" alt="A founder at a command desk approving the work of AI marketing and sales agents" width="1600" height="893" loading="lazy" decoding="async" /></figure>
<div><p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Marketing and sales</p><h2 className="h2" style={{"margin": "0 0 14px", "fontSize": "clamp(28px, 2.6vw, 40px)", "lineHeight": "1.15"}}>A one-person marketing and sales team</h2><p style={{"margin": "0 0 18px", "fontSize": "17px", "lineHeight": "1.6", "color": "#475569"}}>Agents find and follow up with customers every day, so a founder alone can grow like a business with a full sales floor.</p><ul style={{"margin": "0", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "10px"}}><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Posts, emails, ads and replies written for you to approve</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Leads followed up, calls booked and the pipeline kept moving</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Every campaign tracked, so you see what brings in customers</span></li></ul></div>
</div>
<div className="split flip" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1.15fr) minmax(0,1fr)", "gap": "clamp(28px, 4vw, 64px)", "alignItems": "center", "marginTop": "72px"}}>
<figure className="vis" style={{"margin": "0"}}><img src="/media/team-operations.webp" alt="AI agents running the stations of a business while the founder reviews approvals" width="1600" height="893" loading="lazy" decoding="async" /></figure>
<div><p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Operations</p><h2 className="h2" style={{"margin": "0 0 14px", "fontSize": "clamp(28px, 2.6vw, 40px)", "lineHeight": "1.15"}}>Your daily operations, run for you</h2><p style={{"margin": "0 0 18px", "fontSize": "17px", "lineHeight": "1.6", "color": "#475569"}}>Operations agents plan the day and keep the work moving across orders, scheduling, support and suppliers.</p><ul style={{"margin": "0", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "10px"}}><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>A daily briefing with the plan and what needs your yes</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Scheduling, orders, support tickets and vendor follow-ups handled</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Every action recorded, with the AI cost of each task</span></li></ul></div>
</div>
<div className="split" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1.15fr) minmax(0,1fr)", "gap": "clamp(28px, 4vw, 64px)", "alignItems": "center", "marginTop": "72px"}}>
<figure className="vis" style={{"margin": "0"}}><img src="/media/team-functions.webp" alt="AI agents tending finance, HR, compliance and IT around the founder" width="1600" height="893" loading="lazy" decoding="async" /></figure>
<div><p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Finance, HR and more</p><h2 className="h2" style={{"margin": "0 0 14px", "fontSize": "clamp(28px, 2.6vw, 40px)", "lineHeight": "1.15"}}>Finance, HR and the functions behind the business</h2><p style={{"margin": "0 0 18px", "fontSize": "17px", "lineHeight": "1.6", "color": "#475569"}}>Supporting agents keep the books, the people work and the paperwork in order, so nothing falls behind as you grow.</p><ul style={{"margin": "0", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "10px"}}><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Finance: invoices, cash view and a plan of revenue against costs</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>HR: job posts, hiring steps and onboarding checklists</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Compliance and IT: approvals, policies and a full audit trail</span></li></ul></div>
</div>
<div className="split flip" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1.15fr) minmax(0,1fr)", "gap": "clamp(28px, 4vw, 64px)", "alignItems": "center", "marginTop": "72px"}}>
<figure className="vis" style={{"margin": "0"}}><img src="/media/team-scale.webp" alt="A founder-led business climbing from a solo start to a large headquarters" width="1600" height="893" loading="lazy" decoding="async" /><figcaption style={{"display": "grid", "gridTemplateColumns": "repeat(4, minmax(0,1fr))", "gap": "8px", "marginTop": "14px"}} className="g4"><span style={{"display": "flex", "flexDirection": "column", "gap": "2px", "padding": "10px 12px", "borderRadius": "12px", "background": "rgba(246,248,250,0.6)", "border": "1px solid rgba(15,118,110,.22)"}}><span style={{"fontSize": "11px", "color": "#0B5E57"}}>Idea</span><span style={{"fontSize": "14px", "color": "#0F1F33"}}>$0</span></span><span style={{"display": "flex", "flexDirection": "column", "gap": "2px", "padding": "10px 12px", "borderRadius": "12px", "background": "rgba(246,248,250,0.6)", "border": "1px solid rgba(15,118,110,.22)"}}><span style={{"fontSize": "11px", "color": "#0B5E57"}}>New and small</span><span style={{"fontSize": "14px", "color": "#0F1F33"}}>$0 to $10K a month</span></span><span style={{"display": "flex", "flexDirection": "column", "gap": "2px", "padding": "10px 12px", "borderRadius": "12px", "background": "rgba(246,248,250,0.6)", "border": "1px solid rgba(15,118,110,.22)"}}><span style={{"fontSize": "11px", "color": "#0B5E57"}}>Growing</span><span style={{"fontSize": "14px", "color": "#0F1F33"}}>$10K to $100K a month</span></span><span style={{"display": "flex", "flexDirection": "column", "gap": "2px", "padding": "10px 12px", "borderRadius": "12px", "background": "rgba(246,248,250,0.6)", "border": "1px solid rgba(15,118,110,.22)"}}><span style={{"fontSize": "11px", "color": "#0B5E57"}}>Established</span><span style={{"fontSize": "14px", "color": "#0F1F33"}}>$100K to $10M a month</span></span></figcaption></figure>
<div><p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>From $0 to $10M</p><h2 className="h2" style={{"margin": "0 0 14px", "fontSize": "clamp(28px, 2.6vw, 40px)", "lineHeight": "1.15"}}>How SIXXAB scales a founder-led business</h2><p style={{"margin": "0 0 18px", "fontSize": "17px", "lineHeight": "1.6", "color": "#475569"}}>The right agents switch on at each stage. You start alone with an idea and add agents as revenue grows, with every milestone tracked on one plan.</p><ul style={{"margin": "0", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "10px"}}><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Start: a validated offer and your first paying customers</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Scale: repeatable growth with marketing, sales and support</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Run: all 18 executive agents on one plan, while you lead</span></li></ul></div>
</div>
</div>
</section>
<section id="paths" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Your path</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>Wherever your business is, start there.</h2>
<p style={{"margin": "0", "maxWidth": "58ch", "fontSize": "18px", "lineHeight": "1.6", "color": "#475569"}}>The right agents switch on at each stage, from the first customer to a $10M month, and every milestone is tracked.</p>
<div className="g3" style={{"display": "grid", "gridTemplateColumns": "repeat(3, minmax(0, 1fr))", "gap": "16px", "marginTop": "36px"}}>
{(v.heads || []).map((h, $index) => (<React.Fragment key={$index}>
<a href={h.href} style={{"padding": "28px", "borderRadius": "22px", "border": `1px solid ${h.border}`, "background": "rgba(15,31,51,0.03)", "display": "flex", "flexDirection": "column", "gap": "10px", "color": "#0F1F33"}}>
<span style={{"fontSize": "12px", "color": h.color, "fontVariationSettings": "'wght' 560"}}>{h.stages}</span>
<span style={{"fontSize": "20px", "lineHeight": "1.3", "fontVariationSettings": "'wght' 540"}}>{h.name}</span>
<span style={{"fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>{h.promise}</span>
<span style={{"marginTop": "auto", "paddingTop": "8px", "display": "inline-flex", "alignItems": "center", "gap": "10px", "fontSize": "15px"}}>{h.cta} <svg viewBox="0 0 16 11" width="14" height="10" aria-hidden="true" style={{"fill": "none", "stroke": "currentColor", "strokeWidth": "1.6"}}><path d="M0 5.5 H14.6 M10.3 1.2 L14.9 5.5 L10.3 9.8" /></svg></span>
</a>
</React.Fragment>))}
</div>
</div>
</section>
<section id="proof" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div className="split" style={{"maxWidth": "1120px", "margin": "0 auto", "display": "grid", "gridTemplateColumns": "minmax(0,1.3fr) minmax(0,1fr)", "gap": "clamp(24px, 4vw, 56px)", "alignItems": "start"}}>
<div>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Built for real businesses</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>Running today, with you in control.</h2>
<ul style={{"listStyle": "none", "margin": "28px 0 0", "padding": "0", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
{(v.proof || []).map((pf, $index) => (<React.Fragment key={$index}>
<li style={{"display": "flex", "gap": "12px", "alignItems": "baseline", "fontSize": "16px", "lineHeight": "1.5", "color": "#0F1F33"}}><svg viewBox="0 0 14 11" width="12" height="10" aria-hidden="true" style={{"flex": "none", "fill": "none", "stroke": "#0B5E57", "strokeWidth": "1.8", "strokeLinecap": "round", "strokeLinejoin": "round"}}><path d="M1 5.5 L5 9.5 L13 1.5" /></svg>{pf}</li>
</React.Fragment>))}
</ul>
</div>
<aside style={{"padding": "28px", "borderRadius": "22px", "border": "1px solid rgba(15,118,110,.22)", "background": "rgba(246,248,250,0.7)", "display": "flex", "flexDirection": "column", "gap": "14px"}}>
<img src="/media/founder-sunil.webp" alt="Sunil Kattikar, founder of SIXXAB AI" width="600" height="702" loading="lazy" decoding="async" style={{"display": "block", "width": "96px", "height": "96px", "objectFit": "cover", "objectPosition": "50%% 22%%", "borderRadius": "50%%", "border": "2px solid rgba(15,118,110,.55)"}} />
<h3 style={{"margin": "0", "fontSize": "20px", "lineHeight": "1.3", "fontWeight": "400", "fontVariationSettings": "'wght' 600"}}>Built by Sunil Kattikar</h3>
<p style={{"margin": "0", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>Sunil spent 26 years leading digital transformation, cloud and AI programs, including 17 years at Infosys. SIXXAB AI puts that experience to work for founders who cannot hire a full team yet.</p>
<a href={v.bookHref} target="_blank" rel="noopener" style={{"alignSelf": "flex-start", "color": "#0B5E57", "fontSize": "15px", "fontVariationSettings": "'wght' 600", "textDecoration": "underline", "textUnderlineOffset": "3px"}}>Talk to Sunil</a>
</aside>
</div>
</section>
<section id="pricing" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Pricing</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>One plan for each stage.</h2>
<p style={{"margin": "0", "maxWidth": "58ch", "fontSize": "18px", "lineHeight": "1.6", "color": "#475569"}}>A whole AI-run business for less than one senior hire. Start self-serve with a 14-day free trial and no card, or let us run it with you on a 12-month plan.</p>
<p style={{"margin": "36px 0 0", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Self-serve · 14-day free trial · month to month</p>
<div className="g3" style={{"display": "grid", "gridTemplateColumns": "repeat(4, minmax(0, 1fr))", "gap": "16px", "marginTop": "14px"}}>
{(v.selfServe || []).map((p, $index) => (<React.Fragment key={$index}>
<div style={{"padding": "24px", "borderRadius": "22px", "border": "1px solid rgba(94,234,212,.35)", "background": "rgba(15,31,51,0.03)", "display": "flex", "flexDirection": "column", "gap": "12px"}}>
<span style={{"fontSize": "12px", "color": "#0B5E57", "fontVariationSettings": "'wght' 560"}}>{p.who}</span>
<h3 style={{"margin": "0", "fontSize": "20px", "fontWeight": "400", "fontVariationSettings": "'wght' 520"}}>{p.name}</h3>
<span style={{"fontSize": "30px", "lineHeight": "1.1", "fontVariationSettings": "'wght' 360"}}>{p.price}<span style={{"fontSize": "14px", "color": "#475569"}}> / month</span></span>
<span style={{"fontSize": "13px", "color": "#475569"}}>{p.inr}</span>
<ul style={{"listStyle": "none", "margin": "0", "padding": "12px 0 0", "borderTop": "1px solid rgba(15,118,110,.12)", "display": "flex", "flexDirection": "column", "gap": "8px"}}>
{(p.features || []).map((ft, $index) => (<React.Fragment key={$index}>
<li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "14px", "lineHeight": "1.5", "color": "#0F1F33"}}><svg viewBox="0 0 14 11" width="12" height="10" aria-hidden="true" style={{"flex": "none", "fill": "none", "stroke": "#0B5E57", "strokeWidth": "1.8", "strokeLinecap": "round", "strokeLinejoin": "round"}}><path d="M1 5.5 L5 9.5 L13 1.5" /></svg>{ft}</li>
</React.Fragment>))}
</ul>
<a href={p.href} style={{"marginTop": "auto", "display": "flex", "alignItems": "center", "justifyContent": "center", "minHeight": "44px", "padding": "10px 18px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "15px", "fontVariationSettings": "'wght' 540", "border": "1.6px solid #0F766E", "background": p.btnBg, "color": p.btnInk}}>{p.cta}</a>
</div>
</React.Fragment>))}
</div>
<p style={{"margin": "18px 0 0", "fontSize": "15px", "color": "#475569"}}>Not sure where you stand? <a href="/audit" style={{"color": "#0B5E57", "textDecoration": "underline"}}>Run the free AI Business Audit</a> on your website first.</p>
<p style={{"margin": "40px 0 0", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Done with you · 12-month plans</p>
<div className="g3" style={{"display": "grid", "gridTemplateColumns": "repeat(3, minmax(0, 1fr))", "gap": "16px", "marginTop": "14px"}}>
{(v.plans || []).map((p, $index) => (<React.Fragment key={$index}>
<div style={{"padding": "30px", "borderRadius": "22px", "border": `1px solid ${p.border}`, "background": p.bg, "display": "flex", "flexDirection": "column", "gap": "14px"}}>
<span style={{"fontSize": "12px", "color": p.color, "fontVariationSettings": "'wght' 560"}}>{p.who}</span>
<h3 style={{"margin": "0", "fontSize": "22px", "fontWeight": "400", "fontVariationSettings": "'wght' 520"}}>{p.name}</h3>
<span style={{"fontSize": "36px", "lineHeight": "1.1", "fontVariationSettings": "'wght' 360"}}>{p.price}<span style={{"fontSize": "15px", "color": "#475569"}}> / month, from</span></span>
<ul style={{"listStyle": "none", "margin": "0", "padding": "14px 0 0", "borderTop": "1px solid rgba(15,118,110,.12)", "display": "flex", "flexDirection": "column", "gap": "10px"}}>
{(p.features || []).map((ft, $index) => (<React.Fragment key={$index}>
<li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "14px", "lineHeight": "1.5", "color": "#0F1F33"}}><svg viewBox="0 0 14 11" width="12" height="10" aria-hidden="true" style={{"flex": "none", "fill": "none", "stroke": "#0B5E57", "strokeWidth": "1.8", "strokeLinecap": "round", "strokeLinejoin": "round"}}><path d="M1 5.5 L5 9.5 L13 1.5" /></svg>{ft}</li>
</React.Fragment>))}
</ul>
<a href={p.href} style={{"marginTop": "auto", "display": "flex", "alignItems": "center", "justifyContent": "center", "minHeight": "44px", "padding": "10px 22px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "15px", "fontVariationSettings": "'wght' 540", "border": `1.6px solid ${p.btn}`, "background": p.btnBg, "color": p.btnInk}}>{p.cta}</a>
</div>
</React.Fragment>))}
</div>
</div>
</section>
<section id="explore" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>All SIXXAB</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>Explore everything SIXXAB runs.</h2>
<p style={{"margin": "0", "maxWidth": "58ch", "fontSize": "18px", "lineHeight": "1.6", "color": "#475569"}}>Beyond your AI team, SIXXAB runs focused services for learning, money and whole industries. Pick the one that fits.</p>
<div className="explore" style={{"display": "grid", "gridTemplateColumns": "minmax(0,1fr)", "gap": "28px", "marginTop": "36px"}}>
<div><h3 style={{"margin": "0 0 12px", "fontSize": "18px", "lineHeight": "1.3", "fontWeight": "400", "fontVariationSettings": "'wght' 600"}}>Grow your business</h3><ul className="verts" aria-label="Grow your business"><li><a href="#team"><b>AI agents</b><span>Marketing, sales, ops, finance</span></a></li><li><a href="#how"><b>Executive team</b><span>18 AI executives, you approve</span></a></li><li><a href="https://cxo.sixxab.com/"><b>CxO Network</b><span>Fractional leaders on demand</span></a></li><li><a href="/automation"><b>AI Automation</b><span>Projects by fractional pods</span></a></li><li><a href="/relaunch"><b>SIXXAB Revive</b><span>Get found and grow again</span></a></li><li><a href="https://brands.sixxab.ai/brands"><b>SIXXAB Brands</b><span>Launch your brand from India</span></a></li></ul></div>
<div><h3 style={{"margin": "0 0 12px", "fontSize": "18px", "lineHeight": "1.3", "fontWeight": "400", "fontVariationSettings": "'wght' 600"}}>Learn, earn and publish</h3><ul className="verts" aria-label="Learn, earn and publish"><li><a href="https://money.sixxab.com/"><b>SIXXAB Money</b><span>Your free money coach</span></a></li><li><a href="https://school.sixxab.com/"><b>SIXXAB School</b><span>The School of Real Life</span></a></li><li><a href="https://school.sixxab.com/makerlab"><b>SIXXAB Maker Lab</b><span>Engineering for kids</span></a></li><li><a href="https://library.sixxab.com/"><b>SIXXAB Library</b><span>Books from real life</span></a></li><li><a href="https://sunilkattikar.com/publish.html"><b>SIXXAB Publishing</b><span>Write and publish your book</span></a></li></ul></div>
<div><h3 style={{"margin": "0 0 12px", "fontSize": "18px", "lineHeight": "1.3", "fontWeight": "400", "fontVariationSettings": "'wght' 600"}}>Industry platforms</h3><ul className="verts" aria-label="Industry platforms"><li><a href="/estates"><b>SIXXAB Estates</b><span>Buy, rent, invest and build</span></a></li><li><a href="/tech"><b>SIXXAB Tech</b><span>IT projects and engineers</span></a></li><li><a href="/health"><b>SIXXAB Health</b><span>Hospitals, care and supplies</span></a></li><li><a href="/agri"><b>SIXXAB Agri</b><span>Crops, buyers and storage</span></a></li><li><a href="/finserv"><b>SIXXAB Finserv</b><span>Compare loans and insurance</span></a></li><li><a href="/bazaar"><b>SIXXAB Bazaar</b><span>Retail and wholesale trade</span></a></li><li><a href="/campus"><b>SIXXAB Campus</b><span>Admissions for colleges</span></a></li><li><a href="/energy"><b>SIXXAB Energy</b><span>Solar, EV charging, batteries</span></a></li><li><a href="/labs"><b>SIXXAB Labs</b><span>Equipment for diagnostic labs</span></a></li><li><a href="/freight"><b>SIXXAB Freight</b><span>Transport, storage, cold chain</span></a></li><li><a href="/skills"><b>SIXXAB Skills</b><span>Trainers, courses, batches</span></a></li><li><a href="/kitchens"><b>SIXXAB Kitchens</b><span>Open a cloud kitchen</span></a></li><li><a href="/junction"><b>SIXXAB Junction</b><span>One plan, every trade</span></a></li></ul></div>
</div>
</div>
</section>
<section id="partners" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Also from SIXXAB</p>
<h2 className="h2" style={{"margin": "0 0 18px", "fontSize": "40px", "lineHeight": "1.15", "maxWidth": "26ch"}}>Let the agency run it, or deliver it yourself.</h2>
<div className="g2" style={{"display": "grid", "gridTemplateColumns": "repeat(2, minmax(0,1fr))", "gap": "20px", "marginTop": "36px"}}>
<article style={{"padding": "0", "borderRadius": "22px", "overflow": "hidden", "border": "1px solid rgba(15,118,110,.2)", "background": "rgba(246,248,250,0.45)", "display": "flex", "flexDirection": "column"}}><img src="/media/ai-agency.webp" alt="An AI agency hub with agents serving a ring of client businesses, approved by one owner" width="1400" height="781" loading="lazy" decoding="async" style={{"display": "block", "width": "100%", "height": "auto", "borderBottom": "1px solid rgba(15,118,110,.2)"}} /><div style={{"padding": "28px", "display": "flex", "flexDirection": "column", "gap": "12px", "flex": "1"}}><span style={{"fontSize": "12px", "color": "#0B5E57"}}>AI marketing agency</span><h3 style={{"margin": "0", "fontSize": "24px", "lineHeight": "1.25"}}>Hand your marketing to 50 agents you approve</h3><p style={{"margin": "0", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>SIXXAB runs your marketing as an AI-led agency: agents plan, create and publish, and you approve every piece before it goes out.</p><ul style={{"margin": "0 0 6px", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "8px"}}><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Content, campaigns, ads and email from one team of agents</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Built for local businesses, clinics, shops and services</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Results reported, so you see what brings in customers</span></li></ul><a href="#begin" style={{"display": "inline-flex", "alignItems": "center", "justifyContent": "center", "alignSelf": "flex-start", "minHeight": "44px", "padding": "10px 22px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "15px", "border": "1.6px solid rgba(15,118,110,.6)", "color": "#0F1F33", "marginTop": "auto"}}>Book a strategy call</a></div></article><article style={{"padding": "0", "borderRadius": "22px", "overflow": "hidden", "border": "1px solid rgba(15,118,110,.2)", "background": "rgba(246,248,250,0.45)", "display": "flex", "flexDirection": "column"}}><img src="/media/partner-certification.webp" alt="Certified SIXXAB consultants connected across a glowing globe, with a gold certification seal" width="1400" height="781" loading="lazy" decoding="async" style={{"display": "block", "width": "100%", "height": "auto", "borderBottom": "1px solid rgba(15,118,110,.2)"}} /><div style={{"padding": "28px", "display": "flex", "flexDirection": "column", "gap": "12px", "flex": "1"}}><span style={{"fontSize": "12px", "color": "#0B5E57"}}>For partners</span><h3 style={{"margin": "0", "fontSize": "24px", "lineHeight": "1.25"}}>Become a certified SIXXAB consultant</h3><p style={{"margin": "0", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>Get certified and deliver the SIXXAB platform to clients in your country, with the same agents and human approval built in.</p><ul style={{"margin": "0 0 6px", "padding": "0", "listStyle": "none", "display": "flex", "flexDirection": "column", "gap": "8px"}}><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Learn to set up and run SIXXAB agents for clients</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Deliver to businesses in your own market</span></li><li style={{"display": "flex", "gap": "10px", "alignItems": "baseline", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><span aria-hidden="true" style={{"color": "#0B5E57"}}>✓</span><span>Ask about requirements and terms for your market</span></li></ul><a href="mailto:support@sunilkattikar.com?subject=SIXXAB%20consultant%20certification" style={{"display": "inline-flex", "alignItems": "center", "justifyContent": "center", "alignSelf": "flex-start", "minHeight": "44px", "padding": "10px 22px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "15px", "border": "1.6px solid rgba(15,118,110,.6)", "color": "#0F1F33", "marginTop": "auto"}}>Ask about certification</a></div></article>
</div>
</div>
</section>
<section id="faq" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "860px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "15px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Questions</p>
<h2 className="h2" style={{"margin": "0 0 24px", "fontSize": "40px", "lineHeight": "1.15", "fontWeight": "400", "fontVariationSettings": "'wght' 430", "maxWidth": "26ch"}}>What founders ask before they start.</h2>
{(v.faq || []).map((f, $index) => (<React.Fragment key={$index}>
<details style={{"borderBottom": "1px solid rgba(15,118,110,.16)", "padding": "18px 0"}}>
<summary style={{"cursor": "pointer", "fontSize": "17px", "lineHeight": "1.4", "color": "#0F1F33", "fontVariationSettings": "'wght' 560"}}>{f.q}</summary>
<p style={{"margin": "10px 0 0", "maxWidth": "64ch", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>{f.a}</p>
</details>
</React.Fragment>))}
</div>
</section>
<section id="contact" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<p style={{"margin": "0 0 12px", "fontSize": "14px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Contact</p>
<h2 className="h2" style={{"margin": "0", "maxWidth": "22ch", "fontSize": "clamp(30px, 3vw, 44px)", "lineHeight": "1.15"}}>Talk to us your way.</h2>
<p style={{"margin": "16px 0 0", "maxWidth": "58ch", "fontSize": "18px", "lineHeight": "1.6", "color": "#475569"}}>Pick the channel you already use. Our AI assistant answers straight away, day and night, and hands you to a person whenever you want one.</p>
<div className="g3" style={{"display": "grid", "gridTemplateColumns": "repeat(3, minmax(0, 1fr))", "gap": "14px", "marginTop": "32px"}}>
{(v.channels || []).map((ch, $index) => (<React.Fragment key={$index}>
<a href={ch.href} target={ch.target} rel="noopener" style={{"display": "flex", "gap": "14px", "alignItems": "flex-start", "padding": "18px", "minHeight": "92px", "boxSizing": "border-box", "borderRadius": "18px", "border": "1px solid rgba(15,118,110,.16)", "background": "#FFFFFF", "color": "#0F1F33", "textDecoration": "none", "boxShadow": "0 1px 2px rgba(15,31,51,.05)"}}>
<span aria-hidden="true" style={{"flex": "none", "display": "inline-flex", "alignItems": "center", "justifyContent": "center", "width": "42px", "height": "42px", "borderRadius": "12px", "background": ch.tint, "color": "#FFFFFF", "fontSize": "13px", "fontVariationSettings": "'wght' 700", "letterSpacing": ".02em"}}>{ch.mark}</span>
<span style={{"display": "flex", "flexDirection": "column", "gap": "3px", "minWidth": "0"}}><span style={{"fontSize": "16px", "fontVariationSettings": "'wght' 600"}}>{ch.name}</span><span style={{"fontSize": "14px", "lineHeight": "1.45", "color": "#475569", "overflowWrap": "anywhere"}}>{ch.detail}</span><span style={{"fontSize": "14px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>{ch.cta} →</span></span>
</a>
</React.Fragment>))}
</div>
<form action="/audit" method="get" style={{"marginTop": "32px", "padding": "22px", "borderRadius": "20px", "background": "#FFFFFF", "border": "1px solid rgba(15,118,110,.16)", "display": "grid", "gridTemplateColumns": "minmax(0,1fr) auto", "gap": "12px", "alignItems": "end"}}>
<label style={{"display": "flex", "flexDirection": "column", "gap": "6px", "fontSize": "15px", "fontVariationSettings": "'wght' 600"}}>Get your free AI Business Audit<input name="site" inputmode="url" autocomplete="url" placeholder="yourbusiness.com" maxlength="300" required="" style={{"minHeight": "48px", "padding": "10px 14px", "borderRadius": "12px", "border": "1px solid #CAD5D1", "font": "inherit", "fontVariationSettings": "'wght' 400", "background": "#FFFFFF", "color": "#0F1F33"}} /></label>
<button type="submit" style={{"minHeight": "48px", "padding": "12px 24px", "borderRadius": "999px", "border": "0", "background": "linear-gradient(180deg, #14897F, #0F766E)", "color": "#FFFFFF", "font": "inherit", "fontVariationSettings": "'wght' 600", "cursor": "pointer"}}>Run my audit</button>
</form>
<p style={{"margin": "40px 0 12px", "fontSize": "14px", "color": "#0B5E57", "fontVariationSettings": "'wght' 600"}}>Free to try</p>
<div className="g3" style={{"display": "grid", "gridTemplateColumns": "repeat(4, minmax(0, 1fr))", "gap": "14px"}}>
{(v.freeTools || []).map((ft, $index) => (<React.Fragment key={$index}>
<a href={ft.href} style={{"display": "flex", "flexDirection": "column", "gap": "6px", "padding": "18px", "boxSizing": "border-box", "borderRadius": "18px", "background": "rgba(15,118,110,.06)", "color": "#0F1F33", "textDecoration": "none"}}>
<span style={{"fontSize": "16px", "fontVariationSettings": "'wght' 600"}}>{ft.name}</span><span style={{"fontSize": "14px", "lineHeight": "1.5", "color": "#475569"}}>{ft.detail}</span>
</a>
</React.Fragment>))}
</div>
</div>
</section>
<section id="begin" className="sec" style={{"padding": "96px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.1)"}}>
<div style={{"maxWidth": "1120px", "margin": "0 auto"}}>
<div className="call-card" style={{"padding": "28px", "borderRadius": "22px", "border": "1px solid rgba(15,118,110,.16)", "background": "rgba(15,31,51,0.03)", "display": "grid", "gridTemplateColumns": "auto minmax(0,1fr)", "gap": "28px", "alignItems": "center"}}>
<img src="/media/founder-sunil.webp" alt="Sunil Kattikar, founder of SIXXAB AI" width="600" height="702" loading="lazy" decoding="async" style={{"display": "block", "width": "150px", "height": "150px", "objectFit": "cover", "objectPosition": "50% 22%", "borderRadius": "50%", "border": "2px solid rgba(15,118,110,.55)", "boxShadow": "0 0 0 6px rgba(15,118,110,.08)"}} />
<div style={{"display": "flex", "flexDirection": "column", "gap": "14px"}}>
<p style={{"margin": "0", "fontSize": "12px", "color": "#0B5E57", "fontVariationSettings": "'wght' 560"}}>Strategy call</p>
<h2 className="h2" style={{"margin": "0", "fontSize": "28px", "lineHeight": "1.25", "fontWeight": "400", "fontVariationSettings": "'wght' 480"}}>Your next 90 days, planned in one call.</h2>
<p style={{"margin": "0", "maxWidth": "60ch", "fontSize": "15px", "lineHeight": "1.6", "color": "#475569"}}>Book 30 minutes with Sunil Kattikar, founder of SIXXAB AI. Leave with where your business stands, the plan that fits, and your first 90 days with AI agents.</p>
<ol style={{"margin": "0", "padding": "0", "listStyle": "none", "display": "grid", "gap": "6px", "fontSize": "15px", "lineHeight": "1.5", "color": "#0F1F33"}}><li><b>1.</b> Pick a 30-minute time that suits you.</li><li><b>2.</b> You get a confirmation by email.</li><li><b>3.</b> On the call, Sunil maps your stage and your first 90 days with AI agents.</li></ol>
<div style={{"display": "flex", "flexWrap": "wrap", "alignItems": "center", "gap": "16px"}}>
<a href={v.bookHref} target="_blank" rel="noopener" style={{"display": "inline-flex", "alignItems": "center", "justifyContent": "center", "minHeight": "44px", "padding": "10px 22px", "boxSizing": "border-box", "borderRadius": "999px", "fontSize": "15px", "fontVariationSettings": "'wght' 540", "border": "1.6px solid #0F766E", "background": "linear-gradient(180deg, #14897F, #0F766E)", "color": "#FFFFFF"}}>Book a free strategy call</a>
<a href="mailto:support@sunilkattikar.com?subject=SIXXAB%20AI%20strategy%20call&body=Business%3A%0AStage%3A%0AWhat%20I%20want%20to%20fix%3A%0A" style={{"fontSize": "15px", "color": "#0F1F33", "textDecoration": "underline", "textUnderlineOffset": "3px"}}>Or email Sunil</a>
</div>
<p style={{"margin": "0", "fontSize": "13px", "color": "#475569"}}>Pilots live with an orthopaedic hospital and a pathology lab. Free, no obligation.</p>
</div>
</div>
</div>
</section>
<footer style={{"padding": "36px clamp(22px, 8vw, 120px)", "borderTop": "1px solid rgba(15,118,110,.12)", "display": "flex", "flexWrap": "wrap", "alignItems": "center", "justifyContent": "space-between", "gap": "16px", "fontSize": "14px", "color": "#475569"}}>
<span>© 2026 SIXXAB AI · sixxab.ai</span>
<span style={{"display": "flex", "flexWrap": "wrap", "gap": "24px"}}><a href="https://money.sixxab.com/">SIXXAB Money</a><a href="https://school.sixxab.com/">SIXXAB School</a><a href="https://library.sixxab.com/">SIXXAB Library</a><a href="https://brands.sixxab.ai/brands">SIXXAB Brands</a><a href="https://sunilkattikar.com/">Founder</a><a href="/investors">Investors</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="mailto:support@sunilkattikar.com">Contact</a></span>
</footer>
</div>
</>);
}
