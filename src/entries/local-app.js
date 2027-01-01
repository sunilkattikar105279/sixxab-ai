// The Homsaya app (sixxab.ai/local/app): one installed app for customers, partners and the owner. The server decides what each person
// may see and do (/api/local, and /api/flow for the owner). No order, name or phone number is kept on the phone.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { CREDIT_REASONS, DUE_DAYS, METHODS, RATES, billsCsv, missingForPrint } from '../../core/bills.js';
import { todayRows } from '../../core/today.js';
import { FOR, FOR_NAME, NEEDS, SERVES, needOf } from '../../core/household.js';
import { AREAS, BUSINESSES, STAGES, business } from '../../core/local.js';
import { CATALOG } from '../../core/local-catalog.js';
import { MARKS, WORK } from '../../core/staff.js';
import { TERMS } from '../../core/workflow.js';
import { SMB_KINDS, smbId } from '../../core/smb-packs.js';
import { lockupLogo, mark } from '../../scripts/local-art.mjs';
import { SELLER, STAFF, forgetPhone } from '../lib/phone-data.js';
import { APP } from './local-app-words.js';
import { WORDS } from './local-desk-words.js';
import { SHOP } from './shop-words.js';
import { samplePortal } from './local-desk-preview.js';
import { platform } from './local-platform.js';
import { PLAT } from './local-platform-words.js';

const $ = (q) => document.querySelector(q), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), inr = (n) => `₹${n.toLocaleString('en-IN')}`;
const LANGS = ['en', 'hi', 'mr'], NAMES = ['English', 'हिन्दी', 'मराठी'], KEY = 'sixxab-local-lang', REASONS = ['fact', 'price', 'tone', 'long', 'missing'], PAGE = /^https:\/\/(rzp\.io|([a-z0-9-]+\.)?razorpay\.com)\//;
const recall = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let lang = Math.max(0, LANGS.indexOf(recall())), S = null, info = null, F = null, session = null, sample = null, role = LOCAL_PREVIEW ? 'customer' : 'business', tab = 'home', codeFor = '', sure = '', failed = false, prompt = null, how = false, working = '', paper = '';
/** The owner's own details for the invoice stay on this phone. The customer's are held in this tab until the invoice is closed. */
const EMPTY = { name: '', address: '', gstin: '', state: '' };
let seller = { ...EMPTY }, buyer = { ...EMPTY };
/** One set for each signed-in person, so the next one on this phone never sees it. */
let names = {}, markDay = '', rows = 1, forWho = 'all', myArea = '';
/** Cases the AI is drafting in the background, so the owner can keep working. */
const drafting = new Set();
/** Counts every change to the workflow records, so an answer that was asked for earlier never replaces a newer one. */
let rev = 0;
const setFlow = (x) => { F = x; rev += 1; };
const staffKey = () => `${STAFF}-${session?.user?.id ?? 'sample'}`, keepNames = (x) => { names = x; try { localStorage.setItem(staffKey(), JSON.stringify(x)); } catch { /* storage can be blocked */ } }, personName = (p) => names[p.no] || `${t('person')} ${p.no}`;
const sellerKey = () => `${SELLER}-${session?.user?.id ?? 'sample'}`, recallSeller = () => { try { seller = { ...EMPTY, ...JSON.parse(localStorage.getItem(sellerKey())) }; } catch { seller = { ...EMPTY }; } };
const t = (k) => (APP[k] ?? PLAT[k] ?? SHOP[k] ?? WORDS[k])[lang], btn = (a, id, text, cls = '', more = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}"${more}>${text}</button>`;
const opts = (a, v) => a.map(([k, x]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 5000); };
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
const ICON = { home: 'M4 11 12 4l8 7v9H4z', orders: 'M6 4h12v16H6zM9 9h6M9 13h6', work: 'M4 8h16v11H4zM9 8V5h6v3', cases: 'M5 12l4 4L19 6', bills: 'M7 4h10M7 9h10M7 4c8 0 8 9 0 9l8 7', staff: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c1-4 3-5 6-5s5 1 6 5M16 6a3 3 0 0 1 0 5M18 14c2 1 3 2 3 5', ai: 'M12 4v6M12 14v6M4 12h6M14 12h6', me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c1-4 4-5 7-5s6 1 7 5' };
ICON.control = 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6';
const isOpen = (id) => Boolean(S?.services.find((s) => s.id === id)?.open && info?.regions.some((r) => r.open));

const fits = (who) => forWho === 'all' || who.includes(forWho), areaNow = () => myArea || S?.wants?.[0]?.area || AREAS[0];
/** What local businesses will serve later. Asking is only counted, so the button never looks like an order. */
function needsList() {
  const list = NEEDS.filter((n) => fits(n.who)), mine = new Set((S?.wants ?? []).map((w) => w.need));
  return list.length ? `<section class="needs"><h2>${t('needh')}</h2><p class="mut">${t('needp')}</p><label>${t('area')}<select id="w-area">${opts(AREAS.map((a) => [a, a]), areaNow())}</select></label>${list.map((n) => `<div class="need"><span>${esc(n.name[lang])}</span>${mine.has(n.id) ? `<span class="tag" data-asked="${n.id}">${t('asked')}</span>` : btn('want', n.id, t('askfor'), '', ` aria-label="${esc(`${t('askfor')}: ${n.name[lang]}`)}"`)}</div>`).join('')}</section>` : '';
}
const demand = () => (S?.demand ? `<section class="needs"><h2>${t('demandh')}</h2>${S.demand.length ? S.demand.slice(0, 20).map((w) => `<div class="need"><span>${esc(needOf(w.need)?.name[lang] ?? w.need)}<small>${esc(w.area)}</small></span><b>${w.people}</b></div>`).join('') : `<p class="mut">${t('nodemand')}</p>`}</section>` : '');
const homeTab = () => P.shopView() || `<h1>${t('hello')}</h1>${!S || BUSINESSES.some((b) => isOpen(b.id)) ? '' : `<p class="mut">${t('shut')}</p>`}
<div class="chips" role="group" aria-label="${t('forwho')}">${[['all', t('everything')], ...FOR.map((w) => [w, FOR_NAME[w][lang]])].map(([w, x]) => `<button type="button" data-a="for" data-id="${w}" aria-pressed="${w === forWho}">${esc(x)}</button>`).join('')}</div>
<div class="svc">${BUSINESSES.filter((b) => fits(SERVES[b.id])).sort((a, b) => isOpen(b.id) - isOpen(a.id)).map((b) => `<button type="button" data-a="svc" data-id="${b.id}" style="--tint:${b.bg};--a:${b.accent}">${mark(b.id === 'homsaya' ? 'help' : b.id)}<b translate="no">${esc(b.name)}</b><span>${esc(APP_HEADS[LANGS[lang]][b.id])}</span><span class="${S && isOpen(b.id) ? 'on' : 'mut'}">${!S ? '&nbsp;' : isOpen(b.id) ? t('open') : t('soon')}</span></button>`).join('')}</div>${needsList()}${demand()}
${installed() ? '' : `<div class="inst"><h2>${t('install')}</h2><p>${how ? t(apple ? 'ios' : 'other') : t('installp')}</p>${how ? '' : btn('install', '', t('installgo'), 'pri')}</div>`}
${!S || S.offers?.length ? '' : P.earn()}
${session && !F ? '' : F && !F.business ? '' : F?.business?.on ? '' : `<div class="inst"><h2>${t('bizh')}</h2><p>${t('bizp')}</p>${btn('tab', session || sample ? 'cases' : 'me', t('bizgo'))}</div>`}`;
const signIn = () => `<h1>${t('signin')}</h1><p class="mut">${t('signinp')}</p><form data-f="${codeFor ? 'code' : 'email'}">${codeFor ? `<label>${t('code')}<input id="l-code" inputmode="numeric" autocomplete="one-time-code" required></label><button class="pri">${t('go')}</button>` : `<label>${t('email')}<input id="l-email" type="email" autocomplete="email" required></label><button class="pri">${t('sendcode')}</button>`}</form>`;
const bars = (n, all) => `<div class="prog" aria-hidden="true">${Array.from({ length: all }, (_, i) => `<s class="${i <= n ? 'on' : ''}"></s>`).join('')}</div>`;
const jobHead = (j) => `<div><div><h2 translate="no">${esc(business(j.biz).name)}</h2><p class="mut">${esc(j.area)}, ${esc(j.slot)}</p></div><span class="tag">${WORDS[j.stage][lang]}</span></div>${j.stage === 'stopped' ? '' : bars(STAGES.indexOf(j.stage), STAGES.length)}${j.lines ? `<p>${j.lines.map((l) => `${l.qty} × ${esc(CATALOG[j.biz].find((i) => i.id === l.id)?.name[lang] ?? l.id)}`).join(', ')}</p>` : ''}`;
function money(j) {
  if (j.paid && !(j.paid.mode === 'test' && S.pay.mode === 'live')) return `<p><b>${SHOP[j.refunded ? 'refunded' : j.stage === 'stopped' ? 'refund' : j.paid.mode === 'live' ? 'paid' : 'test'][lang]}</b>: ${inr(j.paid.amount)}</p>`;
  if (!j.quote || j.stage === 'stopped') return '';
  return S.pay.ready && isOpen(j.biz) ? `<div class="row">${btn('pay', j.id, `${SHOP.pay[lang]} ${inr(j.quote)}`, 'pri')}${btn('check', j.id, t('again'))}</div>` : `<p class="mut">${inr(j.quote)}. ${t('paynot')}</p>`;
}
const oldOrder = (j) => `<article class="it">${jobHead(j)}${money(j)}${j.stage === 'done' || j.stage === 'stopped' ? '' : `<div>${btn('stop', j.id, sure === j.id ? t('confirm') : WORDS.stop[lang], 'quiet')}</div>`}</article>`;
/** Orders with a day run on the autopilot; ones from before it keep their old card. */
const ordersTab = () => (!S.jobs.length ? `<h1>${SHOP.none[lang]}</h1>${btn('tab', 'home', t('browse'), 'pri')}` : `<h1>${t('orders')}</h1>${P.orders(S.jobs.filter((j) => j.on))}${S.jobs.filter((j) => !j.on).map(oldOrder).join('')}`);
const oldWork = (j) => `<article class="it">${jobHead(j)}${j.stage === 'active' ? btn('finish', j.id, t('finish'), 'pri') : ''}</article>`;
const P = platform({
  get lang() { return lang; }, get S() { return S; }, get info() { return info; }, get signed() { return signed(); }, signIn: () => signIn(), post: (b) => post(b), t: (k) => t(k), btn, esc, inr, opts, toast, isOpen, money: (j) => money(j), oldWork: (j) => oldWork(j),
  each: (u) => SHOP.each[u][lang], head: (id) => APP_HEADS[LANGS[lang]][id], twice: (k) => twice(k), armed: (k) => sure === k, saved: () => toast(t('saved')), go: (k) => { tab = k; sure = ''; scrollTo(0, 0); },
});

const kindName = (id) => SMB_KINDS.find((k) => smbId(k.id) === id)?.name[lang], packName = (id) => kindName(id) ?? business(id)?.name ?? id;
const place = (c) => `#${c.no}, ${c.lines.length && c.lines[0].name ? esc(c.lines.map((l) => `${l.qty} × ${l.name}`).join(', ')) : esc(c.area)}${c.sample ? ` <span class="tag">${t('practice')}</span>` : ''}`;
function caseCard(c) {
  const at = c.flow.indexOf(c.step), p = F.packs.find((x) => x.id === c.pack), held = c.jobId && c.step === 'pay' && !c.paid;
  const tools = p.blocked ? `<p class="note">${esc(p.blocked)}.</p>` : c.byHand ? `<p class="note">${t('byhand')}</p>` : !c.draft ? btn('prepare', c.id, t(working === c.id || c.working || drafting.has(c.id) ? 'preparing' : 'prepare'), 'pri', working === c.id || c.working || drafting.has(c.id) ? ' disabled' : '') : '';
  return `<article class="it" id="c-${esc(c.id)}" data-step="${c.step}" data-task="${esc(c.draft?.taskId ?? '')}"><div><div><h2>${esc(packName(c.pack))}</h2><p class="mut">${place(c)}</p></div>${c.late ? `<span class="bad">${t('late')}</span>` : ''}</div>${bars(at, c.flow.length)}<h3>${t('stepof')} ${at + 1}/${c.flow.length}: ${t(c.step)}</h3>${c.on || c.renews ? `<p>${c.on ? `${t('forday')}: <b>${day(c.on)}</b>` : ''}${c.on && c.renews ? '. ' : ''}${c.renews ? `${t('renews')}: <b>${day(c.renews)}</b>` : ''}</p>` : ''}${F.staff?.people.some((x) => x.on) ? `<label>${t('given')}<select data-give="${esc(c.id)}">${opts([['', t('choose')], ...F.staff.people.filter((x) => x.on || x.no === F.staff.jobs[c.id]).map((x) => [String(x.no), personName(x)])], String(F.staff.jobs[c.id] ?? ''))}</select></label>` : ''}
${c.draft ? `<h3>${t('draft')}</h3><pre class="draft" lang="${esc(c.draft.lang)}">${esc(c.draft.text)}</pre><div class="row">${btn('copy', c.id, t('copy'))}</div>` : tools}
${c.needs.length ? `<fieldset style="border:0;padding:0;margin:0"><legend><b>${t(c.step === 'pay' ? 'tick' : 'proof')}</b></legend>${c.needs.map((x) => `<label class="ck"><input type="checkbox" data-proof="${esc(c.id)}" value="${x.id}"><span${APP[x.id] ? '' : ' lang="en"'}>${APP[x.id] ? t(x.id) : esc(x.label)}</span></label>`).join('')}</fieldset>` : ''}
${F.bills && c.step === 'pay' ? btn('tab', 'bills', t('bills')) : ''}
${held ? `<p class="note">${t('unpaid')}</p>` : c.draft ? `${btn('approve', c.id, t('approve'), 'pri')}<p class="mut">${t('nosend')}</p>` : btn('self', c.id, t('self'))}${c.step === 'repeat' && c.months && F.business ? btn('renew', c.id, t('renew'), 'pri') : ''}
${c.draft ? `<div class="row"><label>${t('why')}<select id="b-${esc(c.id)}">${opts(REASONS.map((r) => [r, t(r)]))}</select></label>${btn('back', c.id, t('back'))}</div>` : ''}<div>${btn('stopcase', c.id, t(sure === c.id ? 'sure' : 'stopcase'), 'quiet')}</div></article>`;
}
const joinForm = () => `<h1>${t('bizh')}</h1><p>${t('bizp')}</p><form data-f="join"><label>${t('kind')}<select id="j-pack">${opts(SMB_KINDS.map((k) => [smbId(k.id), k.name[lang]]))}</select></label><label>${t('area')}<select id="j-area">${opts(AREAS.map((a) => [a, a]), 'Wakad')}</select></label><button class="pri">${t('join')}</button></form>`;
const priceList = () => `<form data-f="items"><h2>${t('list')}</h2><p class="mut">${t('listp')}</p>${[...F.items, { name: '', price: null }].map((x) => `<div class="price"><label>${t('itemname')}<input data-item maxlength="60" value="${esc(x.name)}"></label><label>${t('rupees')}<input data-price type="number" inputmode="numeric" min="0" value="${x.price ?? ''}"></label><label>${t('term')}<select data-months>${opts([['', t('once')], ...TERMS.map((m) => [String(m), t(`m${m}`)])], x.months ? String(x.months) : '')}</select></label>${F.bills.tax.status === 'regular' ? `<label>${t('hsn')}<input data-hsn inputmode="numeric" maxlength="8" value="${esc(x.hsn ?? '')}"></label><label>${t('rate')}<select data-rate>${opts([['', ''], ...RATES.map((r) => [String(r), String(r)])], x.rate === undefined ? '' : String(x.rate))}</select></label>` : ''}</div>`).join('')}<button>${t('save')}</button></form>`;
const TODAY_WORD = { late: 'late', job: 'forday', renew: 'renews', draft: 'tocheck', money: 'overdue' };
/** What needs the owner today. A case row jumps to its card; an unpaid invoice opens a reminder the owner sends. */
function todayList() {
  const rows = todayRows(F, F.today), shown = rows.slice(0, 12); if (!rows.length) return F.cases.length ? `<section class="today"><h2>${t('todayh')}</h2><p class="mut">${t('todaynone')}</p></section>` : '';
  return `<section class="today"><h2>${t('todayh')}</h2>${shown.map((r) => { const c = F.cases.find((x) => x.id === r.id), i = r.kind === 'money' ? F.bills.invoices.find((x) => x.id === r.id) : null;
    return `<div class="need"><span><b class="${r.kind === 'late' || r.kind === 'money' ? 'bad' : 'ok'}">${t(TODAY_WORD[r.kind])}${r.kind === 'renew' ? ` ${day(r.day)}` : ''}</b>${i ? `${esc(i.code)}: ${rs(i.owed)}` : `${place(c)}<small>${t(c.step)}${r.ready && r.kind !== 'draft' ? `. ${t('tocheck')}` : ''}</small>`}</span>${i ? `<a class="btn" href="${esc(remind(i))}" target="_blank" rel="noopener">${t('remindshort')}</a>` : btn('goto', r.id, t('openit'))}</div>`; }).join('')}${rows.length > shown.length ? `<p class="mut">${t('todaymore').replace('{n}', rows.length - shown.length)}</p>` : ''}</section>`;
}
const counts = () => `<div class="kpi"><div><b>${F.cases.filter((c) => c.draft).length}</b>${t('waiting')}</div><div><b${F.cases.some((c) => c.late) ? ' class="bad"' : ''}>${F.cases.filter((c) => c.late).length}</b>${t('late')}</div><div><b>${F.cases.length}</b>${t('openc')}</div></div>`;
const finished = () => F.finished.map((c) => `<p class="mut"><b>${esc(packName(c.pack))}</b> ${place(c)}: ${t(c.step)}</p>`).join('');
function bizTab() {
  if (!F.joined) return joinForm();
  const head = `<h1>${esc(kindName(F.joined.pack))}</h1>`;
  if (!F.business.on) return `${head}<div class="inst"><p>${t('mycode')}</p><h2 translate="no" style="letter-spacing:.08em">${esc(F.business.code)}</h2><p>${t('wait')}</p></div>${priceList()}`;
  return `${head}${todayList()}${counts()}<form data-f="mine"><h2>${t('newcase')}</h2><p class="mut">${F.business.live ? t('newp') : t('onlypractice')}</p>${Array.from({ length: Math.min(rows, F.items.length) }, (_, n) => `<div class="price"><label>${t('itemname')}<select data-line id="m-item${n || ''}">${opts(F.items.map((x) => [x.id, `${x.name}${x.price === null ? '' : `, ${inr(x.price)}`}`]), F.items[n]?.id)}</select></label><label>${t('howmany')}<input data-qty id="m-qty${n || ''}" type="number" inputmode="numeric" min="1" max="10000" value="1" required></label></div>`).join('')}${rows < Math.min(10, F.items.length) ? btn('another', '', t('another'), 'quiet') : ''}<label>${t('onday')}<input id="m-on" type="date" min="${F.staff.today}"></label><div class="row">${F.business.live ? `<button class="pri" value="real">${t('real')}</button>` : ''}<button value="sample">${t('trynew')}</button></div></form>${F.cases.map(caseCard).join('')}${finished()}${priceList()}`;
}
const casesTab = () => (F.business ? bizTab() : `<h1>${t('cases')}</h1>${todayList()}${counts()}
${F.members.length ? `<h2>${t('members')}</h2>${F.members.map((m) => `<article class="it"><div><div><h3 translate="no">${esc(m.code)}</h3><p class="mut">${esc(kindName(m.pack))}, ${esc(m.area)}</p></div>${btn('pilot', `${m.orgId}:${m.on ? 'off' : 'on'}`, t(m.on ? 'pause' : 'letin'), m.on ? '' : 'pri')}</div></article>`).join('')}` : ''}
${F.jobs.length ? `<h2>${t('newjobs')}</h2>${F.jobs.map((j) => `<article class="it"><div><div><h3 translate="no">${esc(business(j.biz).name)}</h3><p class="mut">${esc(j.area)}</p></div>${btn('start', j.id, t('start'), 'pri')}</div></article>`).join('')}` : ''}
${F.cases.map(caseCard).join('') || `<h2>${t('nocases')}</h2><p class="mut">${t('nocasesp')}</p>`}
<form data-f="practice"><h2>${t('trynew')}</h2><label>${t('service')}<select id="p-pack">${opts(F.packs.map((p) => [p.id, p.name]), 'frontdesk')}</select></label><label>${t('area')}<select id="p-area">${opts(AREAS.map((a) => [a, a]), 'Wakad')}</select></label><button>${t('start')}</button></form>${finished()}`);
const rs = (p) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`, day = (d) => `${d.slice(8)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const WHY = { wrong: 'wrong', returned: 'returned', cancelled: 'workcancelled' };
const waitCard = (c) => `<form class="it" data-f="bill" data-case="${esc(c.id)}"><div><div><h3>#${c.no} ${esc(c.lines.map((l) => `${l.qty} × ${l.name}`).join(', '))}</h3>${c.sample ? `<span class="tag">${t('practice')}</span>` : ''}</div></div>${c.lines.filter((l) => l.price === null).map((l) => `<label>${esc(l.name)}: ${t('agreed')}<input data-agreed="${esc(l.id)}" type="number" inputmode="numeric" min="1" required></label>`).join('')}${F.bills.tax.status === 'composition' ? '' : `<label class="ck"><input type="checkbox" name="inter"><span>${t('inter')}</span></label>`}<label class="ck"><input type="checkbox" name="b2b"><span>${t('b2b')}</span></label>${c.held ? `<p class="note">${t('held')}: ${rs(c.held)}</p>` : ''}<button class="pri">${t('makebill')}</button><details><summary>${t('advance')}</summary><div class="two"><label>${t('advamount')}<input name="adv" type="number" inputmode="numeric" min="1"></label><label>${t('method')}<select name="method">${opts(METHODS.map((m) => [m, t(m)]))}</select></label></div>${btn('advance', c.id, t('save'))}</details></form>`;
const advCard = (a) => `<article class="it"><div><div><h3 translate="no">${esc(a.code)}</h3><p class="mut">#${a.caseNo}, ${day(a.date)}</p></div><div style="text-align:end"><b>${rs(a.amount)}</b>${a.refund ? `<br><span class="mut">${t('returnedon')}: ${esc(a.refund.code)}</span>` : ''}</div></div><div class="row">${btn('paper', a.id, t('viewv'))}${a.free ? btn('refund', a.id, t(sure === `refund:${a.id}` ? 'suregive' : 'giveback')) : ''}</div></article>`;
const remind = (i) => `https://wa.me/?text=${encodeURIComponent(t('remindtext').replace('{code}', i.code).replace('{amount}', rs(i.owed).slice(1)).replace('{date}', day(i.dueOn)))}`;
const billCard = (i) => `<article class="it" data-bill="${esc(i.id)}"><div><div><h3 translate="no">${esc(i.code)}</h3><p class="mut">#${i.caseNo}, ${day(i.date)}${i.owed && !i.credit ? `. ${t('by')} ${day(i.dueOn)}` : ''}</p></div><div style="text-align:end"><b>${rs(i.total)}</b><br>${i.credit ? `<span class="mut">${t('cancelled')} ${esc(i.credit.code)}</span>` : i.owed ? `<span class="${i.overdue ? 'bad' : 'mut'}">${t(i.overdue ? 'overdue' : 'due')}: ${rs(i.owed)}</span>` : `<span class="tag">${t('settled')}</span>`}</div></div>${i.credit && i.payments.length ? `<p class="note">${t('refundit')} ${rs(i.payments.reduce((n, p) => n + p.amount, 0))}</p>` : ''}
<div class="row">${btn('paper', i.id, t('view'))}${i.owed && i.series === 'real' ? `<a class="btn" href="${esc(remind(i))}" target="_blank" rel="noopener">${t('remind')}</a>` : ''}</div>
${i.credit ? '' : `<details><summary>${t(i.owed ? 'gotpaid' : 'cancelbill')}</summary>${i.owed ? `<form data-f="paid" data-id="${esc(i.id)}"><div class="two"><label>${t('amountgot')}<input name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="${i.owed / 100}" value="${i.owed / 100}" required></label><label>${t('method')}<select name="method">${opts(METHODS.map((m) => [m, t(m)]))}</select></label></div><button class="pri">${t('save')}</button></form>` : ''}<div class="row"><label>${t('why')}<select id="w-${esc(i.id)}">${opts(Object.keys(CREDIT_REASONS).map((r) => [r, t(WHY[r])]))}</select></label>${btn('credit', i.id, t(sure === `credit:${i.id}` ? 'surecancel' : 'cancelbill'))}</div></details>`}</article>`;
const taxForm = () => { const x = F.bills.tax; return `<form data-f="tax"><h2>${t('taxh')}</h2><p class="mut">${t('taxp')}</p><label>${t('gst')}<select name="status">${opts(['none', 'regular', 'composition'].map((s) => [s, t(`st_${s}`)]), x.status)}</select></label><div class="two"><label>${t('letters')}<input name="prefix" maxlength="4" minlength="2" value="${esc(x.prefix)}" required></label><label>${t('paywhen')}<select name="days">${opts(DUE_DAYS.map((d) => [String(d), t(`d${d}`)]), String(x.days))}</select></label></div><label class="ck"><input type="checkbox" name="incl"${x.incl ? ' checked' : ''}><span>${t('incl')}</span></label><button>${t('save')}</button></form>`; };
const billsTab = () => { const b = F.bills, m = b.totals;
  return `<h1>${t('bills')}</h1><div class="kpi sums"><div><b>${rs(m.due)}</b>${t('due')}</div><div><b${m.overdue ? ' class="bad"' : ''}>${rs(m.overdue)}</b>${t('overdue')}</div><div><b>${rs(m.received)}</b>${t('received')}</div></div>${m.practice && b.invoices.length ? `<p class="note">${t('practicemoney')}</p>` : ''}
${b.waiting.length ? `<h2>${t('toinvoice')}</h2>${b.waiting.map(waitCard).join('')}` : ''}${b.invoices.length ? b.invoices.map(billCard).join('') : b.waiting.length ? '' : `<h2>${t('nobills')}</h2><p class="mut">${t('nobillsp')}</p>`}${b.advances.length ? `<h2>${t('advances')}</h2>${b.advances.map(advCard).join('')}` : ''}${b.more ? `<p class="mut">${t('older')}</p>` : ''}${[...b.invoices, ...b.advances].some((i) => i.series === 'real') ? btn('csv', '', t('csv')) : ''}${taxForm()}`; };
/** An invoice, or an advance shaped like one so the same page can print it. */
function docOf(id) {
  const i = F.bills.invoices.find((x) => x.id === id); if (i) return i;
  const a = F.bills.advances.find((x) => x.id === id); if (!a) return null;
  const back = a.refund; return { ...a, voucher: true, code: back ? back.code : a.code, against: back ? `${a.code}, ${day(a.date)}` : '', date: back ? back.date : a.date, dueOn: '', kind: a.kind === 'tax' ? (a.rate ? 'tax' : 'supply') : a.composition ? 'supply' : 'bill', b2b: false, total: a.amount, owed: 0, roundOff: a.amount - a.taxable - a.cgst - a.sgst - a.igst, payments: [], credit: null, title: back ? 'Refund voucher' : 'Receipt voucher', lines: [{ name: back ? 'Advance returned' : 'Advance received', qty: 1, hsn: '', rate: a.rate, taxable: a.taxable, cgst: a.cgst, sgst: a.sgst, igst: a.igst }] };
}
/** The printed page. It is in English, as an accountant will read it. */
const TITLE = { tax: 'Tax invoice', mixed: 'Invoice-cum-bill of supply', supply: 'Bill of supply', bill: 'Bill' };
function sheet(i) {
  const gst = i.kind === 'tax' || i.kind === 'mixed', p = (n) => (n / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 }), reg = i.kind !== 'bill', code = reg && i.lines.some((l) => l.hsn), who = (x, label) => `<div><p class="lbl">${label}</p><b>${esc(x.name) || '&nbsp;'}</b><p style="white-space:pre-line">${esc(x.address)}</p>${x.gstin && reg ? `<p>GSTIN: ${esc(x.gstin)}</p>` : ''}</div>`, c = i.credit, sums = [['Taxable value', i.taxable], ...(i.inter ? [['IGST', i.igst]] : [['CGST', i.cgst], ['SGST', i.sgst]])];
  return `<section class="sheet" lang="en">${i.composition ? '<p class="top">Composition taxable person, not eligible to collect tax on supplies</p>' : ''}${i.series === 'practice' ? '<p class="top"><b>PRACTICE ONLY. This is not an invoice.</b></p>' : ''}<h2>${i.title ?? (c ? 'Credit note' : TITLE[i.kind])}</h2>
<div class="cols">${who(seller, 'From')}<div><p>${c ? 'Credit note' : 'Number'}: <b>${esc(c ? c.code : i.code)}</b></p><p>Date: ${day(c ? c.date : i.date)}</p>${c ? `<p>Against: ${esc(i.code)}, ${day(i.date)}</p><p>Reason: ${CREDIT_REASONS[c.reason]}</p>` : i.voucher ? `${i.against ? `<p>Against: ${esc(i.against)}</p>` : ''}<p>Paid by: ${esc(APP[i.method][0])}</p>` : `<p>Payment due: ${day(i.dueOn)}</p>`}${gst ? `<p>Place of supply: ${esc(buyer.state)}</p><p>Reverse charge: No</p>` : ''}</div></div>${who(buyer, 'To')}
<table><thead><tr><th>Item</th>${code ? '<th>HSN/SAC</th>' : ''}<th>Qty</th><th>${gst ? 'Taxable ₹' : 'Amount ₹'}</th>${gst ? `<th>GST</th><th>Tax ₹</th>` : ''}</tr></thead><tbody>${i.lines.map((l) => `<tr><td>${esc(l.name)}</td>${code ? `<td>${esc(l.hsn)}</td>` : ''}<td>${l.qty}</td><td>${p(l.taxable)}</td>${gst ? `<td>${l.rate}%</td><td>${p(l.cgst + l.sgst + l.igst)}</td>` : ''}</tr>`).join('')}</tbody></table>
<div class="tot">${gst ? sums.map(([k, v]) => `<p><span>${k}</span><span>${p(v)}</span></p>`).join('') : ''}${i.roundOff ? `<p><span>Rounding</span><span>${p(i.roundOff)}</span></p>` : ''}<p><b>Total</b><b>₹${p(i.total)}</b></p>${!c && i.payments.length ? `<p><span>Received</span><span>${p(i.total - i.owed)}</span></p><p><b>Still due</b><b>₹${p(i.owed)}</b></p>` : ''}</div><p class="sign">For ${esc(seller.name)}<br><br><br>Authorised signature</p></section>`;
}
function paperView() {
  const i = docOf(paper), reg = i.kind !== 'bill', f = (o, k, v, label, more = '') => `<label>${label}<${k === 'address' ? 'textarea rows="2"' : 'input'} data-${o}="${k}" maxlength="${k === 'address' ? 200 : k === 'gstin' ? 15 : 80}"${more}${k === 'address' ? `>${esc(v)}</textarea>` : ` value="${esc(v)}">`}</label>`, caps = ' autocapitalize="characters" autocomplete="off"';
  return `<div class="noprint stack">${btn('unpaper', '', t('close'))}<form data-f="print"><h2>${t('seller')}</h2><p class="mut">${t('sellerp')}</p>${f('seller', 'name', seller.name, t('legal'))}${f('seller', 'address', seller.address, t('address'))}${reg ? f('seller', 'gstin', seller.gstin, t('gstin'), caps) : ''}<h2>${t('buyer')}</h2><p class="mut">${t('buyerp')}</p>${f('buyer', 'name', buyer.name, t('legal'), ' autocomplete="off"')}${f('buyer', 'address', buyer.address, t('address'), ' autocomplete="off"')}${reg && i.b2b ? f('buyer', 'gstin', buyer.gstin, t('gstin'), caps) : ''}${i.kind === 'tax' || i.kind === 'mixed' ? f('buyer', 'state', buyer.state, t('state'), ' autocomplete="off"') : ''}<button class="pri">${t('print')}</button></form></div><div id="sheet">${sheet(i)}</div>`;
}
const staffTab = () => { const s = F.staff, on = s.people.filter((p) => p.on), d = s.days[markDay] ? markDay : s.today, marks = s.days[d];
  return `<h1>${t('staff')}</h1><p class="mut">${t('staffp')}</p>${on.length ? `<form data-f="day"><h2>${t('stafftoday')}</h2><label>${t('dayof')}<select id="s-day">${opts(Object.keys(s.days).map((x) => [x, day(x)]), d)}</select></label>${on.map((p) => `<label class="att"><span>${esc(personName(p))}<small>${t(`w_${p.work}`)}</small></span><select data-mark="${p.no}">${opts([...(marks[p.no] ? [] : [['', t('notmarked')]]), ...MARKS.map((m) => [m, t(m)])], marks[p.no] ?? '')}</select></label>`).join('')}<button class="pri">${t('saveday')}</button></form><h2>${t('thismonth')}</h2>` : `<h2>${t('nostaff')}</h2>`}
${s.people.map((p) => `<article class="it"><div><div><h3>${esc(personName(p))}</h3><p class="mut">${t(`w_${p.work}`)}${p.on ? '' : `. ${t('left')}`}</p></div>${btn('staffoff', `${p.no}:${p.on ? 'off' : 'on'}`, t(p.on ? 'left' : 'backagain'), 'quiet')}</div><p>${MARKS.map((m) => `${t(m)}: <b>${p.count[m]}</b>`).join(' &nbsp; ')}</p><label>${t('legal')}<input data-name="${p.no}" maxlength="40" autocomplete="off" value="${esc(names[p.no] ?? '')}"></label></article>`).join('')}
${s.people.length ? btn('monthfile', '', t('monthfile')) : ''}<form data-f="person"><h2>${t('addperson')}</h2><label>${t('legal')}<input id="s-name" maxlength="40" autocomplete="off"></label><label>${t('workkind')}<select id="s-work">${opts(WORK.map((x) => [x, t(`w_${x}`)]))}</select></label><button>${t('addperson')}</button></form>`; };
const aiTab = () => `<h1>${t('aih')}</h1><form data-f="ai"><h2>${t('autoh')}</h2><p class="mut">${t('autop')}</p><label class="ck"><input type="checkbox" name="auto"${F.ai.auto ? ' checked' : ''}><span>${t('autoon')}</span></label><label>${t('draftlang')}<select name="lang">${opts(LANGS.map((l, i) => [l, NAMES[i]]), F.ai.lang)}</select></label><button class="pri">${t('save')}</button></form><h2>${t('spendh')}</h2><p class="mut">${t('aip')}</p><div class="inst">${F.allStopped ? `<h2 class="bad">${t('alloff')}</h2>${btn('switch', 'all:on', t('startall'), 'pri')}` : `<p>${t('allp')}</p>${btn('switch', 'all:off', t(sure === 'all:off' ? 'sure' : 'stopall'))}`}</div>
${F.packs.map((p) => `<article class="it"><div><div><h2>${esc(packName(p.id))}</h2><p class="mut">$${p.used.toFixed(2)} ${t('used')} $${p.budget}${p.warn ? `. <span class="bad">${t('near')}</span>` : ''}</p>${p.locked ? `<p class="mut">${t('locked')}</p>` : ''}</div>${btn('switch', `${p.id}:${p.stopped ? 'on' : 'off'}`, t(p.stopped ? 'on' : 'stop'), p.stopped ? 'pri' : '')}</div>${F.business ? '' : `<div class="row"><label>${t('limit')}<input id="u-${p.id}" type="number" inputmode="numeric" min="1" max="100" value="${p.budget}"></label>${btn('budget', p.id, t('save'))}</div>`}</article>`).join('')}`;
const meTab = () => `<h1>${t('account')}</h1><p translate="no">${esc(S.label ?? '')}</p>${S.admin ? `<p class="mut">${t('deskp')}</p>` : ''}${P.helpCard()}${S.admin ? `<a class="btn" href="/local/desk">${t('desk')}</a>` : ''}${S.offers.length ? '' : P.earn()}<div class="row">${btn('out', '', t('out'))}</div>`;

const signed = () => Boolean(session || sample);
const shownTabs = () => ['home', ...(S?.board ? ['control'] : []), ...(S && (F?.business?.on || S.board) && !S.jobs.length ? [] : ['orders']), ...(S?.work.length || S?.offers.length || tab === 'work' ? ['work'] : []), ...(F ? ['cases', ...(F.business?.on ? ['bills', 'staff'] : []), ...(!F.business || F.business.on ? ['ai'] : [])] : []), 'me'];
function draw() {
  document.documentElement.lang = LANGS[lang];
  const tabs = shownTabs(); if (!tabs.includes(tab)) tab = 'home';
  const body = failed ? `<h1>${t('offline')}</h1>${btn('retry', '', t('retry'), 'pri')}` : tab === 'home' ? homeTab() : !signed() ? signIn() : !S ? `<p class="mut" role="status">${t('loading')}</p>` : { orders: ordersTab, work: P.workView, control: P.controlView, cases: casesTab, bills: paper && F?.bills && docOf(paper) ? paperView : billsTab, staff: staffTab, ai: aiTab, me: meTab }[tab]();
  $('#app').innerHTML = `${sample ? `<div class="sample"><div class="w"><span>Preview with sample records. Nothing is sent or saved.</span><select id="role" aria-label="Look as">${opts([['business', 'Small business'], ['owner', 'SIXXAB owner'], ['customer', 'Customer'], ['partner', 'Partner']], role)}</select></div></div>` : ''}<header><div class="w"><a class="sx-logo" href="/local/app" aria-label="SIXXAB Homsaya">${lockupLogo()}</a><select id="lang" aria-label="${t('lang')}">${opts(LANGS.map((l, i) => [l, NAMES[i]]), LANGS[lang])}</select></div></header><main class="w stack">${body}</main>`;
  nav();
}
/** The tabs at the foot of the screen, with the number of cases that need the owner. */
function nav() {
  const tabs = shownTabs(), dot = { control: S?.board?.attention.length, work: S?.asked?.length, orders: S?.jobs.filter((j) => j.needsYes).length }, todo = F && (!F.business || F.business.on) ? F.cases.filter((c) => c.draft || c.late).length + F.jobs.length : 0;
  $('#nav').innerHTML = `<div class="w">${tabs.map((k) => `<button type="button" data-a="tab" data-id="${k}"${k === tab ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>${t(k === 'cases' && F.business ? 'biz' : k)}${k === 'cases' && todo ? `<i>${todo}</i>` : dot[k] ? `<i>${dot[k]}</i>` : ''}</button>`).join('')}</div>`;
}

/** Visitors browse without an account, so only a signed-in person's calls carry a token. */
const read = async (u) => { if (session) return api(u); const r = await fetch(u); if (!r.ok) throw new Error(t('fail')); return r.json(); };
async function load() {
  recallSeller(); try { names = JSON.parse(localStorage.getItem(staffKey())) ?? {}; } catch { names = {}; }
  if (sample) { [S, info, F] = [await sample.get(), sample.info(), await sample.flow()]; return; }
  [S, info] = await Promise.all([read('/api/local'), read('/api/sector?s=local')]); setFlow(session ? await api('/api/flow').catch(() => null) : null);
}
const post = async (b) => { const r = sample ? await sample.post(b) : await api('/api/local', { method: 'POST', body: JSON.stringify(b) }); if (r.state) S = r.state; return r; };
const sendFlow = async (b) => (sample ? await sample.flowPost(b) : await api('/api/flow', { method: 'POST', body: JSON.stringify(b) })).state;
/** What may put a case on a step that the AI should draft without being asked. */
const MOVES = ['start', 'approve', 'back', 'renew'];
const flow = async (b) => {
  const was = new Map((F?.cases ?? []).map((c) => [c.id, `${c.step}${c.back.length}`])); setFlow(await sendFlow(b));
  if (MOVES.includes(b.action)) for (const c of F.cases) if (c.auto && was.get(c.id) !== `${c.step}${c.back.length}`) draftSoon(c.id, c.step);
};
const idle = async () => { while (busy) await new Promise((r) => setTimeout(r, 200)); };
/** Drafts one step in the background, then refreshes only what changed, so nothing the owner is typing is lost. */
async function draftSoon(id, step) {
  if (drafting.has(id)) return; drafting.add(id); const who = session ?? sample;
  await sendFlow({ action: 'prepare', id, step, auto: true }).catch(() => undefined); // a stop switch or a used-up limit shows on the card itself
  drafting.delete(id); await idle(); if ((session ?? sample) !== who) return;
  let fresh = null, asked = -1;
  for (let n = 0; n < 5 && asked !== rev; n += 1) { asked = rev; fresh = await (sample ? sample.flow() : api('/api/flow')).catch(() => null); await idle(); }
  if (!fresh || asked !== rev || (session ?? sample) !== who) return;
  setFlow(fresh); const c = caseOf(id); patch(`#c-${CSS.escape(id)}`, c ? caseCard(c) : ''); patch('.today', todayList()); patch('.kpi:not(.sums)', counts()); nav();
  if (c?.draft && tab === 'cases') toast(t('draftready').replace('{no}', c.no));
}
/** Redraws one part of the page, keeping its ticks and choices. A part the owner is using is left alone. */
function patch(where, html) {
  const el = tab === 'cases' && document.querySelector(where); if (!el || el.contains(document.activeElement)) return;
  const ticks = [...el.querySelectorAll('[data-proof]:checked')].map((x) => x.value), why = el.querySelector('select[id^="b-"]')?.value; el.outerHTML = html; const now = document.querySelector(where); if (!now) return;
  for (const x of now.querySelectorAll('[data-proof]')) x.checked = ticks.includes(x.value); const s = now.querySelector('select[id^="b-"]'); if (s && why) s.value = why;
}
/** Hands a text file to the phone. */
function save(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); }
const caseOf = (id) => F.cases.find((c) => c.id === id);
/** True on the second tap of the same button. */
const twice = (k) => { if (sure === k) { sure = ''; return true; } sure = k; return false; };
/** Sends the step and draft the owner is looking at, which the server checks, never a newer one that has just arrived. */
async function move(action, id, more = {}) { const { step, task } = document.getElementById(`c-${id}`).dataset, proof = [...document.querySelectorAll(`[data-proof="${CSS.escape(id)}"]:checked`)].map((x) => x.value); 
  try { await flow({ action, id, step, taskId: task || undefined, proof, ...more }); }
  catch (e) { // refused because the case changed elsewhere: show it as it is now, and keep the ticks otherwise
    await load().catch(() => undefined); const c = F && caseOf(id); if (!c || c.step !== step || (c.draft?.taskId ?? '') !== task) draw(); throw e;
  }
  toast(t('saved')); }
const FORMS = {
  ...P.forms,
  async email() { const v = $('#l-email').value.trim(); if (!isEmail(v)) throw new Error(t('fail')); await sendEmailCode(v); codeFor = v; },
  async code() { session = await verifyEmailCode(codeFor, $('#l-code').value.trim()); codeFor = ''; await load(); },
  async join() { await flow({ action: 'join', pack: $('#j-pack').value, area: $('#j-area').value }); toast(t('saved')); scrollTo(0, 0); },
  async items() { const [titles, prices, hsns, rates, terms] = ['item', 'price', 'hsn', 'rate', 'months'].map((k) => [...document.querySelectorAll(`[data-${k}]`)]), old = (i) => F.items[i] ?? {}; await flow({ action: 'items', items: titles.map((x, i) => ({ months: terms[i].value, name: x.value, price: prices[i].value === '' ? null : Number(prices[i].value), hsn: hsns[i]?.value ?? old(i).hsn, rate: rates[i] ? rates[i].value : old(i).rate })).filter((x) => x.name.trim()) }); toast(t('saved')); },
  async mine(e) { const qtys = [...e.target.querySelectorAll('[data-qty]')]; await flow({ action: 'start', lines: [...e.target.querySelectorAll('[data-line]')].map((x, n) => ({ item: x.value, qty: Number(qtys[n].value) })), on: $('#m-on').value, sample: e.submitter?.value !== 'real' }); rows = 1; toast(t('saved')); },
  async tax(e) { const d = new FormData(e.target); await flow({ action: 'tax', status: d.get('status'), prefix: d.get('prefix'), days: Number(d.get('days')), incl: d.has('incl') }); toast(t('saved')); },
  async bill(e) { const d = new FormData(e.target); await flow({ action: 'invoice', id: e.target.dataset.case, inter: d.has('inter'), b2b: d.has('b2b'), prices: Object.fromEntries([...e.target.querySelectorAll('[data-agreed]')].map((x) => [x.dataset.agreed, Number(x.value)])) }); toast(t('saved')); },
  async paid(e) { const d = new FormData(e.target); await flow({ action: 'paid', id: e.target.dataset.id, amount: Number(d.get('amount')), method: d.get('method') }); toast(t('saved')); },
  async print() { const i = docOf(paper), lack = missingForPrint(i, seller, buyer); if (lack.length) throw new Error(t(`m_${lack[0]}`)); const was = document.title; document.title = (i.credit?.code ?? i.code).replaceAll('/', '-'); window.print(); document.title = was; return false; },
  async person() { const name = $('#s-name').value.trim(); await flow({ action: 'staff_add', work: $('#s-work').value }); if (name) keepNames({ ...names, [Math.max(...F.staff.people.map((p) => p.no))]: name }); toast(t('saved')); },
  async day() { const d = $('#s-day').value, marks = Object.fromEntries([...document.querySelectorAll('[data-mark]')].filter((x) => x.value).map((x) => [x.dataset.mark, x.value])); await flow({ action: 'staff_day', day: d, marks }); markDay = d; toast(t('saved')); },
  async ai(e) { const d = new FormData(e.target); await flow({ action: 'ai', auto: d.has('auto'), lang: d.get('lang') }); toast(t('saved')); },
  async practice() { await flow({ action: 'start', pack: $('#p-pack').value, area: $('#p-area').value }); toast(t('saved')); },
};
const TAPS = {
  ...P.taps,
  tab: (id) => { P.close(); tab = id; sure = ''; paper = ''; buyer = { ...EMPTY }; scrollTo(0, 0); }, async retry() { await load(); failed = false; },
  async install() { if (!prompt) { how = true; return; } const p = prompt; prompt = null; await p.prompt(); },
  async out() { forgetPhone(); P.forget(); names = {}; seller = { ...EMPTY }; buyer = { ...EMPTY }; paper = ''; await signOut(); session = null; setFlow(null); tab = 'home'; if (!sample) await load(); },
  async stop(id) { if (twice(id)) await post({ action: 'stop', id }); }, async finish(id) { await post({ action: 'finish', id }); toast(t('saved')); },
  async pay(id) { const r = await post({ action: 'pay', id }); if (r.url) { if (!PAGE.test(r.url)) throw new Error(t('fail')); location.assign(r.url); } },
  async check(id) { const r = await post({ action: 'pay_check', id }); toast(t(!r.paid ? 'waiting' : S.jobs.find((j) => j.id === id)?.paid?.mode === 'live' ? 'paid' : 'test')); },
  async start(id) { await flow({ action: 'start', jobId: id }); toast(t('saved')); },
  async prepare(id) { working = id; draw(); try { await flow({ action: 'prepare', id, step: caseOf(id).step }); } catch (e) { await load().catch(() => {}); working = ''; draw(); throw e; } working = ''; },
  async copy(id) { await navigator.clipboard.writeText(document.querySelector(`#c-${CSS.escape(id)} .draft`).textContent); toast(t('copied')); return false; },
  approve: (id) => move('approve', id, { how: 'draft' }), self: (id) => move('approve', id, { how: 'self' }),
  back: (id) => move('back', id, { reason: document.getElementById(`b-${id}`).value }), async stopcase(id) { if (twice(id)) await move('stop', id); },
  async switch(id) { const [scope, to] = id.split(':'); if (id === 'all:off' && !twice(id)) return; await flow({ action: 'switch', scope, on: to === 'on' }); toast(t('saved')); },
  async pilot(id) { const [orgId, to] = id.split(':'); await flow({ action: 'pilot', orgId, on: to === 'on' }); toast(t('saved')); },
  paper: (id) => { paper = id; buyer = { ...EMPTY, state: docOf(id).inter ? '' : 'Maharashtra (27)' }; scrollTo(0, 0); }, unpaper: () => { paper = ''; buyer = { ...EMPTY }; },
  async for(id) { forWho = id; },
  goto(id) { document.getElementById(`c-${id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return false; },
  async want(id) {
    myArea = $('#w-area').value; if (!S.label) { tab = 'me'; toast(t('wantin')); return; }
    await post({ action: 'want', need: id, area: myArea }); toast(t('wanted'));
  },
  async another() { const kept = [...document.querySelectorAll('[data-line],[data-qty],#m-on')].map((x) => [x.id, x.value]); rows += 1; draw(); for (const [id, v] of kept) document.getElementById(id).value = v; return false; },
  async renew(id) { await flow({ action: 'renew', id, step: 'repeat' }); toast(t('saved')); },
  async advance(id) { const f = document.querySelector(`[data-f=bill][data-case="${CSS.escape(id)}"]`); await flow({ action: 'advance', id, amount: Number(f.elements.adv.value), method: f.elements.method.value, inter: Boolean(f.elements.inter?.checked) }); toast(t('saved')); },
  async refund(id) { if (!twice(`refund:${id}`)) { document.querySelector(`[data-a=refund][data-id="${CSS.escape(id)}"]`).textContent = t('suregive'); return false; } await flow({ action: 'refund', id }); toast(t('saved')); },
  async staffoff(id) { const [no, to] = id.split(':'); await flow({ action: 'staff_off', no: Number(no), on: to === 'on' }); toast(t('saved')); },
  monthfile() { const s = F.staff, safe = (x) => { const v = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x; return `"${v.replaceAll('"', '""')}"`; }, line = (p, m, c) => [m, p.no, safe(names[p.no] ?? ''), APP[`w_${p.work}`][0], ...MARKS.map((k) => c[k])].join(','); save('attendance.csv', `\ufeffMonth,Number,Name,Work,Present,Half day,Absent,Leave\r\n${s.people.flatMap((p) => [line(p, s.before, p.last), line(p, s.month, p.count)]).join('\r\n')}\r\n`); return false; },
  async credit(id) { if (!twice(`credit:${id}`)) { document.querySelector(`[data-a=credit][data-id="${CSS.escape(id)}"]`).textContent = t('surecancel'); return false; } await flow({ action: 'credit', id, reason: document.getElementById(`w-${id}`).value }); toast(t('saved')); },
  async csv() { const { invoices, advances } = sample ? await sample.bills() : await api('/api/flow?bills=all'); save('invoices.csv', billsCsv(invoices, advances)); return false; },
  async budget(id) { await flow({ action: 'budget', pack: id, usd: Number($(`#u-${id}`).value) }); toast(t('saved')); },
};
let busy = false;
/** Runs one tap at a time. A tap that returns false leaves the page as it is, so ticked boxes stay ticked. */
async function run(work) { if (busy) return; busy = true; let keep = false; try { keep = (await work()) === false; } catch (e) { toast(navigator.onLine ? e?.message || t('fail') : t('offline')); keep = true; } busy = false; if (!keep) draw(); }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) run(() => TAPS[b.dataset.a](b.dataset.id)); });
document.addEventListener('submit', (e) => { e.preventDefault(); run(() => FORMS[e.target.dataset.f](e)); });
document.addEventListener('change', (e) => {
  if (P.change(e)) { draw(); return; }
  if (e.target.id === 'lang') { P.keepTyped(); lang = LANGS.indexOf(e.target.value); try { localStorage.setItem(KEY, e.target.value); } catch { /* storage can be blocked */ } draw(); }
  if (e.target.id === 's-day') { markDay = e.target.value; draw(); }
  if (e.target.dataset.name) keepNames({ ...names, [e.target.dataset.name]: e.target.value.trim() });
  if (e.target.dataset.give && e.target.value) run(async () => { await flow({ action: 'staff_assign', id: e.target.dataset.give, no: Number(e.target.value) }); toast(t('saved')); });
  if (e.target.id === 'role') run(async () => { role = e.target.value; sample.as(role); await load(); tab = { business: 'cases', owner: 'control', customer: 'home', partner: 'work' }[role]; });
});
document.addEventListener('input', (e) => {
  const d = e.target.dataset, k = d.seller ?? d.buyer; if (!k || !paper) return;
  const v = k === 'gstin' ? e.target.value.toUpperCase().trim() : e.target.value;
  if (d.seller) { seller = { ...seller, [k]: v }; try { localStorage.setItem(sellerKey(), JSON.stringify(seller)); } catch { /* storage can be blocked */ } } else buyer = { ...buyer, [k]: v };
  $('#sheet').innerHTML = sheet(docOf(paper));
});
/** Looks again when the person comes back to the app, and every minute while an order or offer is moving, unless they are typing. */
async function refresh() {
  const moving = S && (S.asked?.length || S.jobs.some((j) => j.on && j.stage !== 'done' && j.stage !== 'stopped') || S.offers?.some((p) => p.status === 'approved')), typing = document.activeElement?.matches('input,select,textarea') || [...document.querySelectorAll('main form :is(input,textarea)')].some((x) => x.type !== 'checkbox' && x.value !== x.defaultValue);
  if (!session || sample || busy || document.hidden || !moving || typing || !['orders', 'work', 'control'].includes(tab)) return;
  const was = JSON.stringify(S), fresh = await read('/api/local').catch(() => null); if (fresh && !busy && JSON.stringify(S) === was && JSON.stringify(fresh) !== was) { S = fresh; draw(); }
}
document.addEventListener('visibilitychange', refresh); setInterval(refresh, 60_000);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; }); addEventListener('appinstalled', () => { prompt = null; draw(); });
(async () => {
  if (LOCAL_PREVIEW) { sample = await samplePortal(); sample.as(role); await load(); return draw(); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/local/app-sw.js', { scope: '/local/' }).catch(() => undefined);
  draw();
  const want = new URLSearchParams(location.search); P.open(want.get('buy')); if (want.has('buy')) draw();
  session = (await sessionFromRedirect()) ?? (await getSession()); await load();
  // A business owner opens on today's cases, the SIXXAB owner on Control, a provider on work. A link from the web catalogue or a payment wins.
  if (['orders', 'work'].includes(want.get('tab')) || want.get('order')) tab = want.get('order') ? 'orders' : want.get('tab'); else if (!want.has('buy')) tab = S.board ? 'control' : F?.joined ? 'cases' : S.asked?.length || S.work.length ? 'work' : 'home';
  if (location.search) history.replaceState(null, '', location.pathname); draw();
  if (session && want.get('order')) { await TAPS.check(want.get('order')); draw(); }
})().catch(() => { failed = true; draw(); });
