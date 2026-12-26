// The SIXXAB Finserv adviser desk (sixxab.ai/finserv/desk): sign in, then answer requests, chase papers and remind people of
// renewals. Records come from /api/finserv. A name and phone are fetched one at a time, shown until the next click, never kept.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let session = null, S = null, problem = '', codeFor = '', deskId = null, shown = null, busy = false;
const btn = (a, id, t, cls = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}">${t}</button>`;
const opts = (a) => a.map((x) => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}">${esc(t)}</option>`; }).join('');
const table = (cols, rows, empty) => rows.length ? `<table class="stack"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${cols[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="card">${empty}</p>`;
const field = (name, label, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };
const STAGE = { new: 'Waiting for a reply', replied: 'Reply approved', passed: 'With the bank or insurer', done: 'Finished', withdrawn: 'Withdrawn', due: 'Not reminded yet', reminded: 'Reminder approved', renewed: 'Renewed', lapsed: 'Not renewed', closed: 'Closed' };
const tag = (s, urgent) => `<span class="tag ${urgent ? 'r' : ['withdrawn', 'closed', 'done', 'due', 'renewed', 'lapsed'].includes(s) ? 'o' : ''}">${STAGE[s] ?? esc(s)}</span>`;
const when = (t) => esc(new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
const inDays = (n) => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'today' : `in ${n} day${n === 1 ? '' : 's'}`);

const signIn = () => `<form data-f="${codeFor ? 'code' : 'email'}" class="card f" style="max-width:440px"><p>We email you a one-time code. No password.</p>${codeFor ? `<label>Code sent to ${esc(codeFor)}<input name="code" required inputmode="numeric" autocomplete="one-time-code"></label><button class="pri">Sign in</button>${btn('newmail', '', 'Use another email')}` : `${field('email', 'Email', 'type="email" required autocomplete="email"')}<button class="pri">Email me a code</button>`}</form>`;

const person = (r) => `${shown?.id === r.id ? `<p><b>${esc(shown.name)}</b>, ${esc(shown.phone)}</p>` : ''}`;
const personButtons = (r, list, more = '') => `<div class="row" style="margin-top:12px">${shown?.id === r.id ? '' : btn('contact', `${list}|${r.id}`, 'Show name and phone')}${more}${btn('erase', `${list}|${r.id}`, 'Erase this person')}</div>`;
/** A saved message to read and approve, or the approved one. */
const message = (r, form, label) => `<form class="f" data-f="${form}" data-id="${esc(r.id)}"><label>${label}<textarea name="text" rows="4" maxlength="1500"${S.desk.sample ? ' readonly' : ''}>${esc(r.draft)}</textarea></label><div class="row"><button class="pri">Approve this message</button></div></form>`;
const approved = (r) => `<pre>${esc(r.draft)}</pre><p class="sm mut">Approved by ${esc(r.approved_by)}. Nothing is sent from here yet: call or message the person yourself.</p>`;

function request(r) {
  const left = r.papers.filter((p) => !p.ready).length, live = ['new', 'replied', 'passed'].includes(r.stage);
  return `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(r.need)}</h3>${tag(r.stage, r.stage === 'new')}</div><p class="mut">${r.stage === 'withdrawn' ? 'Name, phone, message and checklist erased.' : `${esc(r.city)}, ${esc(r.lang)}, asked ${when(r.created_at)}`}</p>${person(r)}
${r.stage === 'new' ? (r.draft ? message(r, 'reply', 'Reply to read and approve') : btn('draft', r.id, 'Write a first reply', 'pri')) : r.draft ? approved(r) : ''}
${live && r.papers.length ? `<details style="margin-top:12px"${r.stage === 'replied' ? ' open' : ''}><summary style="cursor:pointer;font-weight:600;padding:8px 0">Papers: ${left ? `${left} of ${r.papers.length} still needed` : 'all ready'}</summary><div class="grid" style="gap:4px 18px">${r.papers.map((p) => `<label class="ck" style="padding:8px 0"><input type="checkbox" data-paper="${esc(p.id)}"${p.ready ? ' checked' : ''}> ${esc(p.item)}</label>`).join('')}</div><p class="sm mut">Tick when the person says it is ready. They give the papers to the bank or insurer, never to us.</p></details>` : ''}
${r.passed_to ? `<p style="margin-top:12px">The person agreed to <b>${esc(r.passed_to)}</b>.</p>` : ''}
${r.stage === 'replied' ? `<form class="f" data-f="pass" data-id="${esc(r.id)}" style="margin-top:12px">${field('to', 'Bank or insurer the person chose', 'required minlength="2" maxlength="120"')}<label class="ck"><input type="checkbox" name="agreed" required> I asked, and they agreed that this one may see their request.</label><div class="row"><button class="pri">Mark as passed on</button></div></form>` : ''}
${r.stage === 'withdrawn' ? '' : personButtons(r, 'requests', ['replied', 'passed'].includes(r.stage) ? btn('done', r.id, 'Finished') : '')}</article>`;
}
const renewal = (r) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(r.policy)}, ${inDays(r.days)}</h3>${tag(r.stage, r.stage === 'due' && r.days <= 7)}</div><p class="mut">Renews ${esc(String(r.due).slice(0, 10).split('-').reverse().join('/'))}, ${esc(r.lang)}</p>${person(r)}
${r.stage === 'due' ? (r.draft ? message(r, 'remind', 'Reminder to read and approve') : btn('draft_reminder', r.id, 'Write a reminder', 'pri')) : approved(r)}${personButtons(r, 'renewals', btn('renewed', r.id, 'Renewed') + btn('lapsed', r.id, 'Not renewed'))}</article>`;

const settled = (r) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(r.policy)}</h3>${tag(r.stage)}</div><p class="mut">Renewal date ${esc(String(r.due).slice(0, 10).split('-').reverse().join('/'))}, ${esc(r.lang)}</p>${person(r)}${personButtons(r, 'renewals')}</article>`;

const desk = () => {
  const R = S.requests, wait = R.filter((r) => r.stage === 'new'), work = R.filter((r) => ['replied', 'passed'].includes(r.stage)), old = R.filter((r) => ['done', 'withdrawn'].includes(r.stage)), add = 'class="card grid" style="align-items:end;margin-bottom:16px"';
  return `<div class="kpi">${[[wait.length, 'waiting for a reply'], [work.filter((r) => r.papers.some((p) => !p.ready)).length, 'missing papers'], [S.renewals.filter((r) => r.days <= 30).length, 'renewals in 30 days'], [work.filter((r) => r.stage === 'passed').length, 'with a bank or insurer']].map(([n, l]) => `<div><b>${n}</b>${l}</div>`).join('')}</div>
<h2>Waiting for a reply</h2>${S.desk.sample ? `<form data-f="sample_request" ${add}><label>Need<select name="need">${opts(S.needs)}</select></label><label>Language<select name="lang">${opts(S.langs)}</select></label><button class="pri">Add a sample request</button></form>` : ''}${wait.map(request).join('') || '<p class="card">No one is waiting.</p>'}
<h2 class="gap">In progress</h2>${work.map(request).join('') || '<p class="card">Nothing in progress.</p>'}
${S.policies.length ? `<h2 class="gap">Insurance renewals</h2>${S.desk.sample ? `<form data-f="sample_renewal" ${add}><label>Policy<select name="policy">${opts(S.policies)}</select></label><label>Language<select name="lang">${opts(S.langs)}</select></label>${field('days', 'Days until renewal', 'type="number" min="0" max="366" value="14" required')}<button class="pri">Add a sample renewal</button></form>` : ''}${S.renewals.map(renewal).join('') || '<p class="card">No renewals coming up.</p>'}` : '<h2 class="gap">Insurance</h2><p class="card">This desk has no IRDAI registration number, so insurance requests and renewals are off.</p>'}
${old.length || S.settled.length ? `<h2 class="gap">Closed</h2>${old.map(request).join('')}${S.settled.map(settled).join('')}` : ''}`;
};

const admin = (a) => {
  const D = Object.fromEntries(a.desks.map((d) => [d.id, d.name])), g = a.countries[0] ?? {};
  return `<section style="background:var(--soft)"><div class="w band"><h2>SIXXAB admin</h2>${a.desks.length ? '' : `<p>${btn('samples', '', 'Add two sample desks to try', 'pri')}</p>`}
<h3>Desks</h3>${table(['Name', 'Allowed work', 'Records', 'People', ''], a.desks.map((d) => [`${esc(d.name)}<br><span class="mut sm">${esc(d.city)}</span>`, [d.loan_ref && `Loans: ${esc(d.loan_ref)}`, d.irdai_reg && `Insurance: ${esc(d.irdai_reg)}`].filter(Boolean).join('<br>'), d.sample ? 'Sample' : 'Real', `${d.members.map((m) => `${esc(m)} ${btn('member_remove', `${d.id}|${m}`, 'Remove')}`).join('<br>') || 'Admins only'}<form class="row" data-f="member_add" data-id="${esc(d.id)}" style="margin-top:6px"><input name="email" type="email" required aria-label="Email to add to ${esc(d.name)}" placeholder="Add an email" style="flex:1 1 150px"><button>Add</button></form>`, d.status === 'approved' ? btn('desk_close', d.id, 'Close') : tag(d.status)]), 'No desks yet.')}
<form class="grid" data-f="desk_add" style="align-items:end;margin:18px 0 30px">${field('name', 'Adviser or firm', 'required minlength="2" maxlength="120"')}${field('city', 'Town', 'required minlength="2" maxlength="80"')}${field('loan_ref', 'Their lender agreement, if any', 'maxlength="80"')}${field('irdai_reg', 'Their IRDAI registration, if any', 'maxlength="80"')}${field('emails', 'Sign-in emails, with commas', 'required')}<label>Records<select name="sample">${opts([['yes', 'Sample'], ['no', 'Real (after launch checks)']])}</select></label><button class="pri">Add desk</button></form>
<h3>Launch checks for India</h3><p>${g.open ? '<span class="tag">Open</span>' : '<span class="tag o">Closed</span>'} Opens only when all six are done. Taking one back closes it.</p><div class="f">${a.checks.map(([k, l]) => `<label class="ck"><input type="checkbox" data-check="${k}"${g[k] ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div><p style="margin-top:12px">${g.open ? btn('close', '', 'Close') : btn('open', '', 'Open')}</p>
<h3 style="margin-top:30px">Latest activity</h3>${table(['When', 'Who', 'What', 'Desk'], a.log.map((l) => [when(l.at), esc(l.actor), esc(l.action.replace(/_/g, ' ')), esc(D[l.desk_id] ?? '')]), 'Nothing yet.')}</div></section>`;
};

function draw() {
  $('#out').hidden = !session;
  if (!session) { $('#main').innerHTML = `<section class="w band"><h1>Adviser desk</h1><p>For the loan and insurance advisers in our pilot.</p>${signIn()}</section>`; return; }
  if (problem) { $('#main').innerHTML = `<section class="w band"><h1>Adviser desk</h1><p class="card">${esc(problem)}</p><p>${btn('reload', '', 'Try again')}</p></section>`; return; }
  const d = S.desk;
  $('#main').innerHTML = `<section class="w band">${S.desks.length > 1 ? `<label style="max-width:420px;margin-bottom:22px">Desk<select id="desk">${S.desks.map((x) => `<option value="${esc(x.id)}"${x.id === d?.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}${d ? `<h1 style="font-size:clamp(28px,4vw,40px)">${esc(d.name)}</h1>${d.sample ? '<p><span class="tag">Sample records</span> Names and phones here are made up. Please do not type a real person’s details anywhere.</p>' : ''}${desk()}` : `<h1>No desk yet</h1><p>${S.me.admin ? 'Add sample desks below to start.' : 'Ask SIXXAB to add your email to a desk.'}</p>`}</section>${S.admin ? admin(S.admin) : ''}`;
}
async function load() {
  shown = null; problem = '';
  try { S = await api(`/api/finserv${deskId ? `?desk=${encodeURIComponent(deskId)}` : ''}`); } catch (e) { problem = e?.message || 'That did not load.'; }
  draw();
}
async function send(b, done) {
  if (busy) return null;
  busy = true; shown = null;
  try { const r = await api('/api/finserv', { method: 'POST', body: JSON.stringify({ desk: S.desk?.id, ...b }) }); S = r.state; if (r.contact) shown = { id: b.id, ...r.contact }; const y = scrollY; draw(); scrollTo(0, y); if (done) toast(done); return r; }
  catch (e) { toast(e?.message || 'That did not work. Try again.'); return null; } finally { busy = false; }
}
const ask = (t, yes) => { $('#dlg').innerHTML = `<p>${esc(t)}</p><div class="row"><button type="button" class="pri" id="yes">Yes</button><button type="button" id="no">No</button></div>`; $('#dlg').showModal(); $('#yes').onclick = () => { $('#dlg').close(); yes(); }; $('#no').onclick = () => $('#dlg').close(); };
const split = (v) => { const i = v.indexOf('|'); return [v.slice(0, i), v.slice(i + 1)]; };
const CLICK = {
  newmail: () => { codeFor = ''; draw(); }, reload: load, out: async () => { await signOut(); session = null; S = null; shown = null; draw(); },
  draft: (id) => send({ action: 'draft', id }), draft_reminder: (id) => send({ action: 'draft_reminder', id }), done: (id) => send({ action: 'done', id }, 'Finished'),
  contact: (v) => { const [list, id] = split(v); send({ action: 'contact', list, id }); },
  erase: (v) => { const [list, id] = split(v); ask('Erase this person’s name, phone and messages? This cannot be undone.', () => send({ action: 'erase', list, id }, 'Erased')); },
  renewed: (id) => send({ action: 'renewal_end', id, renewed: true }, 'Marked as renewed'), lapsed: (id) => ask('Mark this policy as not renewed?', () => send({ action: 'renewal_end', id, renewed: false }, 'Marked as not renewed')),
  samples: () => send({ action: 'samples' }, 'Sample desks added'),
  desk_close: (id) => ask('Close this desk? Its staff lose access and the details of everyone on it are erased for good.', () => send({ action: 'desk_close', id }, 'Closed')),
  member_remove: (v) => { const [id, email] = split(v); ask(`Remove ${email} from this desk?`, () => send({ action: 'member_remove', id, email }, 'Removed')); },
  open: () => ask('Open India for real people and advisers?', () => send({ action: 'open', on: true }, 'Open')), close: () => send({ action: 'open', on: false }, 'Closed'),
};
const SAID = { member_add: 'Added', desk_add: 'Desk added', pass: 'Marked. Now send it to them yourself.' };
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) CLICK[b.dataset.a]?.(b.dataset.id); });
document.addEventListener('change', (e) => {
  const t = e.target, redo = (r) => { if (!r) draw(); }; // a refused tick goes back to what the server holds
  if (t.id === 'desk') { deskId = t.value; load(); }
  if (t.dataset.check) send({ action: 'check', check: t.dataset.check, on: t.checked }).then(redo);
  if (t.dataset.paper) send({ action: 'paper', id: t.dataset.paper, ready: t.checked }).then(redo);
});
/** Approving saves the edited words first, then approves exactly those. */
async function approve(f, list, draft, action, done) {
  const id = f.dataset.id, words = f.text.value.trim(), was = S[list].find((r) => r.id === id)?.draft;
  if (!S.desk.sample && words !== was && !(await send({ action: draft, id, text: words }))) return;
  await send({ action, id, text: words }, done);
}
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, k = f.dataset.f, d = Object.fromEntries(new FormData(f));
  try {
    if (k === 'email') { if (!isEmail(d.email)) return toast('Check the email address'); await sendEmailCode(d.email); codeFor = d.email; return draw(); }
    if (k === 'code') { session = await verifyEmailCode(codeFor, d.code); codeFor = ''; return load(); }
  } catch (x) { return toast(x?.message || 'That did not work. Try again.'); }
  if (k === 'reply') return approve(f, 'requests', 'draft', 'approve_reply', 'Approved. Now contact the person yourself.');
  if (k === 'remind') return approve(f, 'renewals', 'draft_reminder', 'approve_reminder', 'Approved. Now contact the person yourself.');
  if (k === 'desk_add') return send({ action: k, ...d, sample: d.sample !== 'no' }, SAID[k]);
  if (k === 'pass') return send({ action: k, id: f.dataset.id, to: d.to, agreed: d.agreed === 'on' }, SAID[k]);
  return send({ action: k, id: f.dataset.id, ...d }, SAID[k]);
});
session = (await sessionFromRedirect().catch(() => null)) ?? (await getSession().catch(() => null));
if (session) await load(); else draw();
