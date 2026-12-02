// sixxab.ai/fundraising: the end-to-end raise process for founders and for SIXXAB partners, and the SIXXAB fund list.
// Rendered to static HTML at build time (scripts/build.mjs). The fund filters work with CSS alone (radio buttons and
// :has), so the page needs no script to be useful; src/entries/fundraising.ts only adds the live count and the
// "no match" line. Every fund link opens the fund's own site in a new tab with no referrer.
import { RAISE_STEPS } from '../core/raise-steps.js';
import { FOUNDER_FLOW, LANE_KEY, PARTNER_FLOW, PARTNER_PRINCIPLES, type ProcessStep } from '../core/raise-process.js';
import {
  CHECKED_ON, FUND_REGIONS, FUND_SECTORS, FUND_STAGES, REGION_LABEL, SECTOR_LABEL, STAGE_LABEL, VC_FUNDS, sortedFunds, type Fund,
} from '../core/vc-funds.js';

export const FUNDRAISING_PATH = '/fundraising';
export const FUNDRAISING_TITLE = 'Fundraising | SIXXAB AI';
export const FUNDRAISING_DESC = 'The end-to-end raise process for founders and SIXXAB partners, with a checked list of early-stage venture funds you can filter by stage, sector and region.';
const PARTNERS_URL = 'https://cxo.sixxab.com/partners';
const BUSINESS_URL = 'https://cxo.sixxab.com/cxo?tab=business';
const WORKSPACE_URL = '/app?tab=raise';

const esc = (v: unknown) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const checkedDate = new Date(`${CHECKED_ON}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const STEP_TITLE: Record<string, string> = Object.fromEntries(RAISE_STEPS.map((s) => [s.id, s.title]));

function laneChips(step: ProcessStep): string {
  return `<span class="lanes">${step.lanes.map((l) => `<span class="lane l-${LANE_KEY[l]}">${esc(l)}</span>`).join('')}</span>`;
}

function founderStep(s: ProcessStep, i: number): string {
  const ws = (s.workspace ?? []).map((id) => STEP_TITLE[id]).filter(Boolean);
  return `<li class="step" id="step-${esc(s.id)}"><span class="n" aria-hidden="true">${i + 1}</span><div class="body">
<div class="sh"><h3>${esc(s.title)}</h3>${laneChips(s)}</div>
<ul class="does">${s.does.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
<p class="out"><b>You get</b> ${esc(s.output)}</p>${ws.length ? `\n<p class="ws"><b>In sixxab.ai</b> Fundraising tab: ${ws.map(esc).join(', ')}</p>` : ''}
</div></li>`;
}

function partnerStep(s: ProcessStep, i: number): string {
  return `<li class="pcard"><div class="ph"><span class="n sm" aria-hidden="true">${i + 1}</span><h3>${esc(s.title)}</h3></div>${laneChips(s)}
<p>${s.does.map(esc).join(' ')}</p><p class="out"><b>You get</b> ${esc(s.output)}</p></li>`;
}

function fundCard(f: Fund): string {
  const link = f.website
    ? `<a href="${esc(f.website)}" target="_blank" rel="noopener noreferrer nofollow">${esc(f.name)}</a>`
    : esc(f.name);
  const site = f.website
    ? `<a class="site" href="${esc(f.website)}" target="_blank" rel="noopener noreferrer nofollow">${esc(f.websiteLabel ?? 'Visit site')} <span aria-hidden="true">↗</span></a>`
    : '<span class="site none">No website found</span>';
  const attrs = `data-stage="${f.stages.join(' ')}" data-sector="${f.sectors.join(' ')}" data-region="${f.regions.join(' ')}"${f.caution ? ' data-caution' : ''}`;
  return `<li class="fund" ${attrs}>
<div class="fh"><h3>${link}</h3><span class="src ${f.source === 'own-site' ? 'ok' : 'dir'}">${f.source === 'own-site' ? 'Checked on its site' : 'From directories'}</span></div>
<p class="loc">${esc(f.hq ?? 'Location not stated')}</p>
<div class="chips">${f.stages.map((s) => `<span class="chip st">${esc(STAGE_LABEL[s])}</span>`).join('')}${f.sectors.map((s) => `<span class="chip">${esc(SECTOR_LABEL[s])}</span>`).join('')}</div>
<p class="focus">${esc(f.focus)}</p>${f.check ? `\n<p class="meta"><b>Check size</b> ${esc(f.check)}</p>` : ''}${f.only ? `\n<p class="only">${esc(f.only)}</p>` : ''}${f.caution ? `\n<p class="warn"><b>Check first</b> ${esc(f.caution)}</p>` : ''}
<p class="foot">${site}</p>
</li>`;
}

function radios(group: string, prefix: string, items: readonly string[], label: (v: string) => string): string {
  return `<fieldset class="fg"><legend>${esc(group)}</legend><div class="opts">`
    + `<input type="radio" name="${prefix}" id="${prefix}-all" value="all" checked><label for="${prefix}-all">All</label>`
    + items.map((v) => `<input type="radio" name="${prefix}" id="${prefix}-${v}" value="${v}"><label for="${prefix}-${v}">${esc(label(v))}</label>`).join('')
    + '</div></fieldset>';
}

/** CSS that hides cards outside the chosen filters. Generalist funds stay in every sector and global funds in every region. */
export function filterCss(): string {
  const rules = [
    ...FUND_STAGES.map((v) => `.fr:has(#st-${v}:checked) .fund:not([data-stage~="${v}"])`),
    ...FUND_SECTORS.map((v) => `.fr:has(#sc-${v}:checked) .fund:not([data-sector~="${v}"]):not([data-sector~="generalist"])`),
    ...FUND_REGIONS.map((v) => `.fr:has(#rg-${v}:checked) .fund:not([data-region~="${v}"]):not([data-region~="global"])`),
    '.fr:has(#hide-caution:checked) .fund[data-caution]',
  ];
  return `${rules.join(',\n')}{display:none}`;
}

const STYLE = `
.fr,.fr *{box-sizing:border-box}
.fr{background:#071426;color:#F3EBD8;font-family:'Manrope',system-ui,sans-serif;min-height:100vh}
.fr a{color:inherit}
.fr .wrap{max-width:1180px;margin:0 auto;padding:0 clamp(20px,6vw,64px)}
.fr nav{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:28px 0}
.fr .brand{display:flex;align-items:center;gap:11px;line-height:1;text-decoration:none}
.fr .brand svg{display:block}
.fr .wm{display:flex;flex-direction:column;align-items:stretch}
.fr .wm b{font:700 20px Montserrat,'Manrope',sans-serif;letter-spacing:.2em;padding-left:.2em;white-space:nowrap;background:linear-gradient(180deg,#F3D27A,#C8962F);-webkit-background-clip:text;background-clip:text;color:transparent}
.fr .wm small{display:flex;align-items:center;gap:7px;margin-top:5px;font:600 10px Montserrat,'Manrope',sans-serif;letter-spacing:.34em;padding-left:.34em;color:#E0B95A;white-space:nowrap}
.fr .wm small i{flex:1;height:1.5px;min-width:10px;background:#C8962F;display:block}
.fr .links{display:flex;align-items:center;gap:24px;font-size:14px;white-space:nowrap}
.fr .links a{text-decoration:none}
.fr .links a:not(.pill){color:#cfd8e6}.fr .links a:not(.pill):hover{color:#E7C766}
.fr .pill{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 20px;border-radius:999px;border:1.6px solid rgba(201,162,39,.6);font-size:14px;font-weight:600;color:#F3EBD8;text-decoration:none}
.fr .pill.solid{background:linear-gradient(180deg,#E7C766,#C9A227);color:#1a1405;border-color:transparent}
.fr header{padding:32px 0 64px;background:radial-gradient(70% 90% at 75% 10%,rgba(201,162,39,.12),rgba(7,20,38,0) 70%)}
.fr .hero{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:clamp(24px,4vw,56px);align-items:center}
.fr .hero img{display:block;width:auto;max-width:100%;height:min(56vh,480px);margin:0 auto;-webkit-mask-image:radial-gradient(ellipse 68% 70% at 50% 50%,#000 42%,transparent 96%);mask-image:radial-gradient(ellipse 68% 70% at 50% 50%,#000 42%,transparent 96%)}
.fr .kick{margin:0 0 14px;font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#E7C766;font-weight:700}
.fr h1{margin:0 0 20px;max-width:20ch;font-family:'Playfair Display',Georgia,serif;font-size:clamp(36px,5vw,58px);line-height:1.08;font-weight:700}
.fr h1 em{font-style:normal;color:#E7C766}
.fr h2{margin:0 0 14px;font-family:'Playfair Display',Georgia,serif;font-size:clamp(28px,3vw,40px);line-height:1.15;font-weight:700}
.fr h3{margin:0;font-family:'Playfair Display',Georgia,serif;font-size:20px;line-height:1.3;font-weight:700}
.fr p{margin:0;font-size:16px;line-height:1.6;color:#9fb0c8}
.fr .lead{max-width:58ch;font-size:19px;color:#dbe4f0}
.fr .row{display:flex;flex-wrap:wrap;gap:12px}
.fr .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:32px;max-width:640px}
.fr .stats div{padding:14px 16px;border-radius:16px;border:1px solid rgba(201,162,39,.22);background:#0f2747}
.fr .stats b{display:block;font-family:'Playfair Display',Georgia,serif;font-size:28px;color:#E7C766;line-height:1.1}
.fr .stats span{font-size:13px;color:#cfd8e6;line-height:1.4;display:block;margin-top:4px}
.fr section{padding:76px 0;border-top:1px solid rgba(201,162,39,.12)}
.fr section.deep{background:#0a1b33}
.fr .intro{max-width:66ch;margin-bottom:28px}
.fr .glance{list-style:none;margin:28px 0 0;padding:0;display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:8px;counter-reset:g}
.fr .glance li{position:relative;padding:44px 6px 0;text-align:center;font-size:13px;line-height:1.35;color:#dbe4f0}
.fr .glance li::before{counter-increment:g;content:counter(g);position:absolute;top:0;left:50%;transform:translateX(-50%);width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(180deg,#E7C766,#C9A227);color:#1a1405;font-weight:800;font-size:14px;z-index:1}
.fr .glance li::after{content:'';position:absolute;top:15px;left:calc(50% + 16px);right:calc(-50% + 12px);height:2px;background:rgba(201,162,39,.45)}
.fr .glance li:last-child::after{display:none}
.fr .legend{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0 0}
.fr .steps{list-style:none;margin:32px 0 0;padding:0;display:flex;flex-direction:column;gap:14px;position:relative}
.fr .step{display:grid;grid-template-columns:48px minmax(0,1fr);gap:18px;align-items:start}
.fr .n{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(180deg,#E7C766,#C9A227);color:#1a1405;font-weight:800;font-size:17px}
.fr .n.sm{width:32px;height:32px;font-size:14px;flex:none}
.fr .body{padding:22px 24px;border-radius:20px;border:1px solid rgba(201,162,39,.2);background:#0f2747}
.fr .sh{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px}
.fr .lanes{display:flex;flex-wrap:wrap;gap:6px}
.fr .lane{font-size:12px;font-weight:700;letter-spacing:.3px;padding:4px 10px;border-radius:999px;border:1px solid transparent}
.fr .l-founder,.fr .l-partner{background:rgba(231,199,102,.16);color:#F3D27A;border-color:rgba(231,199,102,.4)}
.fr .l-agents{background:rgba(99,179,237,.14);color:#9fd0f5;border-color:rgba(99,179,237,.35)}
.fr .l-cxo{background:rgba(160,132,232,.16);color:#cbb8ff;border-color:rgba(160,132,232,.4)}
.fr .l-lawyer{background:rgba(255,255,255,.07);color:#dbe4f0;border-color:rgba(255,255,255,.2)}
.fr .l-investors{background:rgba(72,187,120,.14);color:#9ee6b8;border-color:rgba(72,187,120,.35)}
.fr .does{margin:14px 0 0;padding-left:20px;display:flex;flex-direction:column;gap:6px}
.fr .does li{font-size:15px;line-height:1.55;color:#cfd8e6}
.fr .out,.fr .ws{margin-top:12px;font-size:14px}
.fr .out b,.fr .ws b,.fr .meta b,.fr .warn b{display:inline-block;margin-right:8px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#C9A227}
.fr .out{color:#F3EBD8}
.fr .pgrid{list-style:none;margin:32px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.fr .pcard{padding:20px;border-radius:18px;border:1px solid rgba(201,162,39,.2);background:#0f2747;display:flex;flex-direction:column;gap:10px}
.fr .pcard p{font-size:15px}
.fr .ph{display:flex;align-items:center;gap:12px}
.fr .principles{margin-top:28px;padding:26px 28px;border-radius:22px;border:1.5px solid rgba(201,162,39,.45);background:linear-gradient(180deg,#173563,#0f2747)}
.fr .principles ul{list-style:none;margin:14px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 28px}
.fr .principles li{display:flex;gap:10px;font-size:15px;line-height:1.5;color:#e2e8f1}
.fr .principles li::before{content:'\\2713';flex:none;color:#E7C766}
.fr .filters{display:flex;flex-direction:column;gap:14px;padding:20px 22px;border-radius:20px;border:1px solid rgba(201,162,39,.22);background:#0f2747;position:sticky;top:0;z-index:2}
.fr .fg{border:0;margin:0;padding:0;display:grid;grid-template-columns:84px minmax(0,1fr);gap:10px;align-items:start}
.fr .fg legend{float:left;padding:6px 0 0;font-size:12px;letter-spacing:1.4px;text-transform:uppercase;color:#C9A227;font-weight:700}
.fr .opts{display:flex;flex-wrap:wrap;gap:6px}
.fr .opts input,.fr .tog input{position:absolute;opacity:0;width:1px;height:1px}
.fr .opts label{cursor:pointer;font-size:13px;padding:6px 12px;border-radius:999px;border:1px solid rgba(201,162,39,.3);color:#cfd8e6;user-select:none}
.fr .opts label:hover{border-color:#E7C766}
.fr .opts input:checked+label{background:linear-gradient(180deg,#E7C766,#C9A227);color:#1a1405;border-color:transparent;font-weight:700}
.fr .opts input:focus-visible+label,.fr .tog input:focus-visible+span{outline:2px solid #E7C766;outline-offset:2px}
.fr .frow{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.fr .tog{position:relative;display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;color:#cfd8e6}
.fr .tog span{display:inline-flex;align-items:center;gap:10px}
.fr .tog span::before{content:'';width:18px;height:18px;border-radius:5px;border:1.5px solid rgba(201,162,39,.6)}
.fr .tog input:checked+span::before{background:#E7C766;box-shadow:inset 0 0 0 3px #0f2747}
.fr .count{font-size:14px;color:#E7C766;font-weight:700}
.fr .hint{font-size:13px}
.fr .funds{list-style:none;margin:20px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.fr .fund{padding:20px;border-radius:18px;border:1px solid rgba(201,162,39,.18);background:#0f2747;display:flex;flex-direction:column;gap:9px}
.fr .fund[data-caution]{border-style:dashed}
.fr .fh{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.fr .fh h3 a{text-decoration:none}.fr .fh h3 a:hover{color:#E7C766;text-decoration:underline}
.fr .src{flex:none;font-size:11px;font-weight:700;letter-spacing:.4px;padding:3px 8px;border-radius:999px;margin-top:3px}
.fr .src.ok{background:rgba(72,187,120,.14);color:#9ee6b8}
.fr .src.dir{background:rgba(255,255,255,.08);color:#cfd8e6}
.fr .loc{font-size:13px;color:#8d9bb2}
.fr .chips{display:flex;flex-wrap:wrap;gap:5px}
.fr .chip{font-size:12px;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.07);color:#dbe4f0}
.fr .chip.st{background:rgba(231,199,102,.16);color:#F3D27A}
.fr .focus{font-size:14px;line-height:1.55;color:#cfd8e6}
.fr .meta{font-size:13px}
.fr .only{font-size:13px;color:#cbb8ff}
.fr .warn{font-size:13px;color:#f6c177}
.fr .foot{margin-top:auto;padding-top:6px;font-size:13px}
.fr .site{color:#E7C766;text-decoration:none;font-weight:600}.fr .site:hover{text-decoration:underline}
.fr .site.none{color:#8d9bb2;font-weight:400}
.fr .nomatch{margin-top:18px;padding:16px;border-radius:14px;background:#0f2747;color:#dbe4f0}
.fr .cta{padding:40px;border-radius:28px;border:1px solid rgba(201,162,39,.35);background:radial-gradient(100% 140% at 0% 0%,#173563,#0B1F3A 60%);display:flex;flex-direction:column;gap:18px}
.fr footer{padding:36px 0;border-top:1px solid rgba(201,162,39,.14);font-size:14px;color:#8d9bb2;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px}
.fr footer a{text-decoration:none}.fr footer a:hover{color:#E7C766}
.fr .note{font-size:13px;color:#8d9bb2;max-width:90ch}
@media (max-width:1100px){.fr .links .opt{display:none}.fr .glance{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:22px}.fr .glance li::after{display:none}}
@media (max-width:960px){.fr .hero{grid-template-columns:minmax(0,1fr)}.fr .hero figure{display:none}.fr .pgrid,.fr .funds{grid-template-columns:repeat(2,minmax(0,1fr))}.fr .filters{position:static}}
@media (max-width:700px){.fr .pgrid,.fr .funds,.fr .principles ul,.fr .stats{grid-template-columns:minmax(0,1fr)}.fr .links a:not(.solid){display:none}.fr .fg{grid-template-columns:minmax(0,1fr)}.fr .step{grid-template-columns:minmax(0,1fr)}.fr .step .n{display:none}}
`;

/** The page body. sxPath and sxGrad are the SIXXAB mark from scripts/build.mjs, so the logo stays one source. */
export function renderFundraisingPage(opts: { sxPath: string }): string {
  const funds = sortedFunds();
  const total = VC_FUNDS.length;
  const checked = VC_FUNDS.filter((f) => f.source === 'own-site').length;
  const brand = `<a href="/" class="brand" aria-label="SIXXAB AI home"><svg viewBox="0 0 50 42" width="46" height="39" aria-hidden="true"><defs><linearGradient id="sxf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3D27A"/><stop offset="1" stop-color="#C8962F"/></linearGradient></defs><path fill="url(#sxf)" d="${esc(opts.sxPath)}"/></svg><span class="wm"><b>SIXXAB</b><small><i></i>AI<i></i></small></span></a>`;
  return `<style>${STYLE}
${filterCss()}
</style>
<div class="fr">
<div class="wrap">
<nav aria-label="Main">
${brand}
<span class="links"><a href="#process">The process</a><a href="#partners">For partners</a><a href="#funds">Fund list</a><a class="opt" href="/investors">Investors</a><a class="pill solid" href="${WORKSPACE_URL}">Start your raise</a></span>
</nav>
</div>

<header>
<div class="wrap hero">
<div>
<p class="kick">Fundraising</p>
<h1>Raise your round with a <em>clear process</em> and the right investors.</h1>
<p class="lead">Nine steps from getting ready to money in the bank, the support SIXXAB gives its partners along the way, and a list of early-stage funds checked on their own websites. Agents do the legwork; you decide and approve.</p>
<div class="row" style="margin-top:28px"><a class="pill solid" href="#process">See the process</a><a class="pill" href="#funds">Browse ${total} funds</a></div>
<div class="stats">
<div><b>9</b><span>steps from readiness to close</span></div>
<div><b>${total}</b><span>early-stage funds, ${checked} checked on their own sites</span></div>
<div><b>100%</b><span>of investor emails wait for your yes</span></div>
</div>
</div>
<figure style="margin:0"><img src="/media/how-boardroom.webp" alt="A founder presenting to a boardroom of investors" width="1000" height="1241" decoding="async"></figure>
</div>
</header>

<section id="process" aria-labelledby="process-h">
<div class="wrap">
<p class="kick">The process</p>
<h2 id="process-h">How a raise runs on SIXXAB, end to end</h2>
<p class="intro">The same flow SIXXAB follows and every founder on sixxab.ai gets in the Fundraising tab. Each step shows who does the work and what you have at the end of it.</p>
<ol class="glance" aria-label="The nine steps at a glance">${FOUNDER_FLOW.map((s) => `<li><a href="#step-${esc(s.id)}" style="text-decoration:none">${esc(s.title)}</a></li>`).join('')}</ol>
<div class="legend" aria-label="Who does the work"><span class="lane l-founder">Founder</span><span class="lane l-agents">SIXXAB agents</span><span class="lane l-cxo">SIXXAB CxO</span><span class="lane l-lawyer">Lawyer</span><span class="lane l-investors">Investors</span></div>
<ol class="steps">
${FOUNDER_FLOW.map(founderStep).join('\n')}
</ol>
</div>
</section>

<section id="partners" class="deep" aria-labelledby="partners-h">
<div class="wrap">
<p class="kick">For SIXXAB partners</p>
<h2 id="partners-h">How SIXXAB supports a partner’s raise</h2>
<p class="intro">Certified partners in the SIXXAB CxO Network can run their own business on sixxab.ai. When that business is ready to raise, a SIXXAB pod works alongside it through the same flow.</p>
<ol class="pgrid">
${PARTNER_FLOW.map(partnerStep).join('\n')}
</ol>
<div class="principles">
<h3>How we work with partners on a raise</h3>
<ul>${PARTNER_PRINCIPLES.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
</div>
<div class="row" style="margin-top:24px"><a class="pill solid" href="${PARTNERS_URL}">Become a partner</a><a class="pill" href="${BUSINESS_URL}">Already a partner? Open your business</a></div>
</div>
</section>

<section id="funds" aria-labelledby="funds-h">
<div class="wrap">
<p class="kick">Fund list</p>
<h2 id="funds-h">Early-stage venture funds to research</h2>
<p class="intro">${total} funds, each checked against its own website on ${esc(checkedDate)}. Where we couldn’t read a fund’s site, the card says so. Funds change focus and pause investing, so confirm on their site before you reach out, and start with a warm introduction.</p>
<div class="filters" role="group" aria-label="Filter the fund list">
${radios('Stage', 'st', FUND_STAGES, (v) => STAGE_LABEL[v as keyof typeof STAGE_LABEL])}
${radios('Sector', 'sc', FUND_SECTORS.filter((s) => s !== 'generalist'), (v) => SECTOR_LABEL[v as keyof typeof SECTOR_LABEL])}
${radios('Region', 'rg', FUND_REGIONS.filter((r) => r !== 'global'), (v) => REGION_LABEL[v as keyof typeof REGION_LABEL])}
<div class="frow"><label class="tog"><input type="checkbox" id="hide-caution"><span>Hide funds to check first</span></label><span class="count" id="fund-count" aria-live="polite">${total} funds</span></div>
<p class="hint">Sector filters keep generalist funds, and region filters keep funds that invest globally.</p>
</div>
<ul class="funds" id="fund-list">
${funds.map(fundCard).join('\n')}
</ul>
<p class="nomatch" id="fund-none" hidden>No fund matches all of these filters. Try a wider stage, sector or region.</p>
<p class="note" style="margin-top:22px">SIXXAB is not affiliated with these funds and doesn’t represent them. Details are summaries of what each fund says about itself, or of directories and press where noted, as of ${esc(checkedDate)}.</p>
</div>
</section>

<section aria-labelledby="start-h">
<div class="wrap">
<div class="cta">
<p class="kick" style="margin:0">Start your raise</p>
<h2 id="start-h" style="margin:0">Your CFO agent models the round. Your Fundraising agent drafts the emails. You approve every one.</h2>
<p>Open the Fundraising tab in your sixxab.ai workspace to set your round, run each step with agents, and add funds from this list straight to your investor pipeline.</p>
<div class="row"><a class="pill solid" href="${WORKSPACE_URL}">Open Fundraising in your workspace</a><a class="pill" href="/login">Create your free workspace</a></div>
</div>
<p class="note" style="margin-top:28px">SIXXAB is not a broker-dealer, investment adviser or funding portal, and nothing on this page is an offer to buy or sell securities or legal, tax or investment advice. Have a securities lawyer review your round before you take money.</p>
<footer><span>© 2026 SIXXAB AI · sixxab.ai</span><span class="row" style="gap:24px"><a href="/">Home</a><a href="/investors">Investors</a><a href="https://cxo.sixxab.com/">CxO Network</a><a href="https://money.sixxab.com/">SIXXAB Money</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></span></footer>
</div>
</section>
</div>`;
}
