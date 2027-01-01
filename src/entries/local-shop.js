// A Homsaya service's own portal (/local/<service>/shop): what differs from the shared catalogue page in src/entries/shop-kit.js.
import { AREAS, SLOTS, STAGES, business } from '../../core/local.js';
import { CATALOG } from '../../core/local-catalog.js';
import { WORDS } from './local-desk-words.js';
import { $, esc, lang, shop } from './shop-kit.js';

const b = business(document.body.dataset.shop), w = (k) => WORDS[k][lang], opts = (a) => a.map((x) => `<option>${esc(x)}</option>`).join('');
shop({
  items: CATALOG[b.id], key: `homsaya-basket-${b.id}`, get: '/api/local', status: '/api/sector?s=local',
  isOpen: (S, info) => !b.closed && Boolean(S.services.find((s) => s.id === b.id)?.open) && info.regions.some((r) => r.open),
  orders: (S) => S.jobs.filter((j) => j.biz === b.id), about: (j) => `${j.area}, ${j.slot}`, stages: STAGES, stage: w,
  fields: `<div class="two"><label>${w('area')}<select id="f-area">${opts(AREAS)}</select></label><label>${w('slot')}<select id="f-slot">${opts(SLOTS)}</select></label></div>`,
  extra: b.buyer === 'parent' ? `<label class="ck"><input id="f-parent" type="checkbox" required><span>${w('parent')}</span></label>` : '',
  body: () => ({ action: 'job', biz: b.id, area: $('#f-area').value, slot: $('#f-slot').value, parent: Boolean($('#f-parent')?.checked) }),
});
