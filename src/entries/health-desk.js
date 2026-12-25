// The SIXXAB Health desk (sixxab.ai/health/desk): sign in, then work your own clinic or supplier desk. Records come from
// /api/care. A person's name and phone are fetched one at a time, shown until the next click, and never kept in the browser.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { CATS } from '../../content/health/sample.js';
import { COUNTRIES, checkAd } from '../../core/health.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let session = null, S = null, problem = '', codeFor = '', deskId = null, shown = null, busy = false;
const cur = () => COUNTRIES.find((c) => c.id === S.desk?.country) ?? COUNTRIES[0];
const money = (v) => cur().cur + new Intl.NumberFormat(cur().loc, { maximumFractionDigits: 2 }).format(v);
const btn = (a, id, t, cls = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}">${t}</button>`;
const opts = (a) => a.map((x) => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}">${esc(t)}</option>`; }).join('');
const table = (cols, rows, empty) => rows.length ? `<table class="stack"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${cols[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="card">${empty}</p>`;
const field = (name, label, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };
const STAGE = { new: 'Waiting for a reply', replied: 'Reply approved', booked: 'Booked', withdrawn: 'Withdrawn', open: 'Open', ordered: 'Ordered', invoiced: 'Fee invoiced', closed: 'Closed', waiting: 'Waiting for you', approved: 'Approved', back: 'Sent back' };
const tag = (s) => `<span class="tag ${['new', 'waiting'].includes(s) ? 'r' : ['withdrawn', 'closed', 'back', 'open'].includes(s) ? 'o' : ''}">${STAGE[s] ?? esc(s)}</span>`;

const signIn = () => `<form data-f="${codeFor ? 'code' : 'email'}" class="card f" style="max-width:440px"><p>We email you a one-time code. No password.</p>${codeFor ? `<label>Code sent to ${esc(codeFor)}<input name="code" required inputmode="numeric" autocomplete="one-time-code"></label><button class="pri">Sign in</button>${btn('newmail', '', 'Use another email')}` : `${field('email', 'Email', 'type="email" required autocomplete="email"')}<button class="pri">Email me a code</button>`}</form>`;

const request = (r) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(r.need)}</h3>${tag(r.stage)}</div><p class="mut">${esc(r.city)}, ${esc(r.lang)}, asked ${esc(new Date(r.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</p>
${shown?.id === r.id ? `<p><b>${esc(shown.name)}</b>, ${esc(shown.phone)}</p>` : ''}
${r.stage === 'new' ? (r.draft ? `<form class="f" data-f="reply" data-id="${esc(r.id)}"><label>Reply to read and approve<textarea name="text" rows="4" maxlength="1500"${S.desk.sample ? ' readonly' : ''}>${esc(r.draft)}</textarea></label><div class="row"><button class="pri">Approve this reply</button></div></form>` : btn('draft', r.id, 'Write a first reply', 'pri')) : r.draft ? `<pre>${esc(r.draft)}</pre><p class="sm mut">Approved by ${esc(r.approved_by)}. Nothing is sent from here yet: call or message the person yourself.</p>` : ''}
${r.stage === 'withdrawn' ? '<p>Name, phone and reply erased.</p>' : `<div class="row" style="margin-top:12px">${shown?.id === r.id ? '' : btn('contact', r.id, 'Show name and phone')}${r.stage === 'replied' ? btn('booked', r.id, 'Mark booked') : ''}${btn('erase', r.id, 'Erase this person')}</div>`}</article>`;

const hospital = () => `<h2>Enquiries</h2>${S.desk.sample ? `<form class="card grid" data-f="sample_request" style="align-items:end;margin-bottom:16px"><label>Service<select name="need">${opts(S.needs)}</select></label><label>Language<select name="lang">${opts(S.langs)}</select></label><button class="pri">Add a sample enquiry</button></form>` : ''}${S.requests.map(request).join('') || '<p class="card">No enquiries yet.</p>'}
<h2 style="margin-top:34px">Supplies</h2><form class="card grid" data-f="rfq" style="align-items:end;margin-bottom:16px">${field('what', 'What do you need?', 'required minlength="4" maxlength="200" placeholder="Such as 2 syringe pumps"')}<label>Category<select name="cat">${opts(CATS.map((c, i) => [i, c]))}</select></label><button class="pri">Ask for quotes</button></form>
${S.rfqs.map((r) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(r.what)}</h3>${tag(r.stage)}</div><p class="mut">${esc(CATS[r.cat] ?? '')}. The supplier you choose pays SIXXAB ${r.pct}% of the price before tax${r.fee == null ? '' : `: ${money(r.fee)}`}.</p>${table(['Supplier', 'Before tax', 'With tax', 'Warranty', 'Delivery', ''], r.quotes.map((q) => [esc(q.supplier), money(q.price), money(q.price * (1 + q.tax / 100)), `${esc(q.warranty)} yr`, `${esc(q.days)} days`, r.stage === 'open' ? btn('order', `${r.id}|${q.id}`, 'Choose') : r.win === q.id ? '<span class="tag">Chosen</span>' : '']), 'No quotes yet.')}</article>`).join('') || '<p class="card">No supply requests yet.</p>'}
<h2 style="margin-top:34px">Posts</h2><form class="card f" data-f="post" style="margin-bottom:16px">${field('title', 'Title', 'required minlength="2" maxlength="120"')}<label>Text<textarea name="text" rows="4" required minlength="5" maxlength="3000"></textarea></label>${field('reg', 'Doctor’s registration number, if a doctor is named', 'maxlength="60"')}<div id="ad" aria-live="polite"></div><button class="pri">Save for approval</button></form>
${S.posts.map((p) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(p.title)}</h3>${tag(p.status)}</div><pre>${esc(p.text)}</pre>${issues(p.issues)}${p.status === 'waiting' ? `<div class="row"><button type="button" class="pri" data-a="approve_post" data-id="${esc(p.id)}"${p.issues.length ? ' disabled' : ''}>Approve</button>${btn('back_post', p.id, 'Send back')}</div>` : ''}</article>`).join('') || '<p class="card">No posts yet.</p>'}`;
const issues = (a) => a.length ? `<ul>${a.map((x) => `<li><b>${esc(x.word)}</b>: ${esc(x.say)}</li>`).join('')}</ul>` : '';

const supplier = () => `<h2>Requests from hospitals</h2><p>You see your own quotes only. The hospital’s name appears when you win.</p>${S.rfqs.map((r) => { const q = r.quotes[0]; return `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(r.what)}</h3>${r.lost ? '<span class="tag o">Another supplier was chosen</span>' : tag(r.stage)}</div><p class="mut">${esc(r.buyer)}, ${esc(r.city)}. ${esc(CATS[r.cat] ?? '')}. If you win, SIXXAB’s fee is ${r.pct}% of the price before tax${r.fee == null ? '' : `: ${money(r.fee)}`}.</p>${q ? `<p>Your quote: <b>${money(q.price)}</b> before tax, warranty ${esc(q.warranty)} yr, ${esc(q.days)} days.</p>` : r.stage === 'open' ? `<form class="grid" data-f="quote" data-id="${esc(r.id)}" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));align-items:end">${field('price', `Price before tax, ${cur().cur}`, 'type="number" min="1" step="0.01" required')}${field('tax', 'Tax, %', 'type="number" min="0" max="40" step="0.01" value="5" required')}${field('warranty', 'Warranty, years', 'type="number" min="0" max="15" value="1" required')}${field('days', 'Delivery, days', 'type="number" min="1" max="365" value="10" required')}<button class="pri">Send quote</button></form>` : ''}</article>`; }).join('') || '<p class="card">No open requests.</p>'}`;

const admin = (a) => { const D = Object.fromEntries(a.desks.map((d) => [d.id, d.name])); return `<section style="background:var(--soft)"><div class="w band"><h2>SIXXAB admin</h2>${a.desks.length ? '' : `<p>${btn('samples', '', 'Add four sample desks to try', 'pri')}</p>`}
<h3>Desks</h3>${table(['Name', 'Kind', 'Town', 'Records', 'People', ''], a.desks.map((d) => [esc(d.name), esc(d.kind), esc(d.city), d.sample ? 'Sample' : 'Real', `${d.members.map((m) => `${esc(m)} ${btn('member_remove', `${d.id}|${m}`, 'Remove')}`).join('<br>') || 'Admins only'}<form class="row" data-f="member_add" data-id="${esc(d.id)}" style="margin-top:6px"><input name="email" type="email" required aria-label="Email to add to ${esc(d.name)}" placeholder="Add an email" style="flex:1 1 150px"><button>Add</button></form>`, d.status === 'approved' ? btn('desk_close', d.id, 'Close') : tag(d.status)]), 'No desks yet.')}
<form class="grid" data-f="desk_add" style="align-items:end;margin:18px 0 30px"><label>Kind<select name="kind">${opts([['hospital', 'Hospital or lab'], ['supplier', 'Supplier']])}</select></label>${field('name', 'Name', 'required minlength="2" maxlength="120"')}${field('city', 'Town', 'required minlength="2" maxlength="80"')}<label>Country<select name="country">${opts(COUNTRIES.map((c) => [c.id, c.n]))}</select></label>${field('emails', 'Sign-in emails, with commas', 'required')}<label>Records<select name="sample">${opts([['yes', 'Sample'], ['no', 'Real (open countries only)']])}</select></label><button class="pri">Add desk</button></form>
<h3>Launch checks</h3><p>A country opens only when all six are done. Taking one back closes it.</p><div class="scroll"><table style="min-width:880px"><thead><tr><th>Country</th>${a.checks.map(([, l]) => `<th>${esc(l)}</th>`).join('')}<th></th></tr></thead><tbody>${COUNTRIES.map((c) => { const g = a.countries.find((x) => x.id === c.id) ?? {}; return `<tr><td><b>${esc(c.n)}</b><br>${g.open ? '<span class="tag">Open</span>' : '<span class="tag o">Closed</span>'}</td>${a.checks.map(([k, l]) => `<td><input type="checkbox" style="width:24px;min-height:24px" aria-label="${esc(c.n)}: ${esc(l)}" data-check="${k}" data-c="${c.id}"${g[k] ? ' checked' : ''}></td>`).join('')}<td>${btn(g.open ? 'close' : 'open', c.id, g.open ? 'Close' : 'Open')}</td></tr>`; }).join('')}</tbody></table></div>
<h3 style="margin-top:30px">Orders</h3>${table(['Order', 'Fee', ''], a.orders.map((o) => [esc(o.what), String(o.fee), o.stage === 'ordered' ? btn('invoice', o.id, 'Mark invoiced') : tag(o.stage)]), 'No orders yet.')}
<h3 style="margin-top:30px">Latest activity</h3>${table(['When', 'Who', 'What', 'Desk'], a.log.map((l) => [esc(new Date(l.at).toLocaleString('en-GB')), esc(l.actor), esc(l.action.replace(/_/g, ' ')), esc(D[l.desk_id] ?? '')]), 'Nothing yet.')}</div></section>`; };

function draw() {
  $('#out').hidden = !session;
  if (!session) { $('#main').innerHTML = `<section class="w band"><h1>SIXXAB Health desk</h1><p>For clinics, laboratories and suppliers in the pilot.</p>${signIn()}</section>`; return; }
  if (problem) { $('#main').innerHTML = `<section class="w band"><h1>SIXXAB Health desk</h1><p class="card">${esc(problem)}</p><p>${btn('reload', '', 'Try again')}</p></section>`; return; }
  const d = S.desk;
  $('#main').innerHTML = `<section class="w band">${S.desks.length > 1 ? `<label style="max-width:420px;margin-bottom:22px">Desk<select id="desk">${S.desks.map((x) => `<option value="${esc(x.id)}"${x.id === d?.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}${d ? `<h1 style="font-size:clamp(28px,4vw,40px)">${esc(d.name)}</h1><p>${d.sample ? '<span class="tag">Sample records</span> Names and phones here are made up. Please do not type a real person’s details anywhere.' : `${esc(cur().sos)}.`}</p>${d.kind === 'hospital' ? hospital() : supplier()}` : `<h1>No desk yet</h1><p>${S.me.admin ? 'Add sample desks below to start.' : 'Ask SIXXAB to add your email to a desk.'}</p>`}</section>${S.admin ? admin(S.admin) : ''}`;
}
async function load() {
  shown = null; problem = '';
  try { S = await api(`/api/care${deskId ? `?desk=${encodeURIComponent(deskId)}` : ''}`); } catch (e) { problem = e?.message || 'That did not load.'; }
  draw();
}
async function send(b, done) {
  if (busy) return null;
  busy = true; shown = null;
  try { const r = await api('/api/care', { method: 'POST', body: JSON.stringify({ desk: S.desk?.id, ...b }) }); S = r.state; if (r.contact) shown = { id: b.id, ...r.contact }; const y = scrollY; draw(); scrollTo(0, y); if (done) toast(done); return r; }
  catch (e) { toast(e?.message || 'That did not work. Try again.'); return null; } finally { busy = false; }
}
const ask = (t, yes) => { $('#dlg').innerHTML = `<p>${esc(t)}</p><div class="row"><button type="button" class="pri" id="yes">Yes</button><button type="button" id="no">No</button></div>`; $('#dlg').showModal(); $('#yes').onclick = () => { $('#dlg').close(); yes(); }; $('#no').onclick = () => $('#dlg').close(); };
const CLICK = {
  newmail: () => { codeFor = ''; draw(); }, reload: load, out: async () => { await signOut(); session = null; S = null; shown = null; draw(); },
  draft: (id) => send({ action: 'draft', id }), contact: (id) => send({ action: 'contact', id }), booked: (id) => send({ action: 'booked', id }, 'Booked'),
  erase: (id) => ask('Erase this person’s name, phone and reply? This cannot be undone.', () => send({ action: 'erase', id }, 'Erased')),
  order: (v) => { const [id, quote] = v.split('|'); ask('Choose this quote? The other suppliers will be told another was chosen.', () => send({ action: 'order', id, quote }, 'Ordered')); },
  approve_post: (id) => send({ action: 'decide_post', id, approve: true }, 'Approved. Nothing is published from here yet.'), back_post: (id) => send({ action: 'decide_post', id, approve: false }, 'Sent back'),
  samples: () => send({ action: 'samples' }, 'Sample desks added'), invoice: (id) => send({ action: 'invoice', id }, 'Marked as invoiced'),
  desk_close: (id) => ask('Close this desk? Its staff lose access and the details of everyone who asked it for help are erased for good.', () => send({ action: 'desk_close', id }, 'Closed')),
  member_remove: (v) => { const [id, email] = v.split('|'); ask(`Remove ${email} from this desk?`, () => send({ action: 'member_remove', id, email }, 'Removed')); },
  open: (c) => ask('Open this country for real people and businesses?', () => send({ action: 'open', country: c, on: true }, 'Open')), close: (c) => send({ action: 'open', country: c, on: false }, 'Closed'),
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) CLICK[b.dataset.a]?.(b.dataset.id); });
document.addEventListener('change', (e) => { const t = e.target; if (t.id === 'desk') { deskId = t.value; load(); } if (t.dataset.check) send({ action: 'check', country: t.dataset.c, check: t.dataset.check, on: t.checked }).then((r) => { if (!r) draw(); }); });
document.addEventListener('input', (e) => { const f = e.target.closest('[data-f=post]'); if (f) $('#ad').innerHTML = f.text.value || f.title.value ? issues(checkAd(`${f.title.value}\n${f.text.value}`, { c: S.desk.country, reg: f.reg.value.trim() })) : ''; });
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, k = f.dataset.f, d = Object.fromEntries(new FormData(f));
  try {
    if (k === 'email') { if (!isEmail(d.email)) return toast('Check the email address'); await sendEmailCode(d.email); codeFor = d.email; return draw(); }
    if (k === 'code') { session = await verifyEmailCode(codeFor, d.code); codeFor = ''; return load(); }
  } catch (x) { return toast(x?.message || 'That did not work. Try again.'); }
  // Approving saves the edited words first, then approves exactly those.
  if (k === 'reply') { const id = f.dataset.id, was = S.requests.find((r) => r.id === id)?.draft; if (!S.desk.sample && d.text !== was && !(await send({ action: 'draft', id, text: d.text }))) return; return send({ action: 'approve_reply', id, text: d.text.trim() }, 'Approved. Now contact the person yourself.'); }
  if (k === 'desk_add') return send({ action: k, ...d, sample: d.sample !== 'no' }, 'Desk added');
  return send({ action: k, id: f.dataset.id, ...d }, { quote: 'Quote sent', rfq: 'Suppliers can now quote', post: 'Saved. Approve it below.', member_add: 'Added' }[k]);
});
session = (await sessionFromRedirect().catch(() => null)) ?? (await getSession().catch(() => null));
if (session) await load(); else draw();
