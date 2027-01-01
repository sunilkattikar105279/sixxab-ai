// The catalogue page of a SIXXAB sector project (SIXXAB Bazaar first): what differs from the shared page in src/entries/shop-kit.js,
// and the board where SIXXAB admins confirm prices, move orders on and note refunds. Data comes from /api/shop.
import { api } from '../lib/auth';
import { basketTotal } from '../../core/local-catalog.js';
import { sectorShop } from '../../core/sector-catalog.js';
import { $, btn, esc, lang, shop } from './shop-kit.js';
import { SHOP } from './shop-words.js';

const STAGES = ['new', 'confirmed', 'active', 'done'];
const id = document.body.dataset.shop, x = sectorShop(id), t = (k) => SHOP[k][lang], roleName = (r) => x.roles.find((k) => k.id === r)?.name[lang] ?? r;
const erasing = (o) => `erase-${o.contact?.id}`;
function row(o, ui) {
  const at = STAGES.indexOf(o.stage), next = STAGES[at + 1], sum = basketTotal(o.lines), c = o.contact;
  const step = o.stage === 'stopped' || !next ? '' : `<div class="row">${next === 'confirmed' ? `<label>${t('amount')}<input id="q-${esc(o.id)}" type="number" inputmode="numeric" min="1" value="${sum.quote ? '' : sum.total}"></label>` : ''}${btn('step', o.id, `${t('moveto')}: ${t(`s_${next}`)}`, 'pri')}${btn('stop', o.id, t(ui.sure === o.id ? 'confirm' : 'stop'))}</div>`;
  const refund = o.paid && !o.refunded && o.stage === 'stopped' ? `<div class="row"><label>${t('refundno')}<input id="r-${esc(o.id)}" maxlength="45" placeholder="rfnd_"></label>${btn('refunded', o.id, t('refundsave'), 'pri')}</div>` : '';
  const paid = o.paid ? `<p class="paid"><b>${t(o.refunded ? 'refunded' : o.stage === 'stopped' ? 'refund' : o.paid.mode === 'live' ? 'paid' : 'test')}</b>: ₹${o.paid.amount.toLocaleString('en-IN')}</p>` : '';
  return `<article class="job"><div><p><b>${esc(roleName(o.role))}</b></p>${ui.list(o.lines)}${c ? `<p translate="no"><b>${esc(c.name)}</b> ${esc(c.phone || c.email)}</p>${btn('erase', c.id, t(ui.sure === erasing(o) ? 'eraseok' : 'erase'))}` : `<p class="mut">${t('erased')}</p>`}</div><div>${ui.track(o)}${paid}${step}${refund}</div></article>`;
}
shop({
  items: x.items, key: `sixxab-basket-${id}`, get: `/api/shop?s=${id}`, status: `/api/sector?s=${id}`,
  isOpen: (S) => S.open, orders: (S) => S.orders, about: (o) => roleName(o.role), stages: STAGES, stage: (s) => t(`s_${s}`),
  fields: `<label>${t('kind')}<select id="f-role">${x.roles.map((r) => `<option value="${esc(r.id)}">${esc(r.name[lang])}</option>`).join('')}</select></label>`,
  body: () => ({ action: 'order', role: $('#f-role').value }),
  board: {
    html: (S, ui) => `<h1>${t('board')}</h1><p>${t(S.switched ? 'takes' : 'notakes')}</p><div class="row">${btn('switch', S.switched ? 'no' : 'yes', t(S.switched ? 'shutit' : 'openit'))}<a href="/${esc(id)}/desk">${t('checks')}</a></div>${S.board.length ? S.board.map((o) => row(o, ui)).join('') : `<p style="margin-top:22px">${t('none')}</p>`}`,
    taps: {
      switch: (v, k) => k.post({ action: 'open', open: v === 'yes' }),
      step: (o, k) => k.post({ action: 'stage', id: o, stage: STAGES[STAGES.indexOf(k.S.board.find((z) => z.id === o).stage) + 1], quote: document.getElementById(`q-${o}`)?.value }),
      refunded: (o, k) => k.post({ action: 'refunded', id: o, ref: document.getElementById(`r-${o}`)?.value.trim() }),
      async erase(c, k) { if (k.sure !== `erase-${c}`) { k.arm(`erase-${c}`); return null; } k.arm(''); return api('/api/sector', { method: 'POST', body: JSON.stringify({ action: 'erase', s: id, id: c }) }); },
    },
  },
});
