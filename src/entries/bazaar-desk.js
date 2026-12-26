// The SIXXAB Bazaar desk (sixxab.ai/bazaar/desk): sign in, then work your own shop, wholesaler or brand desk. Records come
// from /api/bazaar. Nothing is kept in the browser. Launch checks go through the shared /api/sector.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { landed } from '../../core/bazaar.js';
import { makeWork } from './bazaar-work.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const N = (v, d = 2) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(v), cash = (v) => `₹${N(v)}`;
const day = (d) => (d ? new Date(`${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const date = (add) => { const d = new Date(Date.now() + add * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const btn = (a, id, t, cls = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}">${t}</button>`;
const opts = (a, on) => a.map((x) => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}"${String(k) === String(on) ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const field = (name, label, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const pick = (name, label, a, on) => `<label>${label}<select name="${name}">${opts(a, on)}</select></label>`;
const table = (cols, rows, empty) => (rows.length ? `<table class="stack"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${cols[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="card">${empty}</p>`);
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };
const STAGE = { open: 'Open', chosen: 'Waiting for the seller', ordered: 'Ordered', delivered: 'Received', cancelled: 'Cancelled', lost: 'Went to another seller', waiting: 'Quote sent, waiting', declined: 'You declined', closed: 'Closed' };
const tag = (s) => `<span class="tag ${s === 'chosen' ? 'r' : ['open', 'cancelled', 'lost', 'closed', 'waiting', 'declined'].includes(s) ? 'o' : ''}">${STAGE[s] ?? esc(s)}</span>`;
const what = (n) => `${esc(n.want)}, ${N(n.qty)} ${esc(n.unit)}`;
let session = null, S = null, problem = '', codeFor = '', deskId = null, busy = false, claim = true, rate = 18;
const work = makeWork({ esc, N, cash, day, date, btn, field, pick, table, units: () => S.units });

const signIn = () => `<form data-f="${codeFor ? 'code' : 'email'}" class="card" style="max-width:440px"><p style="margin:0">We email you a one-time code. No password.</p>${codeFor ? `<label>Code sent to ${esc(codeFor)}<input name="code" required inputmode="numeric" autocomplete="one-time-code"></label><button class="pri">Sign in</button>${btn('newmail', '', 'Use another email')}` : `${field('email', 'Email', 'type="email" required autocomplete="email"')}<button class="pri">Email me a code</button>`}</form>`;
const card = (n, tagName, body) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${what(n)}</h3>${tag(tagName)}</div>${body}</article>`;
const cost = (n, q) => landed(q, { qty: n.qty, claim, rate });

function shopNeed(n) {
  const live = n.quotes.map((q) => ({ ...q, cost: cost(n, q) })).sort((a, b) => a.cost - b.cost), won = n.quotes.find((q) => q.id === n.win);
  const rows = live.map((q) => [`<b>${esc(q.name)}</b><br><span class="sm mut">${esc(q.city)}${q.papers ? ', papers checked' : ''}</span>`, `<b>${cash(q.cost)}</b>`, `${cash(q.price)} + ${N(q.gst)}%`, cash(q.freight), `${N(q.days)} days`, esc(day(q.deliver_on)), n.stage === 'open' && !n.expired ? btn('choose', `${n.id}|${q.id}`, 'Choose', 'pri') : q.id === n.win ? '<span class="tag">Chosen</span>' : '']);
  const next = n.expired ? 'The date you needed it by has passed. Cancel this request and post a new one.' : { open: live.length ? '' : 'Sellers in this trade can see it. No quotes yet.', chosen: `Waiting for ${esc(won?.name ?? 'the seller')} to confirm.`, ordered: `${esc(won?.name ?? 'The seller')} confirmed. Agree delivery and payment with them directly.`, delivered: 'You received this order.', cancelled: 'You cancelled this request.' }[n.stage];
  return card(n, n.stage, `<p class="mut" style="margin:0 0 10px">Needed by ${esc(day(n.by_date))} in ${esc(n.city)}</p>${next ? `<p>${next}</p>` : ''}${rows.length ? table(['Seller', 'True cost each', 'Price', 'Freight', 'Credit', 'Delivery', ''], rows, '') : ''}<div class="row" style="margin-top:12px">${n.stage === 'ordered' ? btn('received', n.id, 'I received it', 'pri') : ''}${['open', 'chosen'].includes(n.stage) ? btn('cancel', n.id, 'Cancel request') : ''}</div>`);
}
const shopDesk = () => `<div class="two"><form data-f="need"><h2>What do you need?</h2>${field('want', 'Product and grade', 'required minlength="3" maxlength="160" placeholder="Toor dal, machine cleaned"')}<div class="pair">${field('qty', 'Quantity', 'type="number" min="0.01" step="any" required')}${pick('unit', 'Unit', S.units)}</div>${pick('grp', 'Type of trade', S.groups.map((g, i) => [i, g]), S.desk.grp)}${field('by_date', 'Needed by', `type="date" min="${date(0)}" value="${date(7)}" required`)}<button class="pri">Ask sellers to quote</button><p class="sm mut" style="margin:0">Sellers see the product, quantity, date and your town. They see your shop’s name only if you choose them. Do not type names or phone numbers here.</p></form>
<div><h2>Requests and quotes</h2><div class="pair" style="margin-bottom:18px"><label class="ck"><input type="checkbox" id="claim" ${claim ? 'checked' : ''}>I can claim GST back</label><label>What borrowing costs you, % a year<input id="rate" type="number" min="0" max="60" value="${rate}"></label></div>${S.needs.map(shopNeed).join('') || '<p class="card">No requests yet. Post the first one.</p>'}<p class="sm mut">Cheapest true cost first. Payment to SIXXAB never changes the order.</p></div></div>`;

function sellerNeed(n) {
  const q = n.quotes[0];
  const mine = q ? `<p>Your quote: <b>${cash(q.price)}</b> + ${N(q.gst)}% GST, freight ${cash(q.freight)}, ${N(q.days)} credit days, delivery ${esc(day(q.deliver_on))}.</p>` : '';
  const form = !q && n.stage === 'open' ? `<form data-f="quote" data-id="${esc(n.id)}"><div class="pair">${field('price', `Price for one ${esc(n.unit)} before GST, ₹`, 'type="number" min="0.01" step="0.01" required')}${field('gst', 'GST, %', 'type="number" min="0" max="40" step="0.01" value="5" required')}${field('freight', 'Freight for all, ₹', 'type="number" min="0" step="0.01" value="0" required')}</div><div class="pair">${field('days', 'Credit days', 'type="number" min="0" max="180" value="0" required')}${field('waste', 'Waste or damage, %', 'type="number" min="0" max="90" step="0.01" value="0" required')}${field('deliver_on', 'Delivery day', `type="date" min="${date(0)}" value="${esc(n.by_date)}" required`)}</div><button class="pri">Send quote</button></form>` : '';
  const act = n.won && n.stage === 'chosen' ? `<div class="row">${btn('confirm', n.id, 'Confirm the order', 'pri')}${btn('decline', n.id, 'Decline')}</div>` : '';
  return card(n, n.won && n.stage === 'chosen' ? 'chosen' : n.stage, `<p class="mut" style="margin:0 0 10px">${esc(n.buyer)}, ${esc(n.city)}. Needed by ${esc(day(n.by_date))}</p>${n.won && n.stage === 'chosen' ? '<p><b>This shop chose you.</b></p>' : ''}${mine}${form}${act}`);
}
const sellerDesk = () => { const act = S.needs.filter((n) => n.won && ['chosen', 'ordered'].includes(n.stage)), open = S.needs.filter((n) => n.stage === 'open' && !n.quotes.length), rest = S.needs.filter((n) => !act.includes(n) && !open.includes(n)); return `<h2>Your orders</h2>${act.map(sellerNeed).join('') || '<p class="card">No orders waiting.</p>'}<h2 style="margin-top:30px">Requests to quote</h2><p>You see your own quotes only. A sent quote cannot be changed, so check it first.</p>${open.map(sellerNeed).join('') || '<p class="card">No open requests in your trade.</p>'}${rest.length ? `<h2 style="margin-top:30px">Earlier quotes</h2>${rest.map(sellerNeed).join('')}` : ''}`; };

function adminDesk(a) {
  const names = Object.fromEntries(a.desks.map((d) => [d.id, d.name]));
  return `<section class="soft"><div class="w band"><h2>SIXXAB admin</h2>${a.desks.some((d) => d.sample && d.status === 'approved') ? '' : `<p>${btn('samples', '', 'Add five sample desks to try', 'pri')}</p>`}
<h3>Desks</h3>${table(['Name', 'Kind', 'Town', 'Trade', 'Records', 'People', ''], a.desks.map((d) => [`<b>${esc(d.name)}</b>`, esc(d.kind), esc(d.city), esc(S.groups[d.grp]), d.sample ? 'Sample' : 'Real', d.status === 'closed' ? '' : `${d.members.map((m) => `${esc(m)} ${btn('member_remove', `${d.id}|${m}`, 'Remove')}`).join('<br>') || 'Admins only'}<form class="row" data-f="member_add" data-id="${esc(d.id)}" style="margin-top:6px;display:flex"><input name="email" type="email" required aria-label="Email to add to ${esc(d.name)}" placeholder="Add an email" style="flex:1 1 150px"><button>Add</button></form>`, d.status === 'closed' ? tag('closed') : `<div class="row">${d.kind === 'shop' ? '' : `<label class="ck"><input type="checkbox" data-papers="${esc(d.id)}" ${d.papers_by ? 'checked' : ''}>Papers checked</label>`}${btn('desk_close', d.id, 'Close')}</div>`]), 'No desks yet.')}
<form data-f="desk_add" style="margin:22px 0 34px"><h3 style="margin:0">Add a desk</h3><div class="pair" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))">${pick('kind', 'Kind', [['shop', 'Shop'], ['wholesaler', 'Wholesaler or distributor'], ['brand', 'Brand or maker']])}${field('name', 'Business name', 'required minlength="2" maxlength="120"')}${field('city', 'Town', 'required minlength="2" maxlength="80"')}${field('state', 'State', 'required minlength="2" maxlength="80" value="Maharashtra"')}${pick('grp', 'Trade', S.groups.map((g, i) => [i, g]))}${field('emails', 'Sign-in emails, with commas', 'required')}${pick('sample', 'Records', [['yes', 'Sample'], ['no', 'Real (once open)']])}</div><button class="pri" style="justify-self:start">Add desk</button></form>
${a.regions.map((r) => `<h3>Launch checks for India ${r.open ? '<span class="tag">Open</span>' : '<span class="tag o">Closed</span>'}</h3><p>Real businesses can join only when all six are done and you open it.</p>${a.checks.map(([c, name]) => `<label class="ck" style="padding:8px 0"><input type="checkbox" data-check="${c}" data-region="${esc(r.region)}" ${r[c] ? 'checked' : ''}>${esc(name)}</label>`).join('')}<p style="margin-top:12px">${btn(r.open ? 'shut' : 'open', r.region, r.open ? 'Close Bazaar' : 'Open Bazaar')}</p>`).join('')}
${a.ai ? `<h3 style="margin-top:30px">AI writing this month</h3><p>${a.ai.on ? `${N(a.ai.drafts)} drafts, $${a.ai.usd.toFixed(2)} of $${a.ai.most.toFixed(2)} used. A desk can ask for 60 a month.` : 'Switched off: ANTHROPIC_API_KEY is missing, or BAZAAR_AI_MONTHLY_USD is 0.'}</p>` : ''}
<h3 style="margin-top:30px">Orders</h3>${table(['Order', 'Town', 'Needed by', 'Stage'], a.orders.map((o) => [what(o), esc(o.city), esc(day(o.by_date)), tag(o.stage)]), 'No orders yet.')}
<h3 style="margin-top:30px">Latest activity</h3>${table(['When', 'Who', 'What', 'Desk'], a.log.map((l) => [esc(new Date(l.at ?? l.created_at).toLocaleString('en-GB')), esc(l.actor), esc(cap(String(l.action).replace(/_/g, ' '))), esc([names[l.ref], l.about].filter(Boolean).join(': '))]), 'Nothing yet.')}</div></section>`;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const formKey = (f) => `${f.dataset.f} ${f.dataset.id} ${f.elements.kind?.value ?? ''}`;
/** What someone typed into a draft or record form, so a redraw caused by another button does not lose it. */
const typed = () => [...document.querySelectorAll('form[data-f=approve], form[data-f=record_save]')].flatMap((f) => [...f.elements].filter((x) => x.name && x.type !== 'hidden' && x.value !== (x.tagName === 'SELECT' ? [...x.options].find((o) => o.defaultSelected)?.value ?? x.options[0]?.value : x.defaultValue)).map((x) => [formKey(f), x.name, x.value]));
function draw() {
  const kept = typed();
  paint();
  for (const [key, name, v] of kept) { const x = [...document.querySelectorAll('form[data-f]')].find((y) => formKey(y) === key)?.elements[name]; if (x) x.value = v; }
}
function paint() {
  $('#out').hidden = !session;
  if (!session) { $('#main').innerHTML = `<section class="w band"><h1>SIXXAB Bazaar desk</h1><p>For shops, wholesalers and brands in the pilot.</p>${signIn()}</section>`; return; }
  if (problem) { $('#main').innerHTML = `<section class="w band"><h1>SIXXAB Bazaar desk</h1><p class="card">${esc(problem)}</p><p>${btn('reload', '', 'Try again')}</p></section>`; return; }
  const d = S.desk;
  $('#main').innerHTML = `<section class="w band">${S.desks.length > 1 ? `<label style="max-width:420px;margin-bottom:22px">Desk<select id="desk">${opts(S.desks.map((x) => [x.id, x.name]), d?.id)}</select></label>` : ''}${d ? `<h1 style="font-size:clamp(28px,4vw,42px)">${esc(d.name)}</h1>${d.sample ? '<p><span class="tag">Sample desk</span> For trying it out. Orders here are not real.</p>' : ''}${work.top(S)}${d.kind === 'shop' ? shopDesk() : sellerDesk()}${work.books(S)}` : `<h1>No desk yet</h1><p>${S.me.admin ? 'Add the sample desks below to start.' : 'Ask SIXXAB to add your email to a desk.'}</p>`}</section>${S.admin ? adminDesk(S.admin) : ''}`;
}
async function load() {
  problem = '';
  try { S = await api(`/api/bazaar${deskId ? `?desk=${encodeURIComponent(deskId)}` : ''}`); } catch (e) { problem = e?.message || 'That did not load.'; }
  draw();
}
async function once(f, done) {
  if (busy) return;
  busy = true;
  try { await f(); const y = scrollY; draw(); scrollTo(0, y); if (done) toast(done); } catch (e) { toast(e?.message || 'That did not work. Try again.'); } finally { busy = false; }
}
const send = (b, done) => once(async () => { S = (await api('/api/bazaar', { method: 'POST', body: JSON.stringify({ desk: S.desk?.id, ...b }) })).state; if (b.action === 'record_save') work.saved(); }, done);
const launch = (b, done) => once(async () => { await api('/api/sector', { method: 'POST', body: JSON.stringify({ action: 'checks', s: 'bazaar', ...b }) }); S = await api(`/api/bazaar${S.desk ? `?desk=${encodeURIComponent(S.desk.id)}` : ''}`); }, done);
const sure = (t, yes) => { $('#dlg').innerHTML = `<p>${esc(t)}</p><div class="row"><button type="button" class="pri" id="yes">Yes</button><button type="button" id="no">No</button></div>`; $('#dlg').showModal(); $('#yes').onclick = () => { $('#dlg').close(); yes(); }; $('#no').onclick = () => $('#dlg').close(); };
const CLICK = {
  newmail: () => { codeFor = ''; draw(); }, reload: load, out: async () => { await signOut(); session = null; S = null; draw(); },
  choose: (v) => { const [id, quote] = v.split('|'), n = S.needs.find((x) => x.id === id), q = n.quotes.find((x) => x.id === quote); sure(`Choose ${q.name} at ${cash(q.price)} a unit? They will see your shop’s name and must confirm.`, () => send({ action: 'choose', id, quote }, 'Chosen. The seller must now confirm.')); },
  received: (id) => send({ action: 'received', id }, 'Marked as received'), cancel: (id) => sure('Cancel this request?', () => send({ action: 'cancel', id }, 'Cancelled')),
  confirm: (id) => sure('Confirm this order at the price you quoted? It cannot be undone here.', () => send({ action: 'confirm', id }, 'Confirmed')), decline: (id) => sure('Decline this order? You cannot quote on it again.', () => send({ action: 'decline', id }, 'Declined')),
  samples: () => send({ action: 'samples' }, 'Sample desks added'), desk_close: (id) => sure('Close this desk? Its people lose access and its open requests are cancelled. This cannot be undone.', () => send({ action: 'desk_close', id }, 'Closed')),
  member_remove: (v) => { const [id, email] = v.split('|'); sure(`Remove ${email} from this desk?`, () => send({ action: 'member_remove', id, email }, 'Removed')); },
  open: (region) => sure('Open Bazaar to real businesses in India?', () => launch({ region, open: true }, 'Bazaar is open')), shut: (region) => launch({ region, open: false }, 'Closed'),
};
Object.assign(CLICK, work.clicks({ state: () => S, draw, send, sure, toast }));
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && Object.hasOwn(CLICK, b.dataset.a)) CLICK[b.dataset.a](b.dataset.id); });
document.addEventListener('change', async (e) => {
  const t = e.target;
  work.changed(t);
  if (t.id === 'desk') { deskId = t.value; return load(); }
  if (t.id === 'claim') { claim = t.checked; return draw(); }
  if (t.id === 'rate') { rate = Math.min(60, Math.max(0, +t.value || 0)); return draw(); }
  if (t.dataset.papers) { await send({ action: 'papers', id: t.dataset.papers, on: t.checked }); return draw(); }
  if (t.dataset.check) { await launch({ region: t.dataset.region, checks: { [t.dataset.check]: t.checked } }); return draw(); }
});
const DONE = { need: 'Posted. Sellers in this trade can now quote.', quote: 'Quote sent', desk_add: 'Desk added', member_add: 'Added', approve: 'Approved', record_save: 'Saved' };
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, k = f.dataset.f, d = Object.fromEntries(new FormData(f));
  try {
    if (k === 'email') { if (!isEmail(d.email)) return toast('Check the email address'); await sendEmailCode(d.email); codeFor = d.email; return draw(); }
    if (k === 'code') { session = await verifyEmailCode(codeFor, d.code); codeFor = ''; return load(); }
  } catch (x) { return toast(x?.message || 'That did not work. Try again.'); }
  if (Object.hasOwn(DONE, k)) return send({ action: k, id: f.dataset.id, ...d, ...(k === 'desk_add' ? { sample: d.sample !== 'no' } : {}) }, DONE[k]);
});
session = (await sessionFromRedirect().catch(() => null)) ?? (await getSession().catch(() => null));
if (session) await load(); else draw();
