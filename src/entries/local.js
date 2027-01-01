// SIXXAB Local landing pages: the calculator in each page and the request form, which opens only when the server says so.
import { business, calculate } from '../../core/local.js';

const $ = (q) => document.querySelector(q), d = document.body.dataset, b = business(d.biz), lang = document.documentElement.lang;
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
function show() {
  const n = calculate(b, Object.fromEntries([...document.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value]))), out = $('#out'), unit = b.calculator.unit;
  out.classList.toggle('say', unit === 'rule');
  out.textContent = unit === 'inr' ? inr(n) : unit === 'rule' ? (n ? d.yes : d.no) : `${n.toLocaleString('en-IN')} ${unit === 'hours' ? d.hours : d.weeks}`;
}
if (b?.calculator && $('#out')) { document.querySelectorAll('[data-f]').forEach((i) => i.addEventListener('input', show)); show(); }

const form = $('[data-ask]'), opened = performance.now();
const say = (text, bad = false) => { const m = form.querySelector('.msg'); m.textContent = text; m.classList.toggle('bad', bad); };
/** Consent wording exists in English, Hindi and Marathi. Other pages show the English until a translator has checked theirs. */
const consentLang = ['hi', 'mr'].includes(lang) ? lang : 'en';
async function openForm() {
  if (LOCAL_PREVIEW) return;
  $('[data-soon]').hidden = true; // nothing is said until we know
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(); return r.json(); };
  const [desk, sector] = await Promise.all([get('/api/local'), get('/api/sector?s=local')]);
  $('[data-soon]').hidden = false;
  if (!desk.services.find((s) => s.id === b.id)?.open || !sector.regions.some((r) => r.open)) return;
  $('[data-consent]').textContent = sector.consent[consentLang]; $('[data-consent]').lang = consentLang;
  $('[data-soon]').hidden = true; $('[data-open]').hidden = false;
}
if (form) {
  openForm().catch(() => { $('[data-soon]').hidden = false; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    if (!$('#a-ok').checked || ($('#a-parent') && !$('#a-parent').checked)) return say(d.need, true);
    btn.disabled = true; say('');
    try {
      const r = await fetch('/api/local', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'enquiry', biz: b.id, area: $('#a-area').value, ms: Math.round(performance.now() - opened), website: $('#a-website').value, name: $('#a-name').value, phone: $('#a-phone').value, lang: consentLang, consent: true, parent: Boolean($('#a-parent')?.checked) }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(x.error || 'Please try again.');
      form.reset(); say(d.thanks);
    } catch (err) { say(err.message, true); }
    btn.disabled = false;
  });
}
// The home page marks the services that are really open right now.
const cards = [...document.querySelectorAll('[data-svc]')];
if (cards.length && !LOCAL_PREVIEW) Promise.all(['/api/local', '/api/sector?s=local'].map((u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error()))))).then(([desk, sector]) => {
  if (!sector.regions.some((r) => r.open)) return;
  for (const c of cards) { const em = c.querySelector('em'); if (em && desk.services.find((s) => s.id === c.dataset.svc)?.open) em.hidden = false; }
}).catch(() => { /* the cards simply carry no mark */ });
