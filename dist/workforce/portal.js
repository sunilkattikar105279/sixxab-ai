// Client portal (preview). Builds the client's autonomous organization from their Workforce AI Check, or from a
// sample company, and keeps everything in localStorage. Nothing is sent anywhere; no person is named.
import { FUNCTIONS, CLASSES, CLASS_LABEL, LEVEL, startFunction, businessCase, roleResult, usd } from './model.js';

const AKEY = 'sxao.assessment.v1', PKEY = 'sxao.portal.v1';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ROUTES = { revenue: 'Moved to revenue work', hire: 'Hire no longer needed', backfill: 'Role not backfilled', reduce: 'Role reduced' };
const OPTIONS = [['elevate', 'Elevate'], ['redeploy', 'Redeploy'], ['reskill', 'Reskill'], ['nobackfill', 'Stop backfilling'], ['reduce', 'Reduce']];
const LEGAL = [
  ['counsel', 'Employment counsel has reviewed the plan'],
  ['warn', 'Federal WARN and state notice rules checked for this site and headcount'],
  ['owbpa', 'Age-waiver disclosures prepared if releases are asked of workers aged 40 and over'],
  ['impact', 'Selection criteria reviewed for adverse impact on protected groups'],
  ['comms', 'Plan for telling affected staff, with support and severance terms'],
  ['ainotice', 'If AI tools play any part in an employment decision: notices to staff and applicants checked (Illinois since Jan 1, 2026; Colorado from Jan 1, 2027)'],
];
const GATES = [
  { key: 'g1', phase: 'Assess', when: 'Weeks 1 to 3', gate: 'Client signs the business case' },
  { key: 'g2', phase: 'Pilot one function', when: 'Weeks 4 to 11', gate: 'Quality target met for 4 weeks in a row' },
  { key: 'g3', phase: 'Roll out in waves', when: 'Months 3 to 8', gate: 'Each wave reviewed and accepted by the client' },
  { key: 'g4', phase: 'Run and improve', when: 'Month 9 onward', gate: 'Quarterly review of quality, value and autonomy levels' },
];

function sampleAssessment() {
  const fns = ['support', 'finance', 'sales', 'hr'].map(startFunction);
  fns[0].roles[0].fte = 8; fns[1].roles[0].fte = 3; fns[2].roles[1].fte = 1;
  return { company: 'Lakeview Home Services (sample)', staff: 80, systems: 'apis', realize: 60, functions: fns };
}

function fromAssessment(a, sample) {
  const statuses = ['pilot', 'planned', 'planned', 'planned', 'planned', 'planned', 'planned'];
  return {
    sample, company: a.company || 'Your company', staff: a.staff || 50, realize: a.realize || 60, assessment: a,
    teams: a.functions.map((f, i) => ({ key: f.key, status: statuses[i] ?? 'planned', supervisor: f.supervisor, sampleRate: 20, qualityTarget: 95, quality: i === 0 && sample ? 96 : null })),
    approvals: makeApprovals(a.functions),
    value: sample ? [{ month: '2027-02', fn: a.functions[0].key, hours: 210, route: 'revenue', usd: 6300 }, { month: '2027-03', fn: a.functions[0].key, hours: 340, route: 'backfill', usd: 9800 }] : [],
    people: {}, legal: {}, gates: sample ? { g1: true } : {},
  };
}

function makeApprovals(functions) {
  const out = [];
  for (const f of functions) {
    const tpl = FUNCTIONS.find((x) => x.key === f.key);
    const tasks = f.roles.flatMap((r) => r.tasks.filter((t) => t.cls === 'assisted').map((t) => t.name)).slice(0, 2);
    tasks.forEach((t, i) => out.push({ id: `${f.key}-${i}`, fn: f.key, agent: tpl?.agents[i % (tpl?.agents.length || 1)] ?? 'Agent', task: t, state: 'waiting' }));
  }
  return out;
}

function load() {
  const params = new URLSearchParams(location.search);
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PKEY)); } catch { /* none */ }
  let a = null;
  try { a = JSON.parse(localStorage.getItem(AKEY)); } catch { /* none */ }
  if (params.get('from') === 'check' && a?.functions?.length) {
    if (!p || p.sample || p.assessment?.savedAt !== a.savedAt) p = fromAssessment(a, false);
    history.replaceState(null, '', location.pathname);
  }
  return p && p.teams ? p : fromAssessment(sampleAssessment(), true);
}
let st = load();
const save = () => { try { localStorage.setItem(PKEY, JSON.stringify(st)); } catch { /* off */ } };
const fnName = (k) => st.assessment.functions.find((f) => f.key === k)?.name ?? k;
const tplOf = (k) => FUNCTIONS.find((f) => f.key === k);

function bar(mix) { return `<div class="bar">${CLASSES.map((c) => `<i style="width:${(mix[c] * 100).toFixed(1)}%;background:var(--c-${c})"></i>`).join('')}</div>`; }

const views = {
  overview() {
    const bc = businessCase(st.assessment.functions, { staff: st.staff, realize: st.realize / 100 });
    const realized = st.value.reduce((a, v) => a + (Number(v.usd) || 0), 0);
    const live = st.teams.filter((t) => t.status !== 'planned').length;
    const waiting = st.approvals.filter((x) => x.state === 'waiting').length;
    return `<div class="kpis">
      <div class="kpi"><b>${st.teams.length}</b><span>Functions in scope, ${live} in pilot or live</span></div>
      <div class="kpi"><b>${bc.fteFreed}</b><span>FTE of capacity agents could free (estimate)</span></div>
      <div class="kpi"><b>${usd(bc.valueFreed)}</b><span>Value freed per year at full rollout (estimate)</span></div>
      <div class="kpi"><b>${usd(realized)}</b><span>Realized value recorded so far</span></div>
      <div class="kpi"><b>${waiting}</b><span>Drafts waiting for a person's approval</span></div>
    </div>
    <h3 style="margin-top:30px">Where each function stands</h3>
    <div class="scroll"><table><thead><tr><th>Function</th><th>Task mix</th><th>Status</th><th class="n">FTE freed (estimate)</th><th class="n">Value a year (estimate)</th></tr></thead><tbody>
    ${bc.functions.map((f) => { const t = st.teams.find((x) => x.key === f.key); return `<tr><td><b>${esc(f.name)}</b></td><td style="min-width:180px">${bar(f.mix)}</td><td><span class="pill ${t?.status === 'live' ? 'cls-autonomous' : t?.status === 'pilot' ? 'cls-human-led' : 'cls-human-only'}">${esc(t?.status ?? 'planned')}</span></td><td class="n">${f.fteFreed.toFixed(1)}</td><td class="n">${usd(f.valueFreed)}</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="legend" style="margin-top:8px">${CLASSES.map((c) => `<span style="--c:var(--c-${c})">${CLASS_LABEL[c]}</span>`).join('')}</div>
    <p class="tiny" style="margin-top:14px">Estimates come from the Workforce AI Check. Realized value counts only what you record on the Realized value tab. <a href="/workforce/check">Edit the check</a></p>`;
  },
  teams() {
    return `<p class="small">Each function gets one autonomous team: a lead agent, specialist agents and a named supervisor. Tasks run at the level their class allows and move up only after approved runs, confirmed by a person.</p>
    <div class="grid" style="margin-top:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">${st.teams.map((t, i) => {
      const f = st.assessment.functions.find((x) => x.key === t.key), tpl = tplOf(t.key);
      const counts = {}; for (const c of CLASSES) counts[c] = f.roles.reduce((a, r) => a + r.tasks.filter((x) => x.cls === c).length, 0);
      return `<div class="card${t.status === 'pilot' ? ' hi' : ''}">
        <div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(f.name)}</h3><select aria-label="Status of ${esc(f.name)}" data-team="${i}" data-k="status" style="width:auto;min-height:32px">${['planned', 'pilot', 'live'].map((s) => `<option${t.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
        <p class="small" style="margin-top:10px"><b>Lead agent:</b> ${esc(tpl?.agents[0] ?? '')}<br><b>Specialists:</b> ${esc(tpl?.agents.slice(1).join(', ') || 'none yet')}</p>
        <label style="margin-top:8px">Supervisor (role, not a name)<input data-team="${i}" data-k="supervisor" value="${esc(t.supervisor)}" maxlength="60"></label>
        <div class="row" style="margin-top:10px;gap:12px"><label style="flex:1">Sample rate %<input type="number" min="0" max="100" data-team="${i}" data-k="sampleRate" value="${t.sampleRate}"></label><label style="flex:1">Quality target %<input type="number" min="50" max="100" data-team="${i}" data-k="qualityTarget" value="${t.qualityTarget}"></label><label style="flex:1">Quality this month %<input type="number" min="0" max="100" data-team="${i}" data-k="quality" value="${t.quality ?? ''}"></label></div>
        <table style="margin-top:12px"><tbody>${CLASSES.map((c) => `<tr><td><span class="pill cls-${c}">${CLASS_LABEL[c]}</span></td><td class="small">${counts[c]} ${counts[c] === 1 ? 'task' : 'tasks'}</td><td class="small">${LEVEL[c] === '-' ? 'people only' : `runs at ${LEVEL[c]}`}</td></tr>`).join('')}</tbody></table>
        ${t.quality != null && t.quality !== '' ? `<p class="tiny" style="margin-top:8px;color:${Number(t.quality) >= Number(t.qualityTarget) ? 'var(--acc)' : 'var(--bad)'}">${Number(t.quality) >= Number(t.qualityTarget) ? 'On target this month.' : 'Below target: autonomy stays where it is and the supervisor reviews more output.'}</p>` : ''}
      </div>`; }).join('')}</div>`;
  },
  approvals() {
    const items = st.approvals;
    if (!items.length) return '<p class="note">No drafts waiting. Assisted tasks show up here when a team produces work that needs a person\'s yes.</p>';
    return `<p class="small">Sample queue. In the live portal each item opens the agent's draft; approving sends it, and every decision is recorded in the audit log.</p>
    <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Function</th><th>Agent</th><th>Draft</th><th>State</th><th></th></tr></thead><tbody>
    ${items.map((x, i) => `<tr><td>${esc(fnName(x.fn))}</td><td>${esc(x.agent)}</td><td>${esc(x.task)}</td><td>${x.state === 'waiting' ? 'Waiting' : x.state === 'approved' ? '<span class="cls-autonomous">Approved</span>' : '<span class="cls-human-led">Sent back</span>'}</td><td class="row" style="flex-wrap:nowrap">${x.state === 'waiting' ? `<button class="btn sm pri" data-appr="${i}">Approve</button><button class="btn sm" data-back="${i}">Send back</button>` : `<button class="btn sm" data-undo="${i}">Undo</button>`}</td></tr>`).join('')}
    </tbody></table></div>`;
  },
  value() {
    const bc = businessCase(st.assessment.functions, { staff: st.staff, realize: st.realize / 100 });
    const total = st.value.reduce((a, v) => a + (Number(v.usd) || 0), 0);
    const byRoute = Object.keys(ROUTES).map((k) => [k, st.value.filter((v) => v.route === k).reduce((a, v) => a + (Number(v.usd) || 0), 0)]);
    return `<p class="small">Freed hours only count as value once they take one of four routes. Record each month here; the overview and any value-share fee use these numbers, not the estimate.</p>
    <div class="kpis" style="margin-top:14px"><div class="kpi"><b>${usd(total)}</b><span>Realized so far</span></div><div class="kpi"><b>${usd(bc.valueFreed)}</b><span>Estimated value a year at full rollout</span></div>${byRoute.map(([k, v]) => `<div class="kpi"><b>${usd(v)}</b><span>${ROUTES[k]}</span></div>`).join('')}</div>
    <form id="valForm" class="card" style="margin-top:18px"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:12px">
      <label>Month<input type="month" name="month" required value="${new Date().toISOString().slice(0, 7)}"></label>
      <label>Function<select name="fn">${st.teams.map((t) => `<option value="${t.key}">${esc(fnName(t.key))}</option>`).join('')}</select></label>
      <label>Hours freed<input type="number" name="hours" min="0" required></label>
      <label>Route<select name="route">${Object.entries(ROUTES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Value, USD<input type="number" name="usd" min="0" required></label>
    </div><div class="row" style="margin-top:12px"><button class="btn pri sm" type="submit">Add month</button></div></form>
    <div class="scroll" style="margin-top:16px"><table><thead><tr><th>Month</th><th>Function</th><th class="n">Hours</th><th>Route</th><th class="n">Value</th><th></th></tr></thead><tbody>
    ${st.value.map((v, i) => `<tr><td>${esc(v.month)}</td><td>${esc(fnName(v.fn))}</td><td class="n">${Number(v.hours).toLocaleString('en-US')}</td><td>${ROUTES[v.route]}</td><td class="n">${usd(v.usd)}</td><td><button class="btn sm" data-delval="${i}" aria-label="Remove row">×</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing recorded yet.</td></tr>'}
    </tbody></table></div>`;
  },
  people() {
    const rows = st.assessment.functions.flatMap((f) => f.roles.map((r, ri) => ({ id: `${f.key}.${ri}`, f, r, rr: roleResult(r) })));
    const reduce = rows.reduce((a, x) => a + (Number(st.people[x.id]?.reduce) || 0), 0);
    const legalDone = LEGAL.every(([k]) => st.legal[k]);
    return `<p class="small">Decide, role by role, what happens with the hours agents free. Count people, never name them here. Preferred options come first.</p>
    <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Function and role</th><th class="n">FTE</th><th class="n">Week freed</th>${OPTIONS.map(([, l]) => `<th class="n">${l}</th>`).join('')}<th></th></tr></thead><tbody>
    ${rows.map((x) => { const p = st.people[x.id] ?? {}; const sum = OPTIONS.reduce((a, [k]) => a + (Number(p[k]) || 0), 0); return `<tr><td><b>${esc(x.r.name)}</b><div class="tiny muted">${esc(x.f.name)}</div></td><td class="n">${x.r.fte}</td><td class="n">${Math.round(x.rr.share * 100)}%</td>${OPTIONS.map(([k, l]) => `<td style="width:84px"><input type="number" min="0" step="0.5" aria-label="${l}, ${esc(x.r.name)}" data-people="${x.id}" data-k="${k}" value="${p[k] ?? ''}"></td>`).join('')}<td class="tiny" style="color:${sum > x.r.fte ? 'var(--bad)' : 'var(--mut)'}">${sum > x.r.fte ? 'More than the role has' : ''}</td></tr>`; }).join('')}
    </tbody></table></div>
    <h3 style="margin-top:30px">Before any reduction: your company's checklist</h3>
    <p class="small">These steps belong to you and your employment lawyer; SIXXAB does not choose who leaves. This list is a reminder, not legal advice.</p>
    <div class="card" style="margin-top:10px">${LEGAL.map(([k, l]) => `<label style="font-weight:400;display:flex;gap:10px;align-items:flex-start;margin:6px 0"><input type="checkbox" data-legal="${k}"${st.legal[k] ? ' checked' : ''}> ${l}</label>`).join('')}</div>
    ${reduce > 0 && !legalDone ? '<p class="note warn" style="margin-top:14px">The plan includes reductions and the checklist is not complete. Keep these roles out of any announcement until your counsel signs off.</p>' : ''}
    <p class="tiny" style="margin-top:12px">References: <a href="https://webapps.dol.gov/elaws/elg/layoffs.htm" target="_blank" rel="noopener">US Department of Labor on WARN</a> · <a href="https://www.eeoc.gov/node/130190" target="_blank" rel="noopener">EEOC on waivers in severance agreements</a> · <a href="https://natlawreview.com/article/illinois-anti-discrimination-law-address-ai-goes-effect-1-january-2026" target="_blank" rel="noopener">Illinois AI notice rule</a> · <a href="https://www.ebglaw.com/workforce-bulletin/inside-colorados-senate-bill-26-189-impacts-and-implications-for-employers" target="_blank" rel="noopener">Colorado AI law</a></p>`;
  },
  roadmap() {
    let open = true;
    return `<p class="small">Each phase opens only after the gate before it is passed. Tick a gate when the client has signed it off.</p>
    <div class="grid" style="margin-top:16px">${GATES.map((g, i) => { const cur = open && !st.gates[g.key]; const html = `<div class="card${cur ? ' hi' : ''}"><span class="tiny muted">${g.when}</span><h3 style="margin-top:4px">${g.phase}</h3><label style="font-weight:400;display:flex;gap:10px;margin-top:12px"><input type="checkbox" data-gate="${g.key}"${st.gates[g.key] ? ' checked' : ''}${!open && !st.gates[g.key] ? ' disabled' : ''}> Gate ${i + 1}: ${g.gate}</label>${cur ? '<p class="tiny" style="margin-top:10px;color:var(--acc)">Current phase</p>' : ''}</div>`; if (!st.gates[g.key]) open = false; return html; }).join('')}</div>`;
  },
  governance() {
    return `<p class="small">The rules every autonomous team runs under. They come from the SIXXAB agent platform's approval policy and audit log.</p>
    <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Class</th><th>Level</th><th>What the agent may do</th><th>Who checks</th></tr></thead><tbody>
      <tr><td><span class="pill cls-autonomous">Autonomous</span></td><td>L3</td><td>Do the task and record it</td><td>Supervisor samples a share of the output each week</td></tr>
      <tr><td><span class="pill cls-assisted">Assisted</span></td><td>L2</td><td>Draft; nothing goes out until a person approves</td><td>Supervisor approves each item</td></tr>
      <tr><td><span class="pill cls-human-led">Human-led</span></td><td>L1</td><td>Prepare research and drafts for a person</td><td>The person doing the task</td></tr>
      <tr><td><span class="pill cls-human-only">Human-only</span></td><td>None</td><td>Nothing</td><td>People only</td></tr>
    </tbody></table></div>
    <h3 style="margin-top:28px">Fixed guardrails</h3>
    <ul class="small" style="padding-left:20px;color:var(--mut)">
      <li>A task moves up a level only after a set number of approved runs, and only when a person confirms it. Customer messages need 20 approvals first.</li>
      <li>Money steps stay at approval level for good, with a spending cap at every level.</li>
      <li>A rejected autonomous action drops the task back to approval.</li>
      <li>Hiring, discipline, termination and legal sign-off stay with people.</li>
      <li>Every action and approval is written to an audit log that cannot be edited.</li>
      <li>Tasks are scored, never people; this portal stores no employee names.</li>
    </ul>
    <h3 style="margin-top:28px">Run as a risk system</h3>
    <p class="small">Laid out under the four headings of NIST's voluntary AI Risk Management Framework.</p>
    <div class="grid" style="margin-top:10px">
      <div class="card"><b>Govern</b><p class="small" style="margin:6px 0 0">Each team has a named owner and supervisor; this page holds the rules they agreed.</p></div>
      <div class="card"><b>Map</b><p class="small" style="margin:6px 0 0">Every agent's tasks, systems and data are listed in the Teams tab before it runs.</p></div>
      <div class="card"><b>Measure</b><p class="small" style="margin:6px 0 0">Quality sample, escalation rate and cost per unit, reviewed every month.</p></div>
      <div class="card"><b>Manage</b><p class="small" style="margin:6px 0 0">A missed quality target drops the task back to approval until the supervisor clears it.</p></div>
    </div>
    <p class="tiny" style="margin-top:10px">Reference: <a href="https://airc.nist.gov/airmf-resources/airmf/5-sec-core/" target="_blank" rel="noopener">NIST AI RMF core</a></p>`;
  },
};

let tab = 'overview';
function render() {
  $('#coName').textContent = st.company;
  $('#demoNote').classList.toggle('hide', false);
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $('#panel').innerHTML = views[tab]();
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); } });
  $('#useSample').onclick = () => { st = fromAssessment(sampleAssessment(), true); save(); render(); };
  $('#reset').onclick = () => { localStorage.removeItem(PKEY); localStorage.removeItem(AKEY); st = fromAssessment(sampleAssessment(), true); render(); };
  const panel = $('#panel');
  panel.addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.team !== undefined) { const t = st.teams[+d.team]; const v = e.target.value; t[d.k] = ['sampleRate', 'qualityTarget', 'quality'].includes(d.k) ? (v === '' ? null : Math.max(0, Math.min(100, Number(v)))) : v; }
    else if (d.people) { st.people[d.people] = { ...(st.people[d.people] ?? {}), [d.k]: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) }; }
    else if (d.legal) st.legal[d.legal] = e.target.checked;
    else if (d.gate) { st.gates[d.gate] = e.target.checked; if (!e.target.checked) { const i = GATES.findIndex((g) => g.key === d.gate); for (const g of GATES.slice(i + 1)) st.gates[g.key] = false; } }
    else return;
    save(); render();
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.appr) st.approvals[+d.appr].state = 'approved';
    else if (d.back) st.approvals[+d.back].state = 'sent back';
    else if (d.undo) st.approvals[+d.undo].state = 'waiting';
    else if (d.delval) st.value.splice(+d.delval, 1);
    else return;
    save(); render();
  });
  panel.addEventListener('submit', (e) => {
    if (e.target.id !== 'valForm') return;
    e.preventDefault();
    const f = new FormData(e.target);
    st.value.push({ month: String(f.get('month')), fn: String(f.get('fn')), hours: Math.max(0, Number(f.get('hours')) || 0), route: String(f.get('route')), usd: Math.max(0, Number(f.get('usd')) || 0) });
    st.value.sort((a, b) => a.month.localeCompare(b.month));
    save(); render();
  });
  render();
});
