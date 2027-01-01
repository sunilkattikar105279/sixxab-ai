// Ordering, providing and control inside the Homsaya app: the catalogue and checkout, the order a customer follows, the work a provider
// takes, and the one screen the owner needs. The server decides everything again (core/local-desk.ts); these screens only ask.
import { AREAS, BUSINESSES, business } from '../../core/local.js';
import { CATALOG, basketTotal } from '../../core/local-catalog.js';
import { ASK_MAX, BOOK_DAYS, MAX_CODE_TRIES, PERSON_NOW, WINDOWS, WINDOW_HOURS, bookable, indiaTime } from '../../core/fulfil.js';
import { SHARE_TEXT } from '../../core/local-people.js';
import { OWN_TEAM } from '../../core/local-desk.js';
import { mark } from '../../scripts/local-art.mjs';
import { PLAT } from './local-platform-words.js';

const DAY = 86_400_000, $ = (q) => document.querySelector(q);
const indiaDay = (ms) => new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 10), windowOf = (slot) => WINDOWS.indexOf(slot);
/** Where an order is, as one word key and how far along the five steps it is. Works on a person's own order and on the owner's list. */
export function statusOf(j, now = Date.now()) {
  if (j.stage === 'stopped') return ['x_stop', -1]; if (j.stage === 'done') return ['x_done', 4];
  if (j.step === 'started') return ['x_work', 3]; if (j.step === 'onway') return ['x_way', 2]; if (j.step === 'accepted') return ['x_taken', 1];
  if (j.stage === 'active') return ['x_work', 3]; if (j.stage === 'new') return ['x_price', 0]; if (j.needsYes) return ['x_yes', 0];
  if (j.asking || j.offer) return ['x_ask', 0]; if (OWN_TEAM.includes(j.biz)) return ['x_team', 0];
  return [now > indiaTime(j.on, WINDOW_HOURS[j.slot][0]) ? 'x_over' : 'x_find', 0];
}

/** `app` gives: lang, S, info, signed, signIn(), post(b), t(key), btn, esc, inr, opts, toast, twice(key), armed(key), money(j), isOpen(id), redraw(). */
export function platform(app) {
  const { btn, esc, inr, opts, toast } = app, t = (k) => (PLAT[k] ? PLAT[k][app.lang] : app.t(k)), L = () => ['en', 'hi', 'mr'][app.lang];
  let biz = '', paying = false, panel = '', helpFor = null, answer = null, form = {};
  const slotName = (s) => (windowOf(s) < 0 ? s : t(`w${windowOf(s)}`)), when = (j) => (j.on ? `${new Date(`${j.on}T00:00:00Z`).toLocaleDateString(['en-IN', 'hi-IN', 'mr-IN'][app.lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}, ${slotName(j.slot)}` : slotName(j.slot));
  const itemOf = (b, id) => CATALOG[b].find((i) => i.id === id), itemName = (b, id) => itemOf(b, id)?.name[app.lang] ?? id, tel = (p) => `tel:${String(p).replace(/[^\d+]/g, '')}`;

  // ---------- baskets: one for each service, kept for this tab only, shared with the service's web catalogue ----------
  const key = (b) => `homsaya-basket-${b}`;
  const basketOf = (b) => { try { const x = JSON.parse(sessionStorage.getItem(key(b))) ?? {}; return Object.fromEntries(CATALOG[b].filter((i) => Number.isInteger(x[i.id]) && x[i.id] > 0).map((i) => [i.id, Math.min(x[i.id], i.max)])); } catch { return memory[b] ?? {}; } };
  const memory = {}, keep = (b, next) => { memory[b] = Object.fromEntries(Object.entries(next).filter(([, q]) => q > 0)); try { sessionStorage.setItem(key(b), JSON.stringify(memory[b])); } catch { /* storage can be blocked */ } };
  const linesOf = (b) => { const x = basketOf(b); return CATALOG[b].filter((i) => x[i.id]).map((i) => ({ id: i.id, qty: x[i.id], price: i.price })); };
  const sum = (lines) => { const { total, quote } = basketTotal(lines); return `${total ? inr(total) : ''}${quote ? `${total ? ` <small>${app.t('plus')}</small>` : app.t('later')}` : ''}`; };
  const list = (b, lines) => `<ul class="lines">${lines.map((l) => `<li><span>${l.qty} × ${esc(itemName(b, l.id))}</span><span>${l.price === null ? app.t('later') : inr(l.price * l.qty)}</span></li>`).join('')}</ul>`;

  // ---------- the customer: choose, book, follow ----------
  const card = (i) => { const q = basketOf(biz)[i.id] ?? 0, n = esc(i.name[app.lang]);
    return `<article class="item"><div><h3>${n}</h3><p class="mut">${esc(i.about[app.lang])}</p><p>${i.price === null ? app.t('later') : `<b>${inr(i.price)}</b> ${app.each(i.unit)}`}</p></div>${q ? `<div class="qty">${btn('less', i.id, '−', '', ` aria-label="${app.t('less')}: ${n}"`)}<input type="number" inputmode="numeric" min="0" max="${i.max}" value="${q}" data-q="${i.id}" aria-label="${app.t('count')}: ${n}">${btn('more', i.id, '+', '', ` aria-label="${app.t('more')}: ${n}"${q >= i.max ? ' disabled' : ''}`)}</div>` : btn('more', i.id, app.t('add'), 'pri', ` aria-label="${app.t('add')}: ${n}"`)}</article>`; };
  const lockup = (b) => `<div class="lock" style="background:${b.bg};--a:${b.accent}">${mark(b.id === 'homsaya' ? 'help' : b.id)}<div><h1 translate="no">${esc(b.name)}</h1><p>${esc(app.head(b.id))}</p></div></div>`;
  function shopView() {
    const b = business(biz), lines = linesOf(biz), open = app.isOpen(biz);
    if (paying && lines.length && open) return checkoutView(b, lines);
    return `${btn('leave', '', `← ${t('back2')}`, 'quiet')}${lockup(b)}${open || !app.S ? '' : `<p class="note">${t('shutone')}</p>`}<div>${CATALOG[biz].map(card).join('')}</div>${lines.length ? `<div class="bar"><div class="w"><p><span class="mut">${app.t('total')}</span><b>${sum(lines)}</b></p>${open ? btn('checkout', '', app.t('next'), 'pri') : ''}</div></div>` : ''}`;
  }
  const slots = (day, v) => { const free = WINDOWS.filter((w) => bookable(day, w)); return free.length ? opts(free.map((w) => [w, slotName(w)]), v) : `<option value="">${t('notime')}</option>`; };
  const firstDay = () => Array.from({ length: 3 }, (_, i) => indiaDay(Date.now() + i * DAY)).find((d) => WINDOWS.some((w) => bookable(d, w)));
  const dayFields = (day, slot) => `<div class="two"><label>${t('dayw')}<input id="o-on" type="date" required min="${firstDay()}" max="${indiaDay(Date.now() + (BOOK_DAYS - 1) * DAY)}" value="${day}"></label><label>${t('timew')}<select id="o-slot" required>${slots(day, slot)}</select></label></div>`;
  const consent = (kind) => `<label class="ck"><input id="o-ok" type="checkbox" required><span>${esc(app.info.consent[L()])} ${esc(SHARE_TEXT[kind][L()])}</span></label>`;
  const who = (name) => `<div class="two"><label>${name}<input id="o-name" autocomplete="name" maxlength="80" required value="${esc(form.name)}"></label><label>${app.t('phone')}<input id="o-phone" type="tel" autocomplete="tel" maxlength="18" required value="${esc(form.phone)}"></label></div>`;
  const checkoutView = (b, lines) => `${btn('unpay', '', `← ${t('change')}`, 'quiet')}<h1>${t('checkout')}</h1><div class="inst" style="justify-items:stretch"><b translate="no">${esc(b.name)}</b>${list(biz, lines)}<p class="sumline"><span>${app.t('total')}</span><b>${sum(lines)}</b></p><p class="mut">${t(basketTotal(lines).quote ? 'pricelater' : 'paylater')}</p></div>
${!app.signed ? app.signIn() : `<form data-f="order"><label>${app.t('area')}<select id="o-area">${opts(AREAS.map((a) => [a, a]), form.area)}</select></label><label>${t('addressline')}<textarea id="o-address" rows="2" minlength="8" maxlength="160" autocomplete="street-address" placeholder="${t('addressp')}" required>${esc(form.address)}</textarea></label>${dayFields(form.on && form.on >= firstDay() ? form.on : firstDay(), form.slot)}${who(app.t('name'))}${b.buyer === 'parent' ? `<label class="ck"><input id="o-parent" type="checkbox" required><span>${app.t('parent')}</span></label>` : ''}${consent('job')}<button class="pri">${t('place2')}</button></form>`}`;

  const progress = (n) => (n < 0 ? '' : `<div class="prog" aria-hidden="true">${Array.from({ length: 5 }, (_, i) => `<s class="${i <= n ? 'on' : ''}"></s>`).join('')}</div>`);
  const late = (j) => j.stage === 'active' && j.step && j.step !== 'started' && Date.now() > indiaTime(j.on, WINDOW_HOURS[j.slot][1]);
  const canMove = (j) => j.stage !== 'done' && j.stage !== 'stopped' && (j.stage !== 'active' || j.step === 'accepted');
  const issueLine = (j) => (!j.issue || j.issue.state === 'closed' ? '' : `<div class="note"><b>${t(`p_${j.issue.kind}`)}</b>. ${t(j.issue.state === 'answered' ? 'i_answered' : PERSON_NOW.includes(j.issue.kind) ? 'i_person' : 'i_prov')}<div>${btn('solved', j.id, t('solved'))}</div></div>`);
  const payLine = (j) => (j.paid || j.refunded ? app.money(j) : j.cash !== null ? `<p><b>${t('paidprov')}</b>: ${inr(j.cash)}</p>` : !j.quote || j.stage === 'stopped' ? '' : app.S.pay.ready && !j.needsYes ? app.money(j) : `<p>${inr(j.quote)}. <span class="mut">${t(j.stage === 'done' ? 'payprov' : 'payafter')}</span></p>`);
  function orderCard(j) {
    const [word, n] = statusOf(j), ended = j.stage === 'done' || j.stage === 'stopped';
    return `<article class="it" id="o-${esc(j.id)}" data-status="${word}"><div><div><h2>${t(word)}</h2><p class="mut"><span translate="no">${esc(business(j.biz).name)}</span>. ${esc(when(j))}</p></div></div>${progress(n)}${list(j.biz, j.lines)}
${j.needsYes ? `<div class="inst"><h3>${inr(j.quote)}</h3>${btn('agree', j.id, t('yesprice'), 'pri')}</div>` : payLine(j)}
${j.provider && !ended ? `<div class="who"><div><span class="mut">${t('yourp')}</span><b translate="no">${esc(j.provider.name)}</b></div><a class="btn" href="${esc(tel(j.provider.phone))}">${t('call')}</a></div>` : ''}
${j.step === 'accepted' || j.step === 'onway' ? `<div class="code"><span>${t('codeh')}</span><b>${esc(j.code)}</b><p class="mut">${t('codep')}</p></div>` : ''}${issueLine(j)}
${j.stage === 'done' && j.stars === null && j.partnerId ? `<div><h3>${t('rateh')}</h3><div class="stars">${[1, 2, 3, 4, 5].map((s) => btn('rate', `${j.id}:${s}`, '★', '', ` aria-label="${s} ${t('star')}"`)).join('')}</div></div>` : j.stars ? `<p class="stars" role="img" aria-label="${j.stars} ${t('star')}"><span>${'★'.repeat(j.stars)}</span></p>` : ''}
${late(j) ? btn('late', j.id, t('p_late'), 'pri') : ''}${panel === `move:${j.id}` ? `<form data-f="move" data-id="${esc(j.id)}">${dayFields(j.on >= firstDay() ? j.on : firstDay(), j.slot)}<button class="pri">${t('movego')}</button></form>` : ''}
<div class="row">${canMove(j) ? btn('panel', `move:${j.id}`, t('moveday')) : ''}${ended ? btn('again2', j.id, t('again2')) : ''}${j.stage === 'stopped' && !j.paid ? '' : btn('help', j.id, t('help'))}${canMove(j) ? btn('stop', j.id, t(app.armed(j.id) ? 'stopsure' : 'stopo'), 'quiet') : ''}</div>${helpFor === j.id ? helpPanel(j) : ''}</article>`;
  }
  /** The assistant first, then the plain buttons, so help works even when the AI does not. */
  function helpPanel(j) {
    const kinds = j ? ['quality', 'money', 'safety', 'other'].filter((k) => (k !== 'quality' || j.step === 'started' || j.stage === 'done') && (j.stage !== 'stopped' || k === 'money' || k === 'safety')) : [], act = answer?.act;
    const go = !j || !act ? '' : act === 'move' && canMove(j) ? btn('panel', `move:${j.id}`, t('moveday'), 'pri') : act === 'stop' && canMove(j) ? btn('stop', j.id, t(app.armed(j.id) ? 'stopsure' : 'stopo'), 'pri') : act === 'late' && late(j) ? btn('late', j.id, t('p_late'), 'pri') : kinds.includes(act) && !(j.issue && j.issue.state !== 'closed') ? btn('problem', `${j.id}:${act}`, t(`p_${act}`), 'pri') : '';
    return `<section class="help"><h3>${t(j ? 'helph' : 'helpg')}</h3><form data-f="ask"><label>${t('askq')}<textarea id="h-q" rows="2" maxlength="${ASK_MAX}" required></textarea></label><p class="mut">${t('askp')}</p><button>${t('asksend')}</button></form>${answer ? `<div class="note" id="h-a"><p>${esc(answer.text)}</p>${go}</div>` : ''}${kinds.length && !(j.issue && j.issue.state !== 'closed') ? `<h3>${t('orpick')}</h3><div class="row">${kinds.map((k) => btn('problem', `${j.id}:${k}`, t(`p_${k}`))).join('')}</div>` : ''}<p class="mut">${t('danger')}</p></section>`;
  }

  // ---------- the provider ----------
  const canOffer = () => BUSINESSES.filter((b) => !b.closed && !OWN_TEAM.includes(b.id) && app.isOpen(b.id) && !app.S.offers.some((p) => p.biz === b.id && p.status !== 'declined'));
  const joinForm = () => { const can = canOffer(); return !can.length ? '' : `<form data-f="provide"><h2>${t('joinh')}</h2><p class="mut">${t('earnp')}</p><label>${app.t('service')}<select id="v-biz">${opts(can.map((b) => [b.id, `${b.name}: ${app.head(b.id)}`]), biz)}</select></label><fieldset><legend>${t('areas')}</legend><div class="pick">${AREAS.map((a) => `<label class="ck"><input type="checkbox" data-area value="${esc(a)}"><span>${esc(a)}</span></label>`).join('')}</div></fieldset><div class="two"><label>${t('people2')}<input id="v-people" type="number" inputmode="numeric" min="1" max="5000" value="1" required></label><label>${t('perday')}<input id="v-day" type="number" inputmode="numeric" min="1" max="200" value="4" required></label></div>${who(t('yname'))}${consent('partner')}<button class="pri">${t('joinsend')}</button></form>`; };
  const askCard = (j) => `<article class="ask" data-asked-job="${esc(j.id)}"><h2>${t('newwork')}</h2><p><b>${esc(j.area)}</b>. ${esc(when(j))}</p>${list(j.biz, j.lines)}<p class="sumline"><span>${app.t('total')}</span><b>${inr(j.quote)}</b></p><p class="mut">${t('answerby')} ${new Date(j.answerBy).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit' })}</p><div class="row">${btn('take', j.id, t('take'), 'pri')}${btn('decline', j.id, t('decline'))}</div></article>`;
  function workCard(j) {
    const c = j.customer, [word, n] = statusOf(j), run = j.stage === 'active';
    return `<article class="it" id="w-${esc(j.id)}" data-status="${word}"><div><div><h2>${esc(when(j))}</h2><p class="mut"><span translate="no">${esc(business(j.biz).name)}</span>, ${esc(j.area)}</p></div><span class="tag">${inr(j.quote ?? 0)}</span></div>${progress(n)}${list(j.biz, j.lines)}
${c && run ? `<div class="who"><div><span class="mut">${t('customer')}</span><b translate="no">${esc(c.name)}</b><p translate="no">${esc(c.address)}, ${esc(j.area)}</p></div></div><div class="row"><a class="btn" href="${esc(tel(c.phone))}">${t('call')}</a><a class="btn" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${c.address}, ${j.area}, Pune`)}">${t('map')}</a></div>` : ''}
${run && j.step === 'accepted' ? btn('onway', j.id, t('onway'), 'pri') : ''}${run && j.step !== 'started' ? (j.wrongCodes >= MAX_CODE_TRIES ? `<p class="note">${t('i_person')}</p>` : `<form data-f="begin" data-id="${esc(j.id)}" class="row"><label>${t('codeask')}<input name="code" inputmode="numeric" autocomplete="off" pattern="[0-9]{4}" maxlength="4" required></label><button class="pri">${t('begin')}</button></form>`) : ''}${run && j.step === 'started' ? btn('finish', j.id, t('finish2'), 'pri') : ''}
${j.issue?.kind === 'quality' && j.issue.state === 'open' ? `<div class="note"><p>${t('fixit')}</p>${c ? `<a class="btn" href="${esc(tel(c.phone))}">${t('call')}</a> ` : ''}${btn('fixed', j.id, t('fixed'), 'pri')}</div>` : ''}
${j.stage !== 'done' ? '' : j.online ? `<p><b>${t('online')}</b></p>` : j.cash === null ? btn('cash', j.id, `${t('gotcash')} ${inr(j.quote ?? 0)}`, 'pri') : `<p><b>${t('gotcash')}</b>: ${inr(j.cash)}</p>`}${run && j.step !== 'started' ? btn('giveback', j.id, t(app.armed(`give:${j.id}`) ? 'givesure' : 'giveback'), 'quiet') : ''}</article>`;
  }
  const offerCard = (p) => `<article class="it"><div><div><h3 translate="no">${esc(business(p.biz).name)}</h3><p class="mut">${esc(p.areas.join(', '))}</p></div><span class="tag">${t(`o_${p.status === 'approved' && p.held ? 'held' : p.status}`)}</span></div>${p.status !== 'approved' ? '' : p.awayUntil && p.awayUntil >= indiaDay(Date.now()) ? `<p>${t('awayon')} <b>${p.awayUntil.split('-').reverse().join('-')}</b></p>${btn('here', p.id, t('awayoff'))}` : `<form data-f="away" data-id="${esc(p.id)}" class="row"><label>${t('awayon')}<input name="until" type="date" min="${indiaDay(Date.now())}" required></label><button>${t('awayset')}</button></form>`}</article>`;
  function workView() {
    const S = app.S, booked = S.work.filter((j) => j.on), month = indiaDay(Date.now()).slice(0, 7), done = booked.filter((j) => j.stage === 'done' && indiaDay(Date.parse(j.doneAt)).startsWith(month)), add = (f) => done.reduce((n, j) => n + f(j), 0), ok = S.offers.some((p) => p.status === 'approved'), stars = S.offers.flatMap((p) => (p.stars ? [p.stars] : []));
    const open = (j) => j.stage === 'active' || (j.stage === 'done' && ((j.cash === null && !j.online) || (j.issue?.kind === 'quality' && j.issue.state === 'open')));
    return `<h1>${app.t('work')}</h1>${S.asked.map(askCard).join('')}${ok && !S.asked.length ? `<p class="mut">${t('noask')}</p>` : ''}${booked.filter(open).sort((a, b) => a.on.localeCompare(b.on)).map(workCard).join('')}${S.work.filter((j) => !j.on).map(app.oldWork).join('')}
${ok ? `<div class="kpi sums"><div><b>${inr(add((j) => j.quote ?? 0))}</b>${t('earned')}</div>${add((j) => j.share) ? `<div><b>${inr(add((j) => j.share))}</b>${t('share')}</div>` : ''}${stars.length ? `<div><b>${(stars.reduce((a, b) => a + b, 0) / stars.length).toFixed(1)}</b>${t('stars')}</div>` : ''}</div>` : ''}${S.offers.length ? `<h2>${t('myserv')}</h2>${S.offers.map(offerCard).join('')}` : ''}${joinForm()}`;
  }

  // ---------- the owner ----------
  const people = (a) => [['customer', a.customer], ['yourp', a.provider]].map(([k, p]) => (p ? `<div class="who"><div><span class="mut">${t(k === 'yourp' ? 'provider1' : k)}</span><b translate="no">${esc(p.name)}</b></div><a class="btn" href="${esc(tel(p.phone))}">${t('call')}</a></div>` : '')).join('');
  function attentionCard(a) {
    const B = app.S.board, j = B.jobs.find((x) => x.id === a.id), p = B.partners.find((x) => x.id === a.id), id = esc(a.id), stop = () => btn('stop', a.id, t(app.armed(a.id) ? 'stopsure' : 'stopo'), 'quiet');
    const about = j ? `<p><span translate="no"><b>${esc(business(j.biz).name)}</b></span>, ${esc(j.area)}. ${esc(when(j))}</p>${j.lines ? list(j.biz, j.lines) : ''}` : `<p><b translate="no">${esc(business(p.biz).name)}</b>. ${esc((p.areas ?? [p.area]).join(', '))}. ${t('team3')}: ${p.people}</p>`;
    const able = j ? B.partners.filter((x) => x.status === 'approved' && x.biz === j.biz && x.userId !== j.userId) : [];
    const tools = {
      problem: () => `<p class="note"><b>${t(`p_${j.issue?.kind}`)}</b></p>${btn('settled', a.id, t('close2'), 'pri')}`, refund: () => `<form data-f="refunded" data-id="${id}" class="row"><label>${t('refno')}<input name="ref" maxlength="45" placeholder="rfnd_" required></label><button class="pri">${t('saveref')}</button></form>`,
      code: stop, yes: stop, stuck: () => `<div class="row">${btn('ownstage', `${a.id}:done`, t('markdone'), 'pri')}${stop()}</div>`, team: () => btn('ownstage', `${a.id}:${j.stage === 'active' ? 'done' : 'active'}`, t(j.stage === 'active' ? 'markdone' : 'startw'), 'pri'),
      provider: () => `${able.length ? `<form data-f="sendto" data-id="${id}" class="row"><label>${t('sendto')}<select name="to">${opts(able.map((x) => [x.id, `${(x.areas ?? [x.area]).join(', ')} (${x.stars ? `${x.stars.toFixed(1)} ★` : x.people})`]))}</select></label><button class="pri">${t('send2')}</button></form>` : ''}${stop()}`,
      price: () => `<form data-f="price" data-id="${id}" class="row"><label>${t('price2')}<input name="quote" type="number" inputmode="numeric" min="1" required value="${j.lines && !basketTotal(j.lines).quote ? basketTotal(j.lines).total : ''}"></label><button class="pri">${t('setprice')}</button></form>${stop()}`,
      approve: () => `<p class="mut">${t('approvep')}</p><div class="row">${btn('review', `${a.id}:approved`, t('approve2'), 'pri')}${btn('review', `${a.id}:declined`, t('declinep'))}</div>`, held: () => btn('review', `${a.id}:declined`, t('remove')),
    };
    return `<article class="it" data-need="${a.kind}"><div><h2>${t(`a_${a.kind}`)}</h2></div>${about}${people(a)}${tools[a.kind]()}</article>`;
  }
  function controlView() {
    const { board: B, auto, services } = app.S, k = B.sums, bare = services.filter((s) => s.open && !OWN_TEAM.includes(s.id) && !B.partners.some((p) => p.biz === s.id && p.status === 'approved'));
    return `<h1>${t(auto.on ? 'running' : 'runoff')}</h1><p class="mut">${t('runp')}</p><div class="kpi sums"><div><b>${k.open}</b>${t('kopen')}</div><div><b>${k.done}</b>${t('kdone')}</div><div><b>${k.done ? `${Math.round((k.byItself / k.done) * 100)}%` : '-'}</b>${t('kself')}</div><div><b>${inr(k.value)}</b>${t('kvalue')}</div><div><b>${k.providers}</b>${t('kprov')}</div>${k.stars ? `<div><b>${k.stars}</b>${t('stars')}</div>` : ''}</div>
<h2>${t(B.attention.length ? 'needsyou' : 'nothing')}</h2>${B.attention.map(attentionCard).join('')}${bare.length ? `<div class="inst"><h3>${t('missing')}</h3><p>${bare.map((s) => `<span translate="no">${esc(business(s.id).name)}</span>`).join(', ')}</p><p class="mut">${t('missingp')}</p></div>` : ''}
<form data-f="auto"><h2>${t('pilot2')}</h2><label class="ck"><input type="checkbox" name="on"${auto.on ? ' checked' : ''}><span>${t('piloton')}</span></label><label>${t('sharep')}<input name="fee" type="number" inputmode="numeric" min="0" max="30" value="${auto.fee}" required></label><button>${app.t('save')}</button></form>
<h2>${t('allorders')}</h2>${B.jobs.filter((j) => j.on).slice(0, 20).map((j) => `<div class="need"><span><span translate="no">${esc(business(j.biz).name)}</span>, ${esc(j.area)}<small>${esc(when(j))}. ${t(j.stage === 'new' ? 'a_price' : statusOf({ ...j, needsYes: j.stage === 'quoted' && !j.agreed && basketTotal(j.lines).quote })[0])}</small></span><b>${j.quote ? inr(j.quote) : ''}</b></div>`).join('') || `<p class="mut">${t('noorders')}</p>`}<p><a class="btn" href="/local/desk">${app.t('desk')}</a></p>`;
  }

  // ---------- what a tap does ----------
  const typed = () => { const v = (id, was) => $(`#o-${id}`)?.value ?? was; form = { name: v('name', form.name), phone: v('phone', form.phone), address: v('address', form.address), area: v('area', form.area), on: v('on', form.on), slot: v('slot', form.slot) }; };
  const set = (id, q) => keep(biz, { ...basketOf(biz), [id]: Math.max(0, Math.min(itemOf(biz, id).max, q)) }), act = (action, more = {}) => async (id) => { await app.post({ action, id, ...more }); app.saved(); };
  const person = () => ({ name: $('#o-name').value, phone: $('#o-phone').value, lang: L(), consent: $('#o-ok').checked });
  const near = (sel) => requestAnimationFrame(() => $(sel)?.scrollIntoView({ block: 'center' }));
  const taps = {
    svc: (id) => { biz = id; paying = false; scrollTo(0, 0); }, leave: () => { biz = ''; }, checkout: () => { paying = true; scrollTo(0, 0); }, unpay: () => { typed(); paying = false; },
    more: (id) => set(id, (basketOf(biz)[id] ?? 0) + 1), less: (id) => set(id, (basketOf(biz)[id] ?? 0) - 1),
    panel: (id) => { panel = panel === id ? '' : id; if (panel) near('[data-f=move]'); }, help: (id) => { helpFor = helpFor === id ? null : id; answer = null; if (helpFor !== null) near('.help'); },
    agree: act('agree'), solved: act('solved'), async rate(x) { const [id, n] = x.split(':'); await app.post({ action: 'rate', id, stars: Number(n) }); toast(t('rated')); },
    async late(id) { await app.post({ action: 'problem', id, kind: 'late' }); panel = `move:${id}`; toast(t('newprov')); near('[data-f=move]'); }, async problem(x) { const [id, kind] = x.split(':'); await app.post({ action: 'problem', id, kind }); helpFor = null; toast(t('told')); },
    again2: (id) => { const j = app.S.jobs.find((x) => x.id === id); biz = j.biz; paying = false; keep(biz, Object.fromEntries(j.lines.filter((l) => itemOf(biz, l.id)).map((l) => [l.id, l.qty]))); app.go('home'); },
    async take(id) { await app.post({ action: 'take', id }); toast(t('taken')); near(`#w-${CSS.escape(id)}`); }, decline: act('decline'), onway: act('onway'), cash: act('cash'), fixed: act('fixed'), here: act('away', { until: null }), settled: act('settled'),
    async giveback(id) { if (app.twice(`give:${id}`)) await act('giveback')(id); }, async review(x) { const [id, status] = x.split(':'); await app.post({ action: 'partner_review', id, status }); app.saved(); }, async ownstage(x) { const [id, stage] = x.split(':'); await app.post({ action: 'stage', id, stage }); app.saved(); },
  };
  const forms = {
    async order() {
      typed(); if (!form.slot) throw new Error(t('notime'));
      await app.post({ action: 'job', biz, area: form.area, address: form.address, on: form.on, slot: form.slot, parent: Boolean($('#o-parent')?.checked), lines: linesOf(biz).map(({ id, qty }) => ({ id, qty })), ...person() });
      keep(biz, {}); biz = ''; paying = false; toast(t('placed')); app.go('orders');
    },
    async move(e) { await app.post({ action: 'move', id: e.target.dataset.id, on: $('#o-on').value, slot: $('#o-slot').value }); panel = ''; toast(t('moved')); },
    async ask(e) { const text = $('#h-q').value, b = e.target.querySelector('button'); b.disabled = true; b.textContent = t('thinking'); try { answer = (await app.post({ action: 'ask', id: helpFor || undefined, text, lang: L() })).answer; } catch (err) { b.disabled = false; b.textContent = t('asksend'); throw err; } near('#h-a'); },
    async provide() { const areas = [...document.querySelectorAll('[data-area]:checked')].map((x) => x.value); if (!areas.length) throw new Error(t('pickarea')); typed(); const b = $('#v-biz').value; await app.post({ action: 'partner', biz: b, area: areas[0], areas, people: $('#v-people').value, perDay: $('#v-day').value, ...person() }); toast(t('joined')); scrollTo(0, 0); },
    begin: (e) => act('begin', { code: new FormData(e.target).get('code') })(e.target.dataset.id), away: (e) => act('away', { until: new FormData(e.target).get('until') })(e.target.dataset.id),
    price: (e) => act('price', { quote: new FormData(e.target).get('quote') })(e.target.dataset.id), sendto: (e) => act('send', { partnerId: new FormData(e.target).get('to') })(e.target.dataset.id), refunded: (e) => act('refunded', { ref: String(new FormData(e.target).get('ref')).trim() })(e.target.dataset.id),
    async auto(e) { const d = new FormData(e.target); await app.post({ action: 'auto', on: d.has('on'), fee: d.get('fee') }); app.saved(); },
  };
  const change = (e) => { const q = e.target.dataset.q; if (q) { set(q, Math.round(Number(e.target.value)) || 0); return true; } if (e.target.id === 'o-on' && $('#o-slot')) $('#o-slot').innerHTML = slots(e.target.value, $('#o-slot').value); return false; };
  return { taps, forms, change, keepTyped: typed, shopView: () => (biz ? shopView() : ''), orders: (jobs) => jobs.map(orderCard).join(''), workView, controlView, helpCard: () => (helpFor === '' ? helpPanel(null) : btn('help', '', t('helpg'))), earn: () => `<div class="inst"><h2>${t('earnh')}</h2><p>${t('earnp')}</p>${btn('tab', 'work', t('earngo'))}</div>`,
    open: (id) => { if (business(id)) { biz = id; paying = linesOf(id).length > 0; } }, close: () => { biz = ''; paying = false; panel = ''; helpFor = null; answer = null; }, forget: () => { form = {}; answer = null; for (const b of BUSINESSES) keep(b.id, {}); } };
}
