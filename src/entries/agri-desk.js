// The SIXXAB Agri price desk (sixxab.ai/agri/desk): sign in, compare markets after transport, save crop lots and record what a
// sale paid. Records come from /api/agri, where every check is repeated. /agri/lang.js translates the words on screen.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { GATES, PACKS, sellPlan } from '../../core/agri.js';

const $ = (q) => document.querySelector(q), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const N = (v) => new Intl.NumberFormat('en-IN').format(Math.round(v)), money = (v) => `${v < 0 ? '−' : ''}₹${N(Math.abs(v))}`;
const PILOT = ['law', 'privacy', 'grievance', 'data'], DAY = 86_400_000, SHOWN = 10, KEY = 'sixxab-agri-desk';
const recall = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
let session = null, S = null, L = null, down = '', codeFor = '', busy = false, feed = { crop: '', data: null, error: '' }, tab = 'sell';
const f = { crop: 'onion', dist: 'Sangli|Maharashtra', qty: 100, rate: 40, other: 60, max: 300, ...recall() };
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* storage can be blocked */ } };
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };
const btn = (a, id, t, cls = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}">${t}</button>`;
const opts = (a, v) => a.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const field = (id, label, attrs) => `<label>${label}<input id="${id}" ${attrs}></label>`;
const crop = (id) => L.crops.find((c) => c[0] === id), cropName = (id) => crop(id)?.[1] ?? id;
const cropOpts = (v) => opts(L.crops.map(([id, n, l]) => [id, l ? `${n} · ${l}` : n]), v);
const distOpts = (v, states = L.states) => states.map((st) => `<optgroup label="${esc(st)}">${opts(L.districts.filter((d) => L.states[d[1]] === st).map((d) => [`${d[0]}|${st}`, d[0]]), v)}</optgroup>`).join('');
const place = (n, st) => L.districts.find((d) => d[0] === n && L.states[d[1]] === st);
const day = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
const age = (iso) => { const now = new Date(), [y, m, d] = iso.split('-').map(Number); return Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / DAY)); };
const band = (body, bg = '') => `<section${bg ? ` style="background:${bg}"` : ''}><div class="w band">${body}</div></section>`;

const signIn = () => band(`<div class="two"><div><h1>Price desk for farmer groups</h1><p style="font-size:18px">Pick a crop and see which market leaves the most after transport. Save each lot, then record what the sale really paid.</p><p><b>Free.</b> We take nothing from a farmer’s payment. We do not buy, sell or tell you when to sell.</p></div>
<form class="card f" data-f="${codeFor ? 'code' : 'email'}"><h2 style="margin:0">Sign in</h2><p>We email you a one-time code. No password.</p>${codeFor ? `${field('l-code', 'Code from the email', 'required inputmode="numeric" autocomplete="one-time-code"')}<button class="pri">Sign in</button>${btn('newcode', '', 'Use another email')}` : `${field('l-email', 'Email', 'type="email" required autocomplete="email"')}<button class="pri">Email me a code</button>`}</form></div>`);

const NOTICE = 'I agree that SIXXAB keeps the group’s name, town and size, and the lots and sales I enter, to run and check this price desk. These entries stay in a log and cannot be deleted later. I will not enter any farmer’s name or phone number.';
const join = () => { const g = S.group;
  if (g?.status === 'pending') return band(`<h1>Thank you. We are checking your group.</h1><p><b translate="no">${esc(g.name)}</b>, <span translate="no">${esc(g.town)}</span></p><p><span>Your group code is</span> <b translate="no">${esc(g.code)}</b></p><p>We will ask you for this code before we approve the group. Prices open here once SIXXAB approves it.</p>`);
  if (g?.status === 'approved') return band(`<h1>The price desk is closed for now</h1><p>Your group is approved, but the desk is not open in your state today. Your records are safe.</p>`);
  if (!S.open.length) return band(`<h1>Not open yet</h1><p>We are finishing the legal and privacy checks. Please come back soon.</p>`);
  return band(`<div class="two"><div><h1>Add your farmer group</h1><p>One person signs in for the group. We check each group before prices open.</p>${g ? '<p class="card">Your last request was not approved. You can send it again with corrected details.</p>' : ''}</div><form class="card f" data-f="group">${field('g-name', 'Name of the group', 'required minlength="3" maxlength="100"')}${field('g-town', 'Town or village', 'required minlength="2" maxlength="60"')}<label>District<select id="g-dist">${distOpts(f.dist, S.open)}</select></label>${field('g-n', 'Number of farmers', 'type="number" min="1" max="100000" required')}<label class="ck"><input id="g-ok" type="checkbox" required><span>${NOTICE}</span></label><button class="pri">Send for approval</button></form></div>`); };

const quotes = () => (feed.crop === f.crop ? feed.data?.prices ?? [] : []).flatMap((p) => { const d = place(p.dist, p.st); return d ? [{ d, m: p.m, price: p.price, lo: p.lo, hi: p.hi, age: age(p.date), kinds: p.kinds, date: p.date }] : []; });
const best = () => { const [n, st] = f.dist.split('|'), from = place(n, st); return from ? sellPlan(quotes(), from, f) : []; };
function results() { const box = $('#res'); if (!box) return;
  if (feed.error) { box.innerHTML = `<p class="card">${esc(feed.error)} ${btn('retry', '', 'Try again')}</p>`; return; }
  if (feed.crop !== f.crop || !feed.data) { box.innerHTML = '<p>Loading prices…</p>'; return; }
  const R = best(), A = R.slice(0, SHOWN), top = Math.max(1, ...A.map((x) => x.price));
  box.innerHTML = !A.length ? '<p class="card">No market in range reported this crop in the last 3 days. Widen the distance or choose another crop.</p>' : `<h2><span>${esc(A[0].m)}</span> <span>leaves the most</span></h2>
<p style="font:700 44px/1.05 Khand,sans-serif;margin:0">${money(A[0].net)} <span style="font-size:22px">a quintal</span></p><p><span>For your whole lot</span>: <b>${money(A[0].net * f.qty)}</b></p>
<p class="sm">Quality and variety change the price. Phone the market before you load.</p>
<p class="row sm"><span><i class="key" style="background:var(--leaf)"></i> <span>You keep</span></span><span><i class="key" style="background:var(--soil)"></i> <span>Transport and handling</span></span></p>
${A.map((x) => `<div class="keep"><span><b>${esc(x.m)}</b><br><span class="sm mut"><span>${esc(x.d[0])}</span>, <span>${esc(L.states[x.d[1]])}</span></span><br><span class="sm mut"><span>Market price</span> ${money(x.price)} (${money(x.lo)}–${money(x.hi)}), ${esc(day(x.date))}. ${N(x.km)} km${x.hi > x.lo * 2.5 ? ' <span class="tag o">Prices vary widely</span>' : ''}</span></span><b class="big">${money(x.net)}</b><span class="st"><i style="width:${Math.max(0, x.net) / top * 100}%"></i><u style="width:${Math.min(x.cost, x.price) / top * 100}%"></u></span></div>`).join('')}
<p class="sm mut" style="margin-top:12px">Distances are rough: a straight line between district centres plus 30%. One truck carries 100 quintals.</p>`; }
async function load(again) { const id = f.crop; if (!S?.prices || (!again && feed.crop === id && feed.data)) { results(); return; }
  feed = { crop: id, data: null, error: '' }; results();
  try { const data = await api(`/api/agri?crop=${encodeURIComponent(id)}`); if (f.crop === id) feed = { crop: id, data, error: '' }; } catch (e) { if (f.crop === id) feed = { crop: id, data: null, error: e?.message || 'That did not work. Please try again.' }; }
  results(); }

const sell = () => `<h1>Where should we sell?</h1><div class="two"><div class="card f"><label>Crop<select id="s-crop" data-s="crop">${cropOpts(f.crop)}</select></label><label>Your district<select id="s-dist" data-s="dist">${distOpts(f.dist)}</select></label>${field('s-qty', 'Quantity, quintals', `data-s="qty" type="number" inputmode="numeric" min="1" value="${esc(f.qty)}"`)}<details><summary>Transport costs and distance</summary><div class="f" style="margin-top:12px">${field('s-rate', 'Truck, ₹ a km', `data-s="rate" type="number" min="0" value="${esc(f.rate)}"`)}${field('s-other', 'Loading, ₹ a quintal', `data-s="other" type="number" min="0" value="${esc(f.other)}"`)}<label>Farthest market<select id="s-max" data-s="max">${opts([[100, '100 km'], [200, '200 km'], [300, '300 km'], [600, '600 km'], [0, 'Anywhere']], f.max)}</select></label></div></details></div><div id="res" aria-live="polite"></div></div>`;
const STATUS = { open: ['', 'Ready to sell'], sold: ['o', 'Sold'], withdrawn: ['o', 'Taken back'] };
const lots = () => `<h1>Our lots</h1><div class="two"><form class="card f" data-f="lot"><h3 style="margin:0">Save a lot</h3><label>Crop<select id="o-crop">${cropOpts(f.crop)}</select></label>${field('o-qty', 'Quantity, quintals', 'type="number" inputmode="numeric" min="1" max="100000" required')}${field('o-grade', 'Grade', 'required maxlength="60" placeholder="45 mm"')}${field('o-ask', 'Price you hope for, ₹ a quintal', 'type="number" inputmode="numeric" min="1" required')}${field('o-days', 'Ready in how many days?', 'type="number" min="0" max="365" value="7" required')}<button class="pri">Save lot</button></form>
<div>${S.lots.map((l) => `<article class="card" style="margin-bottom:14px"><p class="row" style="justify-content:space-between"><b><span>${esc(cropName(l.crop))}</span>, ${N(l.qty)} <span>quintals</span></b><span class="tag ${STATUS[l.status][0]}">${STATUS[l.status][1]}</span></p><p class="mut"><span>${esc(l.grade)}</span>. <span>Hoping for</span> ${money(l.ask)}</p>${l.status === 'open' ? `<div class="row">${btn('look', l.id, 'Compare markets', 'pri')}${btn('sold', l.id, 'We sold it')}${btn('withdraw', l.id, 'Take back')}</div>` : ''}</article>`).join('') || '<p class="card">No lots yet. Save the first one.</p>'}</div></div>`;
const sales = () => `<h1>What we were really paid</h1><p>Ten recorded sales will show how far our prices can be trusted.</p>${kpi(S.result)}${S.sales.map((x) => `<article class="card" style="margin-bottom:14px"><p><b><span>${esc(cropName(x.crop))}</span>, ${N(x.qty)} <span>quintals</span></b>, <span>${esc(x.market)}</span></p><p class="row"><span><span>Paid</span> <b>${money(x.got)}</b></span><span>${x.shown ? `<span>Our price</span> <b>${money(x.shown)}</b>, ${esc(day(x.shownOn))}` : 'No price from us to compare'}</span></p></article>`).join('') || '<p class="card">No sales yet. Open a lot and press “We sold it”.</p>'}`;
const kpi = (r) => `<div class="kpi"><div><b>${r.sales} / 10</b><span>sales recorded</span></div><div><b>${r.gap == null ? '–' : `${r.gap}%`}</b><span>middle gap from our price</span></div></div>`;
const admin = () => `<h1>SIXXAB admin</h1><h2>Results so far</h2>${kpi(S.result)}<h2>Farmer groups</h2>${S.groups.map((g) => `<article class="card" style="margin-bottom:14px"><p><b>${esc(g.name)}</b>, ${esc(g.town)}, ${esc(g.district)}, ${esc(g.state)}. ${N(g.members)} farmers<br><span class="sm mut">Code ${esc(g.code)}. Ask the group to read it to you before you approve.</span></p><div class="row"><span class="tag o">${{ pending: 'Waiting', approved: 'Approved', declined: 'Declined' }[g.status]}</span>${g.status === 'approved' ? '' : btn('approve', g.id, 'Approve', 'pri')}${g.status === 'declined' ? '' : btn('decline', g.id, g.status === 'approved' ? 'Remove access' : 'Decline')}</div></article>`).join('') || '<p class="card">No groups yet.</p>'}
<h2>Launch checks</h2><p>Tick a check only when it is really done. The free price desk opens in a state when the four marked “pilot” are done. Anything with a fee needs all six, and is not built yet.</p><div class="grid">${PACKS.filter((p) => p.src.length).map((p) => `<div class="card"><h3>${p.n}</h3><p><span class="tag ${S.open.includes(p.n) ? '' : 'r'}">${S.open.includes(p.n) ? 'Open for the pilot' : 'Closed'}</span></p><div class="f">${GATES.map(([k, l]) => `<label class="ck"><input type="checkbox" data-g="${p.id}|${k}" id="k-${p.id}-${k}"${S.checks[p.id]?.[k] ? ' checked' : ''}><span>${l}${PILOT.includes(k) ? ' <b>(pilot)</b>' : ''}</span></label>`).join('')}</div></div>`).join('')}</div>`;

const TABS = () => [['sell', 'Compare'], ['lots', 'Our lots'], ['sales', 'Sales'], ...(S.admin ? [['admin', 'Admin']] : [])];
function render() { const m = $('#main'), nav = $('#nav');
  $('#out').hidden = !session;
  if (down) { nav.innerHTML = ''; m.innerHTML = band(`<h1>We could not reach the server</h1><p>${esc(down)}</p>${btn('reload', '', 'Try again', 'pri')}`); return; }
  if (!session) { nav.innerHTML = ''; m.innerHTML = signIn(); return; }
  if (!S.admin && !S.prices) { nav.innerHTML = ''; m.innerHTML = join(); return; }
  if (!TABS().some(([k]) => k === tab)) tab = 'sell';
  nav.innerHTML = TABS().map(([k, t]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  m.innerHTML = band({ sell, lots, sales, admin }[tab]()); if (tab === 'sell') load(); }
async function refresh() { down = ''; try { if (session) S = await api('/api/agri'); } catch (e) { down = e?.message || 'Please try again.'; } render(); }
async function send(b, m) { if (busy) return false; busy = true; try { S = (await api('/api/agri', { method: 'POST', body: JSON.stringify(b) })).state; if ($('#dlg').open) $('#dlg').close(); render(); toast(m); return true; } catch (e) { toast(e?.message || 'That did not work. Please try again.'); return false; } finally { busy = false; } }

const lot = (id) => S.lots.find((l) => l.id === id);
async function soldForm(id) { const l = lot(id); let list = [];
  try { list = (await api(`/api/agri?crop=${encodeURIComponent(l.crop)}`)).prices; } catch { /* the market can still be typed */ }
  const near = list.filter((p) => p.st === (S.group?.state ?? f.dist.split('|')[1])).sort((a, b) => a.m.localeCompare(b.m));
  $('#dlg').innerHTML = `<h2>We sold it</h2><p><b><span>${esc(cropName(l.crop))}</span>, ${N(l.qty)} <span>quintals</span></b></p><form class="f" data-f="sale" data-id="${esc(id)}"><label>Which market?<select id="d-m"><option value="">Another market or buyer</option>${opts(near.map((p) => [`${p.m}|${p.dist}|${p.st}`, `${p.m}, ${p.dist}`]), '')}</select></label><div id="d-other">${field('d-name', 'Name of the market or town', 'maxlength="120"')}</div>${field('d-got', 'Price you were paid, ₹ a quintal', 'type="number" inputmode="numeric" min="1" required')}<button class="pri">Save sale</button></form><p style="margin:14px 0 0">${btn('close', '', 'Close')}</p>`; $('#dlg').showModal(); }
const ACT = { newcode: () => { codeFor = ''; render(); }, reload: () => refresh(), retry: () => load(true), close: () => $('#dlg').close(), out: async () => { await signOut(); session = null; S = null; render(); },
  look: (id) => { const l = lot(id); f.crop = l.crop; f.qty = l.qty; keep(); location.hash = 'sell'; }, sold: soldForm, withdraw: (id) => send({ action: 'withdraw', id }, 'Taken back'),
  approve: (id) => send({ action: 'group_review', id, status: 'approved' }, 'Approved'), decline: (id) => send({ action: 'group_review', id, status: 'declined' }, 'Declined') };
const val = (q) => $(q).value.trim();
const FORM = {
  email: async () => { const e = val('#l-email'); if (!isEmail(e)) return toast('Check the email address'); try { await sendEmailCode(e); codeFor = e; render(); $('#l-code').focus(); } catch (x) { toast(x?.message || 'That did not work. Please try again.'); } },
  code: async () => { try { session = await verifyEmailCode(codeFor, val('#l-code')); codeFor = ''; await refresh(); } catch (x) { toast(x?.message || 'That code did not work'); } },
  group: () => { const [district, state] = val('#g-dist').split('|'); f.dist = `${district}|${state}`; keep(); return send({ action: 'group', name: val('#g-name'), town: val('#g-town'), district, state, members: val('#g-n'), agree: $('#g-ok').checked }, 'Sent'); },
  lot: () => send({ action: 'lot', crop: val('#o-crop'), qty: val('#o-qty'), grade: val('#o-grade'), ask: val('#o-ask'), days: val('#o-days') }, 'Lot saved'),
  sale: (form) => { const pick = val('#d-m'), [market, district, state] = pick ? pick.split('|') : [val('#d-name'), S.group?.district ?? f.dist.split('|')[0], S.group?.state ?? f.dist.split('|')[1]]; return send({ action: 'sale', id: form.dataset.id, market, district, state, got: val('#d-got') }, 'Sale saved. Thank you.'); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a](b.dataset.id); });
document.addEventListener('submit', (e) => { e.preventDefault(); FORM[e.target.dataset.f]?.(e.target); });
let wait; document.addEventListener('input', (e) => { const k = e.target.dataset.s; if (!k) return; f[k] = k === 'crop' || k === 'dist' ? e.target.value : Math.max(k === 'qty' ? 1 : 0, +e.target.value || 0); keep(); clearTimeout(wait); wait = setTimeout(() => load(), 200); });
document.addEventListener('change', (e) => { const t = e.target; if (t.id === 'd-m') $('#d-other').hidden = !!t.value;
  if (t.dataset.g) { const [state, k] = t.dataset.g.split('|'); send({ action: 'checks', state, checks: { ...S.checks[state], [k]: t.checked } }, 'Saved').then((ok) => { if (!ok) render(); }); } });
addEventListener('hashchange', () => { tab = location.hash.slice(1); if (S) { render(); scrollTo(0, 0); } });
const TAB_NAMES = ['sell', 'lots', 'sales', 'admin']; if (TAB_NAMES.includes(location.hash.slice(1))) tab = location.hash.slice(1);
(async () => { try { const r = await fetch('/agri/desk-data.json'); if (!r.ok) throw new Error('The page did not load fully.'); L = await r.json(); if (!crop(f.crop)) f.crop = 'onion'; if (!place(...f.dist.split('|'))) f.dist = 'Sangli|Maharashtra'; session = (await sessionFromRedirect()) ?? (await getSession()); } catch (e) { down = e?.message || 'Please try again.'; render(); return; } await refresh(); })();
