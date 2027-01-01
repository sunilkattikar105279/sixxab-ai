// The catalogue page every SIXXAB project shares: items, a basket, sign-in, orders and payment. Each project passes what differs
// (src/entries/local-shop.js for Homsaya, src/entries/sector-shop.js for the sector projects). The server prices every order again and
// opens the payment page; this file only shows them. Payment happens on Razorpay's page, never here.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { basketTotal } from '../../core/local-catalog.js';
import { forgetPhone } from '../lib/phone-data.js';
import { SHOP } from './shop-words.js';

export const $ = (q) => document.querySelector(q);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const lang = Math.max(0, ['en', 'hi', 'mr'].indexOf(document.documentElement.lang)), L = ['en', 'hi', 'mr'][lang], t = (k) => SHOP[k][lang], inr = (n) => `₹${n.toLocaleString('en-IN')}`;
const PAGE = /^https:\/\/(rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//;
export const btn = (a, id, text, cls = '', more = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}"${more}>${text}</button>`;
/**
 * c.items, c.key (basket name), c.get and c.status and c.post (addresses), c.isOpen(S, info), c.orders(S), c.stages and c.stage(id),
 * c.fields(t) and c.body() for the order form, c.about(order) for a line of detail, and c.board for what SIXXAB admins see.
 * c.app, when given, is where ordering and following happen instead of on this page: { checkout: address, orders: address }.
 */
export function shop(c) {
const ITEMS = c.items, KEY = c.key;
const recall = () => { try { const x = JSON.parse(sessionStorage.getItem(KEY)) ?? {}; return Object.fromEntries(ITEMS.filter((i) => Number.isInteger(x[i.id]) && x[i.id] > 0).map((i) => [i.id, Math.min(x[i.id], i.max)])); } catch { return {}; } };
let basket = recall(), tab = 'catalogue', S = null, info = null, session = null, codeFor = '', sure = '', checkout = false;
const keep = (next) => { basket = Object.fromEntries(Object.entries(next).filter(([, q]) => q > 0)); try { sessionStorage.setItem(KEY, JSON.stringify(basket)); } catch { /* storage can be blocked */ } };
const lines = () => ITEMS.filter((i) => basket[i.id]).map((i) => ({ id: i.id, qty: basket[i.id], price: i.price }));
const isOpen = () => Boolean(S && info && c.isOpen(S, info));
const sum = (x) => { const { total, quote } = basketTotal(x); return `${total ? inr(total) : ''}${quote ? `${total ? ` <small>${t('plus')}</small>` : t('later')}` : ''}`; };
const nameOf = (id) => ITEMS.find((i) => i.id === id)?.name[lang] ?? id;
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };

const card = (i) => { const q = basket[i.id] ?? 0;
  return `<article class="item"><div><h2>${esc(i.name[lang])}</h2><p>${esc(i.about[lang])}</p></div><div class="buy"><p class="cost">${i.price === null ? t('later') : `<b>${inr(i.price)}</b> ${SHOP.each[i.unit][lang]}`}</p>${q ? `<div class="qty">${btn('less', i.id, '−', '', ` aria-label="${t('less')}: ${esc(i.name[lang])}"`)}<input type="number" inputmode="numeric" min="0" max="${i.max}" value="${q}" data-q="${i.id}" aria-label="${t('count')}: ${esc(i.name[lang])}">${btn('more', i.id, '+', '', ` aria-label="${t('more')}: ${esc(i.name[lang])}"${q >= i.max ? ' disabled' : ''}`)}</div>` : btn('more', i.id, t('add'), 'pri', ` aria-label="${t('add')}: ${esc(i.name[lang])}"`)}</div></article>`; };
const catalogue = () => `${isOpen() || !S || !info ? '' : `<p class="soon">${t('shut')}</p>`}<div class="items">${ITEMS.map(card).join('')}</div>`;
const bar = () => (!lines().length || checkout || tab !== 'catalogue' ? '' : `<div class="bar"><div class="w"><p><span>${t('total')}</span> <b>${sum(lines())}</b></p>${isOpen() ? btn('checkout', '', t('next'), 'pri') : ''}</div></div>`);
const list = (x) => `<ul class="lines">${x.map((l) => `<li><span>${l.qty} × ${esc(nameOf(l.id))}</span><span>${l.price === null ? t('later') : inr(l.price * l.qty)}</span></li>`).join('')}</ul>`;
const signIn = () => `<h1>${t('signin')}</h1><p>${t('signinp')}</p><form data-f="${codeFor ? 'code' : 'email'}">${codeFor ? `<label>${t('code')}<input id="l-code" inputmode="numeric" autocomplete="one-time-code" required></label><button class="pri">${t('go')}</button>` : `<label>${t('email')}<input id="l-email" type="email" autocomplete="email" required></label><button class="pri">${t('sendcode')}</button>`}</form>`;
const checkoutForm = () => `<div class="pay2"><section><h1>${t('order')}</h1>${list(lines())}<p class="sumline"><span>${t('total')}</span> <b>${sum(lines())}</b></p><p>${t('nopay')}</p>${btn('back', '', t('catalogue'))}</section><section>${!session ? signIn() : `<form data-f="order">${c.fields}<div class="two"><label>${t('name')}<input id="f-name" autocomplete="name" maxlength="80" required></label><label>${t('phone')}<input id="f-phone" type="tel" autocomplete="tel" maxlength="18" required></label></div><label class="ck"><input id="f-ok" type="checkbox" required><span>${esc(info.consent[L])}</span></label>${c.extra ?? ''}<button class="pri">${t('place')}</button></form>`}</section></div>`;
const track = (j) => (j.stage === 'stopped' ? `<p><b>${t('stopped')}</b></p>` : `<div class="track" style="grid-template-columns:repeat(${c.stages.length},1fr)">${c.stages.map((s, i) => { const at = c.stages.indexOf(j.stage); return `<span class="${i <= at ? 'on' : ''}${i === at ? ' now' : ''}">${c.stage(s)}</span>`; }).join('')}</div>`);
function money(j) {
  if (j.paid && !(j.paid.mode === 'test' && S.pay.mode === 'live')) return `<p class="paid"><b>${j.refunded ? t('refunded') : j.stage === 'stopped' ? t('refund') : j.paid.mode === 'live' ? t('paid') : t('test')}</b>: ${inr(j.paid.amount)}</p>`;
  if (!j.quote || j.stage === 'stopped') return '';
  return S.pay.ready && isOpen() ? `<div class="row">${btn('pay', j.id, `${t('pay')} ${inr(j.quote)}`, 'pri')}${btn('check', j.id, t('again'))}</div><p class="mut">${t('payhow')}</p>` : `<p class="mut">${inr(j.quote)}. ${t('paynot')}</p>`;
}
const orders = () => { if (!session) return signIn(); const mine = c.orders(S);
  return mine.length ? mine.map((j) => `<article class="job"><div>${j.lines ? list(j.lines) : ''}<p>${esc(c.about(j))}</p></div><div>${track(j)}${money(j)}${j.stage === 'done' || j.stage === 'stopped' ? '' : `<p>${btn('stop', j.id, t(sure === j.id ? 'confirm' : 'stop'))}</p>`}</div></article>`).join('') : `<h1>${t('none')}</h1>${btn('tab', 'catalogue', t('catalogue'), 'pri')}`; };

function draw() {
  if (checkout && (!lines().length || !isOpen())) checkout = false;
  $('#shop').innerHTML = `<div class="w"><nav class="tabs">${['catalogue', 'orders', ...(c.board && S?.admin ? ['board'] : [])].map((k) => `<button type="button" data-a="tab" data-id="${k}" aria-pressed="${k === tab}">${t(k)}</button>`).join('')}${session && !c.app ? btn('out', '', t('out'), 'end') : ''}</nav></div><div class="w band">${tab === 'board' && S?.admin ? c.board.html(S, { list, money, track, sure }) : tab === 'orders' ? orders() : checkout ? checkoutForm() : catalogue()}</div>${bar()}`;
}
/** Visitors browse without an account, so only a signed-in person's calls carry a token. */
const read = async (u) => { if (session) return api(u); const r = await fetch(u); if (!r.ok) throw new Error(t('fail')); return r.json(); };
const load = async () => { [S, info] = await Promise.all([read(c.get), read(c.status)]); };
const post = (x) => api(c.get, { method: 'POST', body: JSON.stringify(x) });
const set = (id, q) => keep({ ...basket, [id]: Math.max(0, Math.min(ITEMS.find((i) => i.id === id).max, q)) });
const FORMS = {
  async email() { const v = $('#l-email').value.trim(); if (!isEmail(v)) throw new Error(t('fail')); await sendEmailCode(v); codeFor = v; },
  async code() { session = await verifyEmailCode(codeFor, $('#l-code').value.trim()); codeFor = ''; await load(); },
  async order() {
    S = (await post({ ...c.body(), lines: lines().map(({ id, qty }) => ({ id, qty })), name: $('#f-name').value, phone: $('#f-phone').value, lang: L, consent: $('#f-ok').checked })).state;
    keep({}); checkout = false; tab = 'orders'; toast(t('sent'));
  },
};
const TAPS = {
  tab: (id) => { if (c.app && id === 'orders') { location.assign(c.app.orders); return; } tab = id; checkout = false; }, more: (id) => set(id, (basket[id] ?? 0) + 1), less: (id) => set(id, (basket[id] ?? 0) - 1), checkout: () => { if (c.app) location.assign(c.app.checkout); else checkout = true; }, back: () => { checkout = false; },
  async out() { forgetPhone(); await signOut(); session = null; await load(); },
  async stop(id) { if (sure !== id) { sure = id; return; } sure = ''; S = (await post({ action: 'stop', id })).state; },
  async pay(id) { const r = await post({ action: 'pay', id }); if (r.url) { if (!PAGE.test(r.url)) throw new Error(t('fail')); location.assign(r.url); } else S = r.state; },
  ...Object.fromEntries(Object.entries(c.board?.taps ?? {}).map(([k, f]) => [k, async (id) => { const r = await f(id, { sure, arm: (x) => { sure = x; }, post, S }); if (r?.state) { S = r.state; toast(t('saved')); } else if (r) { await load(); toast(t('saved')); } }])),
  async check(id) { const r = await post({ action: 'pay_check', id }); S = r.state; toast(t(!r.paid ? 'waiting' : c.orders(S).find((j) => j.id === id)?.paid?.mode === 'live' ? 'paid' : 'test')); },
};
let busy = false;
async function run(work, focus) { if (busy) return; busy = true; try { await work(); } catch (e) { toast(e?.message || t('fail')); busy = false; return; } busy = false; draw(); if (focus) (document.querySelector(focus) ?? document.querySelector('.tabs button'))?.focus({ preventScroll: true }); }
document.addEventListener('click', (e) => { const x = e.target.closest('#shop [data-a]'); if (x) run(() => TAPS[x.dataset.a](x.dataset.id), `[data-a="${x.dataset.a === 'less' && basket[x.dataset.id] === 1 ? 'more' : x.dataset.a}"][data-id="${x.dataset.id}"]`); });
document.addEventListener('submit', (e) => { if (FORMS[e.target.dataset.f]) { e.preventDefault(); run(FORMS[e.target.dataset.f]); } });
document.addEventListener('change', (e) => { const q = e.target.dataset.q; if (q) run(() => set(q, Math.round(Number(e.target.value)) || 0)); });
(async () => {
  draw(); if (LOCAL_PREVIEW) return;
  session = (await sessionFromRedirect()) ?? (await getSession()); await load();
  const back = new URLSearchParams(location.search).get('order');
  if (back && session) { tab = 'orders'; history.replaceState(null, '', location.pathname); draw(); await TAPS.check(back); }
  draw();
})().catch((e) => { draw(); toast(e?.message || t('fail')); });
}
