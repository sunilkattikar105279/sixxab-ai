// The SIXXAB Local desk (sixxab.ai/local/desk): SIXXAB's launch checks, service switches and contact list. Customers and providers are
// sent to the app, where orders run on the autopilot; orders from before it are finished here. Every rule is checked again by /api/local. In the private preview the same rules run on sample records in the browser.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { AREAS, BUSINESSES, SLOTS, STAGES, business } from '../../core/local.js';
import { CATALOG } from '../../core/local-catalog.js';
import { forgetPhone } from '../lib/phone-data.js';
import { SHOP } from './shop-words.js';
import { SIZE, WORDS } from './local-desk-words.js';
import { samplePortal } from './local-desk-preview.js';

const $ = (q) => document.querySelector(q), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LANGS = ['en', 'hi', 'mr'], NAMES = ['English', 'हिन्दी', 'मराठी'], KEY = 'sixxab-local-lang', inr = (n) => `₹${n.toLocaleString('en-IN')}`;
const recall = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let info = null, people = null; // launch status with consent wording, and (owner only) the contact list
let lang = Math.max(0, LANGS.indexOf(recall())), S = null, session = null, sample = null, tab = 'ask', biz = '', role = 'customer', codeFor = '', sure = '';
const t = (k) => WORDS[k][lang], btn = (a, id, text, cls = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}">${text}</button>`;
const opts = (a, v) => a.map(([k, x]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(x)}</option>`).join(''), plain = (a) => a.map((x) => [x, x]);
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 5000); };
const switched = (id) => S.services.find((s) => s.id === id)?.open, india = () => info.regions.some((r) => r.open), isOpen = (id) => india() && switched(id), nameOf = (id) => business(id).name;
const contact = (b) => `<div class="two"><label>${t('name')}<input id="f-name" autocomplete="name" maxlength="80" required></label><label>${t('phone')}<input id="f-phone" type="tel" autocomplete="tel" maxlength="18" required></label></div><label class="ck"><input id="f-ok" type="checkbox" required><span>${esc(info.consent[LANGS[lang]])}</span></label>${b?.buyer === 'parent' ? `<label class="ck"><input id="f-parent" type="checkbox" required><span>${t('parent')}</span></label>` : ''}`;

const signIn = () => `<div class="w band"><h1>${t('signin')}</h1><p>${t('signinp')}</p><form data-f="${codeFor ? 'code' : 'email'}">${codeFor ? `<label>${t('code')}<input id="l-code" inputmode="numeric" autocomplete="one-time-code" required></label><button class="pri">${t('go')}</button>` : `<label>${t('email')}<input id="l-email" type="email" autocomplete="email" required></label><button class="pri">${t('sendcode')}</button>`}</form></div>`;
const askTab = () => { const b = business(biz);
  return `<h1>${t('ask')}</h1><div class="svc">${BUSINESSES.map((x) => `<button type="button" data-a="pick" data-id="${x.id}" aria-pressed="${x.id === biz}" style="background:${x.bg}"><span translate="no">${esc(x.name)}</span><small>${t(isOpen(x.id) ? 'open' : 'soon')}</small></button>`).join('')}</div>
${!b ? '' : !isOpen(b.id) ? `<p><b translate="no">${esc(b.name)}</b>. ${t('notyet')}</p>` : `<form data-f="job"><h2 translate="no">${esc(b.name)}</h2><div class="two"><label>${SIZE[b.id][lang]}<input id="f-size" type="number" inputmode="numeric" min="1" max="100000" required></label><label>${t('slot')}<select id="f-slot">${opts(plain(SLOTS))}</select></label></div><label>${t('area')}<select id="f-area">${opts(plain(AREAS))}</select></label>${contact(b)}<div><button class="pri">${t('send')}</button></div></form>`}`; };
const track = (j) => (j.stage === 'stopped' ? `<p><b>${t('stopped')}</b></p>` : `<div class="track">${STAGES.map((s, i) => { const at = STAGES.indexOf(j.stage); return `<span class="${i <= at ? 'on' : ''}${i === at ? ' now' : ''}">${t(s)}</span>`; }).join('')}</div>`);
const live = (j) => j.stage !== 'done' && j.stage !== 'stopped';
const head = (j) => `<h3 translate="no">${esc(nameOf(j.biz))}</h3><p>${esc(j.area)}, ${esc(j.slot)}. ${j.lines ? j.lines.map((l) => `${l.qty} × ${esc(CATALOG[j.biz].find((i) => i.id === l.id)?.name[lang] ?? l.id)}`).join(', ') : `${SIZE[j.biz][lang]}: ${j.size}`}</p>${j.quote ? `<p>${t('quote')}: <b>${inr(j.quote)}</b></p>` : ''}${j.paid ? `<p><b>${SHOP[j.refunded ? 'refunded' : j.stage === 'stopped' ? 'refund' : j.paid.mode === 'live' ? 'paid' : 'test'][lang]}</b>: ${inr(j.paid.amount)}</p>` : ''}`;
const stopBtn = (j) => (live(j) ? btn('stop', j.id, sure === j.id ? t('confirm') : t('stop')) : '');
const jobsTab = () => (S.jobs.length ? `<h1>${t('jobs')}</h1>${S.jobs.map((j) => `<article class="job"><div>${head(j)}</div><div>${track(j)}<p style="margin-top:12px">${stopBtn(j)}</p></div></article>`).join('')}` : `<h1>${t('nojobs')}</h1><p>${t('nojobsp')}</p>${btn('tab', 'ask', t('ask'), 'pri')}`);
const workTab = () => { const can = BUSINESSES.filter((b) => isOpen(b.id));
  return `<h1>${t('work')}</h1>${S.work.length ? S.work.map((j) => `<article class="job"><div>${head(j)}</div><div>${track(j)}${j.stage === 'active' ? `<p style="margin-top:12px">${btn('finish', j.id, t('finish'), 'pri')}</p>` : ''}</div></article>`).join('') : `<p>${t('nowork')}</p>`}
${S.offers.map((p) => `<p style="margin-top:14px"><b translate="no">${esc(nameOf(p.biz))}</b>, ${esc(p.area)}: ${t(p.status)}</p>`).join('')}
${can.length ? `<form data-f="partner" style="margin-top:32px"><h2>${t('offer')}</h2><div class="two"><label>${t('service')}<select id="f-biz">${opts(can.map((b) => [b.id, b.name]))}</select></label><label>${t('people')}<input id="f-people" type="number" inputmode="numeric" min="1" max="5000" required></label></div><label>${t('area')}<select id="f-area">${opts(plain(AREAS))}</select></label>${contact()}<div><button class="pri">${t('send')}</button></div></form>` : ''}`; };
const contactOf = (ref) => people?.contacts.find((c) => c.id === ref);
const contactLine = (ref) => { const c = contactOf(ref); return !c ? '' : c.erased_at ? `<p class="mut">${t('erased')}</p>` : `<p><b translate="no">${esc(c.name)}</b> <span translate="no">${esc(c.phone || c.email)}</span></p>`; };
const peopleList = () => `<h2 style="margin-top:36px">${t('contacts')}</h2>${people.contacts.filter((c) => !c.erased_at).map((c) => `<article class="job"><div>${contactLine(c.id)}<p>${esc(c.need)}</p></div><div class="row">${btn('erase', c.id, t(sure === c.id ? 'erasesure' : 'erase'))}</div></article>`).join('') || `<p>${t('nobody')}</p>`}${people.more ? `<p style="margin-top:14px">${btn('older', '', t('older'))}</p>` : ''}`;
const launch = () => { const r = people.regions[0]; if (!r) return ''; const all = Object.values(r.checks).every(Boolean);
  return `<h2 style="margin-top:36px">${t('checks')}</h2><p>${t('checksp')}</p><div class="sw">${Object.entries(people.checkNames).map(([k, name]) => `<label class="ck" style="padding-block:8px"><input type="checkbox" id="k-${k}" data-check="${k}"${r.checks[k] ? ' checked' : ''}><span>${esc(name)}</span></label>`).join('')}</div>${r.open ? btn('india', 'false', t('closeindia')) : `<button type="button" data-a="india" data-id="true" class="pri"${all ? '' : ' disabled'}>${t('openindia')}</button>`}`; };
function boardJob(j) {
  if (!live(j)) return `<article class="job"><div>${head(j)}</div><div>${track(j)}${j.paid && !j.refunded && j.stage === 'stopped' ? `<div class="row" style="margin-top:14px"><label>${t('refundno')}<input id="r-${esc(j.id)}" maxlength="45" placeholder="rfnd_"></label>${btn('refunded', j.id, t('refundsave'), 'pri')}</div>` : ''}</div></article>`;
  const next = STAGES[STAGES.indexOf(j.stage) + 1], fit = S.board.partners.filter((p) => p.biz === j.biz && p.status === 'approved');
  return `<article class="job"><div>${head(j)}${contactLine(j.ref)}</div><div>${track(j)}<div class="row" style="margin-top:14px">${fit.length ? `<label>${t('who')}<select data-assign="${esc(j.id)}" id="w-${esc(j.id)}">${opts([['', t('choose')], ...fit.map((p) => [p.id, `${p.area}, ${p.people}`])], j.partnerId ?? '')}</select></label>` : ''}${next === 'quoted' ? `<label>${t('amount')}<input id="q-${esc(j.id)}" type="number" inputmode="numeric" min="1"${j.lines && j.lines.every((l) => l.price !== null) ? ` value="${j.lines.reduce((s, l) => s + l.price * l.qty, 0)}"` : ''}></label>` : ''}${btn('stage', j.id, `${t('next')} ${t(next)}`, 'pri')}${stopBtn(j)}</div></div></article>`;
}
const boardTab = () => { const { partners } = S.board, jobs = S.board.jobs.filter((j) => !j.on), n = (f) => jobs.filter(f), wait = partners.filter((p) => p.status === 'pending');
  return `<h1>${t('board')}</h1><p class="row"><a class="btn" href="/local/app">${t('toapp')}</a></p><div class="kpi"><div><b>${n((j) => j.stage === 'new').length}</b>${t('waiting')}</div><div><b>${n((j) => j.stage === 'active').length}</b>${t('running')}</div><div><b>${wait.length}</b>${t('partners')}</div><div><b>${inr(n((j) => j.stage === 'quoted').reduce((s, j) => s + (j.quote ?? 0), 0))}</b>${t('value')}</div></div>
<p>${t('crm')} ${sample ? '' : `<a href="/app?tab=crm">${t('opencrm')}</a>`}</p>${jobs.map(boardJob).join('') || `<p>${t('nojobs')}</p>`}
${peopleList()}
<h2 style="margin-top:36px">${t('people2')}</h2>${partners.map((p) => `<article class="job"><div><h3 translate="no">${esc(nameOf(p.biz))}</h3><p>${esc(p.area)}. ${t('people')}: ${p.people}</p></div><div class="row">${p.status === 'pending' ? btn('approved', p.id, t('approve'), 'pri') + btn('declined', p.id, t('decline')) : `<b>${t(p.status)}</b>`}</div></article>`).join('')}
<h2 style="margin-top:36px">${t('switches')}</h2><div class="sw">${BUSINESSES.map((b) => `<div><span><b translate="no">${esc(b.name)}</b><br>${t(switched(b.id) ? 'open' : 'soon')}</span>${b.closed ? '' : btn(switched(b.id) ? 'close' : 'open', b.id, t(switched(b.id) ? 'closeit' : 'openit'))}</div>`).join('')}</div>${launch()}`; };

function draw() {
  document.documentElement.lang = LANGS[lang];
  $('#tools').innerHTML = `${sample ? `<select id="role" aria-label="Look as">${opts([['customer', 'Customer'], ['partner', 'Partner'], ['owner', 'SIXXAB owner']], role)}</select>` : ''}<select id="lang" aria-label="Language">${opts(LANGS.map((l, i) => [l, NAMES[i]]), LANGS[lang])}</select>${session ? btn('out', '', t('out')) : ''}`;
  if (!session && !sample) { $('#main').innerHTML = signIn(); return; }
  const tabs = ['ask', 'jobs', 'work', ...(S.board ? ['board'] : [])]; if (!tabs.includes(tab)) tab = 'ask';
  $('#main').innerHTML = `${sample ? '<div class="sample"><div class="w">Preview with sample records. Nothing you enter here is sent or saved.</div></div>' : ''}<div class="w"><nav>${tabs.map((k) => `<button type="button" data-a="tab" data-id="${k}" aria-pressed="${k === tab}">${t(k)}</button>`).join('')}</nav></div><div class="w band">${{ ask: askTab, jobs: jobsTab, work: workTab, board: boardTab }[tab]()}</div>`;
}
const KIT = '/api/sector', roster = async () => { people = !S.board ? null : sample ? sample.people() : await api(`${KIT}?admin=1&s=local`); };
const load = async () => { [S, info] = sample ? [await sample.get(), sample.info()] : await Promise.all([api('/api/local'), api(`${KIT}?s=local`)]); await roster(); };
async function kit(b) { if (sample) sample.kit(b); else await api(KIT, { method: 'POST', body: JSON.stringify({ s: 'local', ...b }) }); await load(); toast(t('saved')); }
async function send(b, said) { const r = sample ? await sample.post(b) : await api('/api/local', { method: 'POST', body: JSON.stringify(b) }); S = r.state; await roster(); toast(said); }
const person = () => ({ name: $('#f-name').value, phone: $('#f-phone').value, lang: LANGS[lang], consent: $('#f-ok').checked, parent: Boolean($('#f-parent')?.checked) });
const FORMS = {
  async email() { const v = $('#l-email').value.trim(); if (!isEmail(v)) throw new Error(t('fail')); await sendEmailCode(v); codeFor = v; },
  async code() { session = await verifyEmailCode(codeFor, $('#l-code').value.trim()); codeFor = ''; await load(); if (!S.admin) location.replace('/local/app'); else tab = 'board'; },
  async job() { await send({ action: 'job', biz, area: $('#f-area').value, size: $('#f-size').value, slot: $('#f-slot').value, ...person() }, t('sent')); tab = 'jobs'; },
  async partner() { await send({ action: 'partner', biz: $('#f-biz').value, area: $('#f-area').value, people: $('#f-people').value, ...person() }, t('sent')); },
};
const TAPS = {
  tab: (id) => { tab = id; }, pick: (id) => { biz = id; },
  async out() { forgetPhone(); await signOut(); session = null; S = null; },
  async stop(id) { if (sure !== id) { sure = id; return; } sure = ''; await send({ action: 'stop', id }, t('saved')); },
  async erase(id) { if (sure !== id) { sure = id; return; } sure = ''; await kit({ action: 'erase', id }); },
  async older() { const skip = (people.skip ?? 0) + 200, x = await api(`${KIT}?admin=1&s=local&skip=${skip}`), have = new Set(people.contacts.map((c) => c.id)); people = { ...people, skip, more: x.more, contacts: [...people.contacts, ...x.contacts.filter((c) => !have.has(c.id))] }; },
  india: (id) => kit({ action: 'checks', region: people.regions[0].region, open: id === 'true' }),
  finish: (id) => send({ action: 'finish', id }, t('saved')),
  open: (id) => send({ action: 'open', biz: id, open: true }, t('saved')), close: (id) => send({ action: 'open', biz: id, open: false }, t('saved')),
  approved: (id) => send({ action: 'partner_review', id, status: 'approved' }, t('saved')), declined: (id) => send({ action: 'partner_review', id, status: 'declined' }, t('saved')),
  refunded: (id) => send({ action: 'refunded', id, ref: document.getElementById(`r-${id}`)?.value.trim() }, t('saved')),
  stage: (id) => { const j = S.board.jobs.find((x) => x.id === id); return send({ action: 'stage', id, stage: STAGES[STAGES.indexOf(j.stage) + 1], quote: document.getElementById(`q-${id}`)?.value }, t('saved')); },
};
let busy = false;
async function run(work) { if (busy) return; busy = true; try { await work(); draw(); } catch (e) { toast(e?.message || t('fail')); if (S && tab === 'board') draw(); } busy = false; }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) run(() => TAPS[b.dataset.a](b.dataset.id)).then(() => { if (b.dataset.a === 'pick') $('form')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); });
document.addEventListener('submit', (e) => { e.preventDefault(); run(FORMS[e.target.dataset.f]); });
document.addEventListener('change', (e) => {
  const x = e.target;
  if (x.id === 'lang') { lang = LANGS.indexOf(x.value); try { localStorage.setItem(KEY, x.value); } catch { /* storage can be blocked */ } draw(); }
  if (x.id === 'role') run(async () => { role = x.value; sample.as(role); await load(); tab = { customer: 'jobs', partner: 'work', owner: 'board' }[role]; });
  if (x.dataset.check) run(() => kit({ action: 'checks', region: people.regions[0].region, checks: { [x.dataset.check]: x.checked } }));
  if (x.dataset.assign && x.value) run(() => send({ action: 'assign', id: x.dataset.assign, partnerId: x.value }, t('saved')));
});
(async () => {
  if (LOCAL_PREVIEW) { sample = await samplePortal(); await load(); tab = 'jobs'; return draw(); }
  session = (await sessionFromRedirect()) ?? (await getSession());
  if (session) await load();
  if (session && !S.admin) return location.replace('/local/app');
  draw();
})().catch((e) => { $('#main').innerHTML = `<div class="w band"><h1>${t('fail')}</h1><p>${esc(e?.message)}</p></div>`; });
