// SIXXAB Modernize page: the Hairline figure plus four tools. The Modernization Scan, Test Lab and Project Desk run
// here in the browser on what the visitor types (Project Desk saves to localStorage only). The Rewrite Studio posts
// only the pasted text to /api/modernize. Every value shown is escaped; nothing from the visitor becomes markup.
import { format } from '@lucasmarkes/hairline';
import { CSV_HEADERS, DEFAULT_ASSUMPTIONS, MOVES, SAMPLE_CSV, parseInventory, reportText, scanPortfolio, usd, type Portfolio } from '../../core/modernize.js';
import { DEFAULT_EXPERIMENTS, SAMPLE_NEW, SAMPLE_OLD, draftCases, parseRuns, runLab, type Experiment, type TestCase } from '../../core/modernize-lab.js';
import { GATES, canPass, health, newProject, nextGate, passGate, weeklyStatus, type Project, type Raid } from '../../core/modernize-pm.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const today = () => new Date().toISOString().slice(0, 10);
const download = (name: string, body: string, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// Palette preview: ?palette=b or ?palette=c shows the alternate colour options next to the default (A).
const palette = new URLSearchParams(location.search).get('palette');
if (palette === 'b' || palette === 'c') document.querySelector('.rl')?.classList.add(`pal-${palette}`);

// Hero figure.
const fig = document.getElementById('modernize-figure');
if (fig) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  format(fig, { theme: 'light', intensity: 0.6, play: !still, label: 'Ten crooked lines that snap square as the pointer moves down them' });
}

// Tabs.
const tabs = ['scan', 'rewrite', 'lab', 'desk'];
for (const t of tabs) {
  $(`t-${t}`)?.addEventListener('click', () => {
    for (const o of tabs) {
      $(`t-${o}`).setAttribute('aria-selected', String(o === t));
      $(`p-${o}`).hidden = o !== t;
    }
  });
}

// ---------- Modernization Scan ----------
let lastScan: Portfolio | null = null;
$('scan-sample').addEventListener('click', () => { $<HTMLTextAreaElement>('scan-csv').value = SAMPLE_CSV; });
$('scan-template').addEventListener('click', () => download('sixxab-inventory-template.csv', `${CSV_HEADERS.join(',')}\n`, 'text/csv'));
$<HTMLInputElement>('scan-file').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f && f.size < 2_000_000) $<HTMLTextAreaElement>('scan-csv').value = await f.text();
});
$('scan-run').addEventListener('click', () => {
  const out = $('scan-out');
  const { assets, problems } = parseInventory($<HTMLTextAreaElement>('scan-csv').value);
  if (!assets.length) { out.innerHTML = `<p class="msg err">${esc(problems[0] ?? 'Add at least one system, or use the sample.')}</p>`; return; }
  const rate = Math.min(20000, Math.max(500, Number($<HTMLInputElement>('scan-rate').value) || 4000));
  const p = scanPortfolio(assets, { ...DEFAULT_ASSUMPTIONS, podWeekly: rate });
  lastScan = p;
  const kpi = (v: string, l: string) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
  out.innerHTML = `
    <div class="grid4">${kpi(usd(p.monthlyCostNow), 'running cost a month now')}${kpi(usd(p.monthlyCostAfter), 'about, after the moves')}${kpi(usd(p.oneOff), 'one-off work, estimated')}${kpi(p.paybackMonths === null ? 'n/a' : `${p.paybackMonths} months`, 'payback, estimated')}</div>
    ${p.flags.map((f) => `<p class="msg">${esc(f)}</p>`).join('')}
    ${problems.map((f) => `<p class="msg err">${esc(f)}</p>`).join('')}
    <table style="margin-top:var(--spacing-6)"><thead><tr><th>System</th><th>Debt</th><th>Risk</th><th>Move</th><th>Saves a month</th></tr></thead><tbody>
    ${p.scored.map((s) => `<tr><td><b>${esc(s.name)}</b><small>${esc(s.reasons[0] ?? MOVES[s.move].does)}</small></td><td>${s.debt}</td><td>${s.risk}</td><td>${esc(MOVES[s.move].label)}</td><td>${esc(usd(s.savingMonthly))}</td></tr>`).join('')}
    </tbody></table>
    <div class="waves">${p.waves.map((w) => `<div><h3>Wave ${w.n}: ${esc(w.name)}</h3><p>${esc(w.why)}</p><p><b>${esc(w.items.join(', '))}</b></p><p>About ${w.weeks} weeks, ${esc(usd(w.oneOff))}, saves ${esc(usd(w.savingMonthly))} a month</p></div>`).join('')}</div>
    <p class="msg">AI tracks this inventory needs most: ${esc(p.tracks.slice(0, 5).map((t) => `${t.label} (${t.count})`).join(', '))}.</p>
    <p class="note">Estimates from your figures and these assumptions: ${esc(usd(rate))} a pod-week; savings by move ${esc(Object.entries(DEFAULT_ASSUMPTIONS.saving).filter(([, v]) => v > 0).map(([k, v]) => `${MOVES[k as keyof typeof MOVES].label} ${Math.round(v * 100)}%`).join(', '))}. Nothing was read from your systems.</p>
    <div class="row"><button class="btn quiet" type="button" id="scan-report">Download the report</button><button class="btn quiet" type="button" id="scan-csv-out">Download the scores (CSV)</button><a class="btn primary" href="/appointments/book">Talk it through on a free call</a></div>`;
  $('scan-report').addEventListener('click', () => lastScan && download('sixxab-modernization-scan.txt', reportText(lastScan, $<HTMLInputElement>('scan-client').value.trim() || 'your business'), 'text/plain'));
  $('scan-csv-out').addEventListener('click', () => {
    if (!lastScan) return;
    const q = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = lastScan.scored.map((s) => [s.name, s.kind, s.tech, s.debt, s.risk, MOVES[s.move].label, s.effortWeeks, s.monthlyCost, s.savingMonthly, s.tracks.join(' | ')].map(q).join(','));
    download('sixxab-modernization-scores.csv', `name,kind,tech,debt,risk,move,effort_weeks,monthly_cost,saving_monthly,tracks\n${rows.join('\n')}\n`, 'text/csv');
  });
});

// ---------- Rewrite Studio ----------
const RW_SAMPLE = `-- Old scheduling database (SQL Server 2012) and the stored procedure the office uses every morning
CREATE TABLE Crews (CrewId INT PRIMARY KEY, Name VARCHAR(50), Area VARCHAR(20), Active BIT);
CREATE TABLE Jobs (JobId INT PRIMARY KEY, CustomerId INT, Area VARCHAR(20), JobDate DATE, Hours DECIMAL(4,1), CrewId INT NULL, Status VARCHAR(12));
CREATE PROCEDURE AssignCrews @Day DATE AS
BEGIN
  -- Give each unassigned job on @Day the active crew in the same area with the fewest hours booked that day.
  -- A crew may not be booked over 8 hours a day. Jobs that cannot fit stay 'Waiting'.
  UPDATE j SET CrewId = c.CrewId, Status = 'Booked'
  FROM Jobs j CROSS APPLY (
    SELECT TOP 1 cr.CrewId FROM Crews cr
    WHERE cr.Active = 1 AND cr.Area = j.Area
      AND ISNULL((SELECT SUM(Hours) FROM Jobs x WHERE x.CrewId = cr.CrewId AND x.JobDate = @Day), 0) + j.Hours <= 8
    ORDER BY ISNULL((SELECT SUM(Hours) FROM Jobs x WHERE x.CrewId = cr.CrewId AND x.JobDate = @Day), 0)
  ) c
  WHERE j.JobDate = @Day AND j.CrewId IS NULL AND j.Status = 'New';
  UPDATE Jobs SET Status = 'Waiting' WHERE JobDate = @Day AND CrewId IS NULL AND Status = 'New';
END`;
const rwSource = $<HTMLTextAreaElement>('rw-source');
const rwCount = () => { $('rw-count').textContent = `${rwSource.value.length.toLocaleString('en-US')} of 14,000 characters`; };
rwSource.addEventListener('input', rwCount); rwCount();
$('rw-sample').addEventListener('click', () => {
  $<HTMLInputElement>('rw-name').value = 'Crew scheduling';
  $<HTMLInputElement>('rw-from').value = 'SQL Server 2012 stored procedure';
  $<HTMLInputElement>('rw-purpose').value = 'Assigns field crews to the day\'s jobs every morning';
  rwSource.value = RW_SAMPLE; rwCount();
});
$('rw-run').addEventListener('click', async () => {
  const out = $('rw-out'); const btn = $<HTMLButtonElement>('rw-run');
  btn.disabled = true; out.innerHTML = '<p class="msg">Drafting. This can take up to a minute.</p>';
  try {
    const res = await fetch('/api/modernize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'rewrite', name: $<HTMLInputElement>('rw-name').value, from: $<HTMLInputElement>('rw-from').value, purpose: $<HTMLInputElement>('rw-purpose').value, target: $<HTMLSelectElement>('rw-target').value, source: rwSource.value }) });
    const body = await res.json().catch(() => ({})) as { draft?: { functions: { name: string; rule: string }[]; design: string; files: { path: string; language: string; code: string }[]; migration: string[]; tests: { id: string; fn: string; given: string; when: string; then: string }[]; unknowns: string[] }; error?: string };
    if (!res.ok || !body.draft) { out.innerHTML = `<p class="msg err">${esc(body.error ?? 'The draft did not come back. Please try again.')}</p>`; return; }
    const d = body.draft;
    out.innerHTML = `
      <p class="msg"><b>Draft for engineer review.</b> It is based only on what you pasted and has not been run or tested.</p>
      <h3 style="margin-top:var(--spacing-6)">Business functions found</h3><ul>${d.functions.map((f) => `<li><b>${esc(f.name)}</b>: ${esc(f.rule)}</li>`).join('')}</ul>
      <h3 style="margin-top:var(--spacing-6)">Target design</h3><p>${esc(d.design)}</p>
      ${d.files.map((f) => `<h3 style="margin-top:var(--spacing-6)">${esc(f.path)} <span class="pillt">${esc(f.language)}</span></h3><pre class="code">${esc(f.code)}</pre>`).join('')}
      <h3 style="margin-top:var(--spacing-6)">Migration and switch-over</h3><ol>${d.migration.map((m) => `<li>${esc(m)}</li>`).join('')}</ol>
      <h3 style="margin-top:var(--spacing-6)">Side-by-side test cases</h3><table><thead><tr><th>Case</th><th>Given</th><th>When</th><th>Then</th></tr></thead><tbody>${d.tests.map((t) => `<tr><td><b>${esc(t.id)}</b><small>${esc(t.fn)}</small></td><td>${esc(t.given)}</td><td>${esc(t.when)}</td><td>${esc(t.then)}</td></tr>`).join('')}</tbody></table>
      <h3 style="margin-top:var(--spacing-6)">What an engineer must check</h3><ul>${d.unknowns.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
      <div class="row"><button class="btn quiet" type="button" id="rw-dl">Download the draft</button><button class="btn quiet" type="button" id="rw-to-lab">Send the cases to the Test Lab</button></div>`;
    $('rw-dl').addEventListener('click', () => download('sixxab-rewrite-draft.json', JSON.stringify(d, null, 2), 'application/json'));
    $('rw-to-lab').addEventListener('click', () => { showCases(d.tests.map((t) => ({ ...t, kind: 'happy' as const }))); $('t-lab').click(); });
  } catch {
    out.innerHTML = '<p class="msg err">We could not reach the Rewrite Studio. Please check your connection and try again.</p>';
  } finally { btn.disabled = false; }
});

// ---------- Test Lab ----------
let experiments: Experiment[] = DEFAULT_EXPERIMENTS.map((e) => ({ ...e, guardrails: [...e.guardrails] }));
const expLabel: Record<string, string> = { parity: 'Match at least (%)', latency: 'Slowest 5% at most (x old)', errors: 'Failures at most (%)', cost: 'Cost at most (x old)' };
const pct = (m: string) => m === 'parity' || m === 'errors';
function drawExps() {
  $('lab-exps').innerHTML = experiments.map((e, i) => `<div class="kpi"><span>${esc(e.id)} ${esc(e.name)}</span><label for="exp-${i}" style="margin-top:var(--spacing-2)">${esc(expLabel[e.metric])}</label><input id="exp-${i}" type="number" step="0.01" min="0" value="${pct(e.metric) ? Math.round(e.threshold * 1000) / 10 : e.threshold}"><label class="checks" style="font-weight:400"><input type="checkbox" id="exp-on-${i}" checked style="width:auto"> Use</label></div>`).join('');
}
drawExps();
function showCases(cases: TestCase[] | { id: string; fn: string; given: string; when: string; then: string }[]) {
  $('lab-cases-out').innerHTML = cases.length ? `<table><thead><tr><th>Case</th><th>Given</th><th>Then</th></tr></thead><tbody>${cases.map((c) => `<tr><td><b>${esc(c.id)}</b><small>${esc(c.fn)}</small></td><td>${esc(c.given)}</td><td>${esc(c.then)}</td></tr>`).join('')}</tbody></table><p class="note">Run each case on both systems and save the results with the same ids.</p>` : '';
}
$('lab-cases').addEventListener('click', () => showCases(draftCases($<HTMLTextAreaElement>('lab-fns').value.split('\n'))));
$('lab-cases-ai').addEventListener('click', async () => {
  const fns = $<HTMLTextAreaElement>('lab-fns').value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!fns.length) { $('lab-cases-out').innerHTML = '<p class="msg err">List at least one business function first.</p>'; return; }
  $('lab-cases-out').innerHTML = '<p class="msg">Drafting cases.</p>';
  try {
    const res = await fetch('/api/modernize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'cases', functions: fns }) });
    const body = await res.json().catch(() => ({})) as { tests?: TestCase[]; error?: string };
    if (!res.ok || !body.tests) { $('lab-cases-out').innerHTML = `<p class="msg err">${esc(body.error ?? 'No draft came back.')} The pattern-based draft still works.</p>`; return; }
    showCases(body.tests);
  } catch { $('lab-cases-out').innerHTML = '<p class="msg err">We could not reach the drafting service. The pattern-based draft still works.</p>'; }
});
$('lab-sample').addEventListener('click', () => { $<HTMLTextAreaElement>('lab-old').value = SAMPLE_OLD; $<HTMLTextAreaElement>('lab-new').value = SAMPLE_NEW; });
$('lab-run').addEventListener('click', () => {
  const old = parseRuns($<HTMLTextAreaElement>('lab-old').value); const neu = parseRuns($<HTMLTextAreaElement>('lab-new').value);
  const chosen = experiments.map((e, i) => {
    const v = Number($<HTMLInputElement>(`exp-${i}`).value);
    return { e: { ...e, threshold: Number.isFinite(v) ? (pct(e.metric) ? v / 100 : v) : e.threshold }, on: $<HTMLInputElement>(`exp-on-${i}`).checked };
  }).filter((x) => x.on).map((x) => x.e);
  experiments = experiments.map((e) => chosen.find((c) => c.id === e.id) ?? e);
  const ignore = $<HTMLInputElement>('lab-ignore').value.split(',').map((s) => s.trim()).filter(Boolean);
  const tolerance = Math.max(0, Number($<HTMLInputElement>('lab-tol').value) || 0);
  const r = runLab(old.runs, neu.runs, chosen, { ignore, tolerance });
  const cls = r.decision === 'go' ? 'ok' : r.decision === 'no-go' ? 'bad' : 'rag-amber';
  $('lab-out').innerHTML = `
    <p class="msg"><span class="pillt ${cls}">${esc(r.decision.toUpperCase())}</span> ${esc(r.summary)}</p>
    ${[...old.problems.map((p) => `Old: ${p}`), ...neu.problems.map((p) => `New: ${p}`)].map((p) => `<p class="msg err">${esc(p)}</p>`).join('')}
    <table style="margin-top:var(--spacing-4)"><thead><tr><th>Experiment</th><th>Result</th></tr></thead><tbody>${r.experiments.map((x) => `<tr><td><b>${esc(x.id)} ${esc(x.name)}</b></td><td><span class="${x.pass ? 'ok' : 'bad'}">${x.pass ? 'Pass' : 'Fail'}</span>: ${esc(x.reason)}</td></tr>`).join('')}</tbody></table>
    <table style="margin-top:var(--spacing-4)"><thead><tr><th>Case</th><th>Result</th></tr></thead><tbody>${r.cases.map((c) => `<tr><td>${esc(c.id)}</td><td>${c.missing ? `Ran only on the ${c.missing === 'old' ? 'new' : 'old'} system` : c.match ? '<span class="ok">Same</span>' : `<span class="bad">Differs</span> at ${esc(c.diffs.join(', '))}`}</td></tr>`).join('')}</tbody></table>
    <div class="row"><button class="btn quiet" type="button" id="lab-dl">Download the results</button></div>`;
  $('lab-dl').addEventListener('click', () => download('sixxab-test-lab-results.json', JSON.stringify({ at: new Date().toISOString(), experiments: chosen, result: r }, null, 2), 'application/json'));
});

// ---------- Project Desk ----------
const KEY = 'sixxab-modernize-projects';
const load = (): Project[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
let projects: Project[] = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(projects)); } catch { /* storage full or blocked */ } };
function drawDesk() {
  const d = today();
  const list = $('pd-list');
  if (!projects.length) { list.innerHTML = '<p class="note">No projects yet. Add one above.</p>'; return; }
  const sorted = [...projects].sort((a, b) => health(a, d).score - health(b, d).score);
  list.innerHTML = sorted.map((p) => {
    const h = health(p, d); const g = nextGate(p); const block = canPass(p);
    const passedIdx = p.gate ? GATES.findIndex((x) => x.id === p.gate) : -1;
    return `<div class="proj" data-id="${esc(p.id)}">
      <div class="row" style="margin:0;justify-content:space-between"><h3>${esc(p.name)} <small style="font-weight:400;color:var(--color-text-secondary)">for ${esc(p.client)}</small></h3><span class="pillt rag-${h.rag}">${esc(h.rag)} ${h.score}</span></div>
      <div class="gates">${GATES.map((x, i) => `<span class="${i <= passedIdx ? 'done' : ''}" title="${esc(x.name)}">${x.id} ${esc(x.name)}</span>`).join('')}</div>
      <p class="note" style="margin:0">${esc(h.reasons.join('; '))}</p>
      <div class="grid4">
        <div><label>Start</label><input type="date" data-f="start" aria-label="Start" value="${esc(p.start)}"></div>
        <div><label>Due</label><input type="date" data-f="due" aria-label="Due" value="${esc(p.due)}"></div>
        <div><label>Budget (USD)</label><input type="number" min="0" data-f="budget" aria-label="Budget (USD)" value="${p.budget}"></div>
        <div><label>Spent (USD)</label><input type="number" min="0" data-f="spent" aria-label="Spent (USD)" value="${p.spent}"></div>
        <div><label>Work done (%)</label><input type="number" min="0" max="100" data-f="done" aria-label="Work done (%)" value="${p.done}"></div>
        <div><label>Lead</label><input data-f="lead" aria-label="Lead" maxlength="60" value="${esc(p.lead)}"></div>
        <div><label>Test Lab decision</label><select data-f="lab" aria-label="Test Lab decision"><option value="">None yet</option>${['go', 'no-go', 'not enough data'].map((v) => `<option ${p.lab === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      </div>
      ${g ? `<div class="checks"><label style="font-weight:600">Next gate: ${g.id} ${esc(g.name)}</label>${g.needs.map((n, i) => `<label><input type="checkbox" data-tick="${i}" ${p.ticks[n] ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div>
      <div class="row"><button class="btn primary" type="button" data-act="pass" ${block.length ? 'disabled' : ''}>Pass ${g.id}</button><span class="note" style="margin:0">${esc(block.join('; '))}</span></div>` : '<p class="msg ok">Closed.</p>'}
      <label>RAID log (risks, assumptions, issues, dependencies)</label>
      <table><tbody>${p.raid.map((r, i) => `<tr><td>${esc(r.type)}</td><td>${esc(r.text)}</td><td>${esc(r.severity)}</td><td>${esc(r.owner || 'no owner')}</td><td><label class="checks" style="margin:0"><input type="checkbox" data-raid="${i}" ${r.open ? 'checked' : ''}> open</label></td></tr>`).join('') || '<tr><td>None yet</td></tr>'}</tbody></table>
      <div class="grid4"><div><select data-new="type" aria-label="Type"><option>risk</option><option>assumption</option><option>issue</option><option>dependency</option></select></div><div><input data-new="text" maxlength="200" placeholder="What it is" aria-label="What it is"></div><div><select data-new="severity" aria-label="Severity"><option>low</option><option selected>medium</option><option>high</option></select></div><div><input data-new="owner" maxlength="60" placeholder="Owner" aria-label="Owner"></div></div>
      <div class="row"><button class="btn quiet" type="button" data-act="raid">Add to RAID log</button><button class="btn quiet" type="button" data-act="status">Weekly status note</button><button class="btn quiet" type="button" data-act="delete">Delete project</button></div>
      <pre class="code" data-status hidden></pre>
    </div>`;
  }).join('');
}
const find = (el: Element) => { const box = el.closest('.proj') as HTMLElement | null; return box ? { box, p: projects.find((x) => x.id === box.dataset.id) } : { box: null, p: undefined }; };
$('pd-list').addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement; const { p } = find(t); if (!p) return;
  if (t.dataset.f) {
    const f = t.dataset.f as keyof Project;
    const num = ['budget', 'spent', 'done'].includes(f);
    (p as unknown as Record<string, unknown>)[f] = num ? Math.max(0, Math.min(f === 'done' ? 100 : 1e9, Number(t.value) || 0)) : f === 'lab' ? (t.value || undefined) : t.value.slice(0, 80);
  } else if (t.dataset.tick !== undefined) {
    const g = nextGate(p); if (g) p.ticks[g.needs[Number(t.dataset.tick)]] = t.checked;
  } else if (t.dataset.raid !== undefined) {
    const r = p.raid[Number(t.dataset.raid)]; if (r) r.open = t.checked;
  } else return;
  save(); drawDesk();
});
$('pd-list').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null; if (!b) return;
  const { box, p } = find(b); if (!p || !box) return;
  const act = b.dataset.act;
  if (act === 'pass') { try { projects = projects.map((x) => (x.id === p.id ? passGate(x) : x)); } catch (err) { alert(err instanceof Error ? err.message : String(err)); } }
  else if (act === 'raid') {
    const v = (k: string) => (box.querySelector(`[data-new="${k}"]`) as HTMLInputElement).value.trim();
    if (!v('text')) return;
    p.raid.push({ type: v('type') as Raid['type'], text: v('text').slice(0, 200), severity: v('severity') as Raid['severity'], owner: v('owner').slice(0, 60), open: true });
  } else if (act === 'status') {
    const pre = box.querySelector('[data-status]') as HTMLElement; pre.hidden = false; pre.textContent = weeklyStatus(p, today()); return;
  } else if (act === 'delete') { if (!confirm(`Delete ${p.name} from this browser?`)) return; projects = projects.filter((x) => x.id !== p.id); }
  save(); drawDesk();
});
$('pd-add').addEventListener('click', () => {
  projects.push(newProject($<HTMLInputElement>('pd-name').value.trim(), $<HTMLInputElement>('pd-client').value.trim(), today()));
  $<HTMLInputElement>('pd-name').value = ''; $<HTMLInputElement>('pd-client').value = '';
  save(); drawDesk();
});
$('pd-export').addEventListener('click', () => download('sixxab-projects.json', JSON.stringify(projects, null, 2), 'application/json'));
$<HTMLInputElement>('pd-import').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f || f.size > 2_000_000) return;
  try {
    const v = JSON.parse(await f.text());
    if (Array.isArray(v)) { projects = v.filter((x) => x && typeof x.id === 'string' && Array.isArray(x.raid)).slice(0, 200); save(); drawDesk(); }
  } catch { alert('That file is not a Project Desk export.'); }
});
drawDesk();
