// Workforce AI Check: the assessment tool. State lives in localStorage only; nothing is sent anywhere.
import { BOOK, FUNCTIONS, CLASSES, CLASS_LABEL, LEVEL, FACTORS, classify, startFunction, businessCase, roleResult, peopleOptions, systemsRoute, usd } from './model.js';

const KEY = 'sxao.assessment.v1';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const FACTOR_NAMES = { v: 'Volume and repetition', r: 'Clear rules', d: 'Data in digital systems', m: 'Cost of a mistake', j: 'Needs judgment or empathy', x: 'Customer or money exposure' };

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.functions)) return s; } catch { /* fresh start */ }
  return { company: '', staff: 60, systems: 'apis', realize: 60, functions: ['support', 'finance', 'sales'].map(startFunction) };
}
let st = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...st, savedAt: new Date().toISOString() })); } catch { /* storage full or off */ } };

function bar(mix) {
  return `<div class="bar" role="img" aria-label="${CLASSES.map((c) => `${CLASS_LABEL[c]} ${Math.round(mix[c] * 100)}%`).join(', ')}">${CLASSES.map((c) => `<i style="width:${(mix[c] * 100).toFixed(1)}%;background:var(--c-${c})"></i>`).join('')}</div>`;
}

function renderPick() {
  $('#fnPick').innerHTML = FUNCTIONS.map((f) => {
    const on = st.functions.some((x) => x.key === f.key);
    return `<label class="card" style="display:flex;gap:10px;align-items:flex-start;cursor:pointer;padding:14px 16px"><input type="checkbox" data-pick="${f.key}"${on ? ' checked' : ''}><span><b>${esc(f.name)}</b><br><span class="tiny muted">Team: ${esc(f.agents.join(', '))}</span></span></label>`;
  }).join('');
}

function taskRow(fi, ri, ti, t) {
  const sugg = classify(t.s, t.floor);
  return `<tr>
    <td><input aria-label="Task" value="${esc(t.name)}" data-f="${fi}" data-r="${ri}" data-t="${ti}" data-k="name" maxlength="90"></td>
    <td style="width:92px"><input aria-label="Share of week, percent" type="number" min="0" max="100" value="${t.share}" data-f="${fi}" data-r="${ri}" data-t="${ti}" data-k="share"></td>
    <td style="width:170px"><select aria-label="Class" data-f="${fi}" data-r="${ri}" data-t="${ti}" data-k="cls">${CLASSES.map((c) => `<option value="${c}"${t.cls === c ? ' selected' : ''}>${CLASS_LABEL[c]}${c === sugg ? ' (suggested)' : ''}</option>`).join('')}</select>${t.floor ? `<div class="tiny muted" style="margin-top:4px">Kept at ${CLASS_LABEL[t.floor]} or above: legal or money risk.</div>` : ''}</td>
    <td style="width:120px"><details><summary class="small">Scores</summary><div style="display:grid;gap:6px;margin-top:8px;min-width:210px">${Object.keys(FACTOR_NAMES).map((k) => `<label class="tiny" style="font-weight:400;display:flex;justify-content:space-between;gap:8px;align-items:center">${FACTOR_NAMES[k]}<input type="number" min="1" max="5" value="${t.s[k]}" style="width:58px;min-height:30px" data-f="${fi}" data-r="${ri}" data-t="${ti}" data-k="s.${k}"></label>`).join('')}</div></details></td>
    <td style="width:44px"><button class="btn sm" title="Remove task" aria-label="Remove task" data-del="${fi}.${ri}.${ti}">×</button></td>
  </tr>`;
}

function renderFns() {
  $('#fns').innerHTML = st.functions.map((f, fi) => `
    <div class="card" style="margin-top:18px">
      <div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(f.name)}</h3><span class="tiny muted">Autonomous team: ${esc(f.agents.join(', '))} · supervised by: ${esc(f.supervisor)}</span></div>
      ${f.roles.map((r, ri) => `
        <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)">
          <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:12px">
            <label>Role<input value="${esc(r.name)}" data-f="${fi}" data-r="${ri}" data-k="rname" maxlength="60"></label>
            <label>People in this role (FTE)<input type="number" min="0" step="0.5" value="${r.fte}" data-f="${fi}" data-r="${ri}" data-k="fte"></label>
            <label>Loaded cost per FTE, USD a year<input type="number" min="0" step="1000" value="${r.cost}" data-f="${fi}" data-r="${ri}" data-k="cost"></label>
          </div>
          <div class="scroll" style="margin-top:10px"><table><thead><tr><th>Task</th><th>% of week</th><th>Class</th><th>Why</th><th></th></tr></thead><tbody>${r.tasks.map((t, ti) => taskRow(fi, ri, ti, t)).join('')}</tbody></table></div>
          <div class="row" style="margin-top:8px"><button class="btn sm" data-add="${fi}.${ri}">Add a task</button><span class="tiny muted" data-sum="${fi}.${ri}"></span></div>
        </div>`).join('')}
      <div class="row" style="margin-top:14px"><button class="btn sm" data-addrole="${fi}">Add a role</button></div>
    </div>`).join('') || '<p class="note">Pick at least one function above.</p>';
  sums();
}

function sums() {
  document.querySelectorAll('[data-sum]').forEach((el) => {
    const [fi, ri] = el.dataset.sum.split('.').map(Number);
    const tot = st.functions[fi].roles[ri].tasks.reduce((a, t) => a + (Number(t.share) || 0), 0);
    el.textContent = tot === 100 ? 'Shares add up to 100%.' : `Shares add up to ${tot}%; the tool scales them to 100%.`;
  });
}

function renderOut() {
  const bc = businessCase(st.functions, { staff: Number(st.staff) || 1, realize: (Number(st.realize) || 60) / 100 });
  const route = systemsRoute(st.systems);
  const routeNote = route === 'modernize'
    ? '<p class="note warn">Your systems may block agents. We would start with our <a href="/modernize">AI modernization service</a> (apps, data and integrations) and run this service right after.</p>'
    : route === 'partial' ? '<p class="note warn">Agents can start through exports and shared inboxes; a few integrations in the first weeks would raise the share they can take on.</p>' : '';
  if (!st.functions.length) { $('#out').innerHTML = '<p class="note">Pick at least one function to see a business case.</p>'; return; }
  const rows = bc.functions.map((f) => `<tr><td><b>${esc(f.name)}</b><div style="margin-top:6px;max-width:260px">${bar(f.mix)}</div></td><td class="n">${f.fte.toFixed(1)}</td><td class="n">${usd(f.cost)}</td><td class="n">${f.fteFreed.toFixed(1)}</td><td class="n">${usd(f.valueFreed)}</td></tr>`).join('');
  const people = st.functions.map((f) => f.roles.map((r) => { const rr = roleResult(r); return `<tr><td>${esc(f.name)}</td><td>${esc(r.name)}</td><td class="n">${Math.round(rr.share * 100)}%</td><td><ul style="margin:0;padding-left:18px">${peopleOptions(rr).map((o) => `<li class="small">${esc(o)}</li>`).join('')}</ul></td></tr>`; }).join('')).join('');
  $('#out').innerHTML = `
    ${routeNote}
    <div class="kpis" style="margin-top:12px">
      <div class="kpi"><b>${bc.fteFreed}</b><span>FTE of capacity freed (estimate)</span></div>
      <div class="kpi"><b>${usd(bc.valueFreed)}</b><span>Value freed per year, ${bc.sharePct}% of these functions' cost</span></div>
      <div class="kpi"><b>${bc.payback ? `Month ${bc.payback}` : 'Over 3 years'}</b><span>Payback (estimate)</span></div>
      <div class="kpi"><b>${usd(bc.year2)}</b><span>Net value in year 2 (estimate)</span></div>
    </div>
    <div class="scroll" style="margin-top:22px"><table><thead><tr><th>Function and task mix</th><th class="n">FTE</th><th class="n">Cost a year</th><th class="n">FTE freed</th><th class="n">Value freed a year</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend" style="margin-top:8px">${CLASSES.map((c) => `<span style="--c:var(--c-${c})">${CLASS_LABEL[c]} (${Math.round(FACTORS[c] * 100)}% of hours freed)</span>`).join('')}</div>
    <h3 style="margin-top:30px">Costs and returns</h3>
    <div class="scroll"><table><tbody>
      <tr><td>One-time: assessment</td><td class="n">${usd(bc.oneTime.assess)}</td></tr>
      <tr><td>One-time: ${st.functions.length === 1 ? 'function pilot fee' : `rollout fee for ${st.functions.length} functions`}</td><td class="n">${usd(bc.oneTime.build)}</td></tr>
      <tr><td>Year 1: 15% share of value saved, if you use ${st.realize}% of freed hours${st.functions.length === 1 ? ' (pilot total capped at $25,000)' : ''}</td><td class="n">${usd(bc.shareRealized)}</td></tr>
      <tr><td>Yearly: managed teams, model and tool fees</td><td class="n">${usd(bc.run)}</td></tr>
      <tr><td>Year 1 net if you use ${st.realize}% of freed hours</td><td class="n">${usd(bc.year1Realized)}</td></tr>
      <tr><td>Year 1 net if you use all freed hours</td><td class="n">${usd(bc.year1Full)}</td></tr>
      <tr><td>Year 2 net</td><td class="n">${usd(bc.year2)}</td></tr>
    </tbody></table></div>
    <p class="tiny" style="margin-top:8px">Estimates only, from your inputs, our default factors and SIXXAB prices (a lower fee plus 15% of first-year value saved, counted only from value you sign off). Freed capacity becomes money only when hours move to revenue, replace a hire you no longer need, or leave a role unfilled. Payback assumes nothing is used in months 1 to 3 and half in months 4 to 6.</p>
    <h3 style="margin-top:30px">People options by role</h3>
    <p class="small">Preferred options come first. Any reduction is your decision, made with your own employment lawyer.</p>
    <div class="scroll"><table><thead><tr><th>Function</th><th>Role</th><th class="n">Week freed</th><th>Options</th></tr></thead><tbody>${people}</tbody></table></div>
    <div class="row noprint" style="margin-top:26px">
      <a class="btn pri" href="/workforce/portal?from=check">Open in the client portal</a>
      <button class="btn" id="csv">Download as CSV</button>
      <button class="btn" id="print">Print or save as PDF</button>
      <a class="btn" href="${BOOK}" target="_blank" rel="noopener">Book a strategy call</a>
    </div>`;
  $('#csv').onclick = downloadCsv;
  $('#print').onclick = () => window.print();
}

function downloadCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Function', 'Role', 'FTE', 'Loaded cost per FTE (USD)', 'Task', 'Share of week (%)', 'Class', 'Autonomy level', ...Object.values(FACTOR_NAMES)].map(q).join(',')];
  for (const f of st.functions) for (const r of f.roles) for (const t of r.tasks) lines.push([f.name, r.name, r.fte, r.cost, t.name, t.share, CLASS_LABEL[t.cls], LEVEL[t.cls], ...Object.keys(FACTOR_NAMES).map((k) => t.s[k])].map(q).join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = `workforce-ai-check${st.company ? '-' + st.company.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) : ''}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function refresh() { save(); renderOut(); sums(); }

document.addEventListener('DOMContentLoaded', () => {
  $('#co').value = st.company; $('#staff').value = st.staff; $('#sys').value = st.systems; $('#real').value = st.realize; $('#realOut').textContent = `${st.realize}%`;
  $('#co').oninput = (e) => { st.company = e.target.value; save(); };
  $('#staff').oninput = (e) => { st.staff = Number(e.target.value) || 1; refresh(); };
  $('#sys').onchange = (e) => { st.systems = e.target.value; refresh(); };
  $('#real').oninput = (e) => { st.realize = Number(e.target.value); $('#realOut').textContent = `${st.realize}%`; refresh(); };
  $('#fnPick').onchange = (e) => {
    const k = e.target.dataset.pick; if (!k) return;
    if (e.target.checked) { if (!st.functions.some((x) => x.key === k)) st.functions.push(startFunction(k)); st.functions.sort((a, b) => FUNCTIONS.findIndex((x) => x.key === a.key) - FUNCTIONS.findIndex((x) => x.key === b.key)); }
    else st.functions = st.functions.filter((x) => x.key !== k);
    renderFns(); refresh();
  };
  const onEdit = (e) => {
    const d = e.target.dataset; if (d.f === undefined || !d.k) return;
    const f = st.functions[+d.f], r = f?.roles[+d.r];
    if (!r) return;
    if (d.k === 'rname') r.name = e.target.value;
    else if (d.k === 'fte') r.fte = Math.max(0, Number(e.target.value) || 0);
    else if (d.k === 'cost') r.cost = Math.max(0, Number(e.target.value) || 0);
    else {
      const t = r.tasks[+d.t]; if (!t) return;
      if (d.k === 'name') t.name = e.target.value;
      else if (d.k === 'share') t.share = Math.max(0, Math.min(100, Number(e.target.value) || 0));
      else if (d.k === 'cls') t.cls = e.target.value;
      else if (d.k.startsWith('s.')) {
        t.s[d.k.slice(2)] = Math.max(1, Math.min(5, Number(e.target.value) || 1));
        t.cls = classify(t.s, t.floor);
        if (e.type === 'change') renderFns();
      }
    }
    refresh();
  };
  $('#fns').addEventListener('input', onEdit);
  $('#fns').addEventListener('change', onEdit);
  $('#fns').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.del) { const [fi, ri, ti] = b.dataset.del.split('.').map(Number); st.functions[fi].roles[ri].tasks.splice(ti, 1); }
    else if (b.dataset.add) { const [fi, ri] = b.dataset.add.split('.').map(Number); const s = { v: 3, r: 3, d: 3, m: 3, j: 3, x: 3 }; st.functions[fi].roles[ri].tasks.push({ name: 'New task', share: 0, s, floor: null, cls: classify(s) }); }
    else if (b.dataset.addrole) { const f = st.functions[+b.dataset.addrole]; const s = { v: 3, r: 3, d: 3, m: 3, j: 3, x: 3 }; f.roles.push({ name: 'New role', fte: 1, cost: 60000, tasks: [{ name: 'Main task', share: 100, s, floor: null, cls: classify(s) }] }); }
    else return;
    renderFns(); refresh();
  });
  renderPick(); renderFns(); renderOut();
});

