// The owner's desk of a supply platform (sixxab.ai/energy/desk and the other five): launch checks, enquiries with erase, the rules pack,
// the advert checker and the agent team. It uses the one sixxab.ai sign-in. Everything private comes from /api/sector, which lets only
// SIXXAB admins read it; the rules and the agents are public facts about the platform. Nothing is kept in the browser.
import { api, getSession, isEmail, sendEmailCode, sessionFromRedirect, signOut, verifyEmailCode } from '../lib/auth';
import { CHECKS, CHECK_NAME } from '../../core/sector-words.js';
import { RULE_LABEL } from '../../core/supply-kit.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const btn = (a, id, text, cls = '') => `<button type="button" data-a="${a}" data-id="${esc(id)}" class="${cls}">${text}</button>`;
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const toast = (x) => { $('#toast').textContent = x; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };

export async function startDesk({ id, name, RULES, AGENTS, checkAd }) {
  let session = null, data = null, problem = '', codeFor = '', sure = '', busy = false;
  const signIn = () => `<form data-f="${codeFor ? 'code' : 'email'}" class="box narrow"><h1>${esc(name)} desk</h1><p>Use your sixxab.ai account. We email you a one-time code.</p>${codeFor
    ? `<label>Code sent to ${esc(codeFor)}<input name="code" required inputmode="numeric" autocomplete="one-time-code"></label><button class="pri">Sign in</button>${btn('newmail', '', 'Use another email')}`
    : '<label>Email<input name="email" type="email" required autocomplete="email"></label><button class="pri">Email me a code</button>'}</form>`;
  const notOwner = () => `<section class="box narrow"><h1>${esc(name)} desk</h1><p>${esc(problem)}</p><p><a class="pri" href="/${id}/shop">Your orders and plans</a> <a href="/app">Your SIXXAB AI workspace</a></p></section>`;
  const region = (r) => {
    const done = CHECKS.filter((c) => r.checks[c]).length, all = done === CHECKS.length, arm = sure === `open-${r.region}`;
    return `<section class="box"><h2>Launch checks, ${esc(r.region === 'in' ? 'India' : r.region.toUpperCase())}</h2><p><b>${r.open ? 'Open to real people' : 'Closed'}</b>. ${done} of ${CHECKS.length} done. Tick one only when it is true: your name is saved with it.</p>
<div class="checks">${CHECKS.map((c) => `<label><input type="checkbox" data-check="${c}" data-region="${esc(r.region)}"${r.checks[c] ? ' checked' : ''}>${esc(CHECK_NAME[c])}</label>`).join('')}</div>
<p>${btn(r.open ? 'close' : 'open', r.region, r.open ? 'Close it' : arm ? 'Yes, open it to real people' : 'Open it', 'pri').replace('<button ', all || r.open ? '<button ' : '<button disabled ')}</p>${r.changedBy ? `<p class="mut">Last change by ${esc(r.changedBy)}, ${esc(day(r.changedAt))}</p>` : ''}</section>`;
  };
  const person = (c) => `<li><div><b>${esc(c.role.replace(/_/g, ' '))}</b>${c.sample ? ' (sample)' : ''}<br>${c.erased_at ? '<span class="mut">Erased</span>' : `<span translate="no">${esc(c.name)}, ${esc(c.phone || c.email)}</span><br>${esc(c.need)}`}</div>${c.erased_at ? '' : btn('erase', c.id, sure === `erase-${c.id}` ? 'Yes, erase for good' : 'Erase')}</li>`;
  const desk = () => `<h1>${esc(name)} desk</h1><nav class="jump"><a href="/app">SIXXAB AI workspace</a><a href="/${id}">Website</a><a href="/${id}/shop">Orders and plans</a></nav>
<div class="cols">${data.regions.map(region).join('') || '<section class="box"><h2>Launch checks</h2><p>This platform’s region is not in the database yet. Run migration 0010, then reload.</p></section>'}
<section class="box"><h2>Enquiries</h2>${data.contacts.length ? `<ul class="people">${data.contacts.map(person).join('')}</ul>` : '<p>None yet. Each real one also becomes a lead in the SIXXAB AI inbox.</p>'}${data.more ? btn('older', '', 'Show older enquiries') : ''}</section>
<section class="box"><h2>What we may earn from</h2><dl class="rules">${RULES.map((r) => `<dt><span class="lv ${r.level}">${RULE_LABEL[r.level]}</span>${esc(r.what)}</dt><dd>${esc(r.why)}${r.src ? ` <a href="${esc(r.src)}" target="_blank" rel="noopener">Source</a>` : ''}</dd>`).join('')}</dl></section>
<section class="box"><h2>Check an advert</h2><form data-f="ad"><label>Advert text<textarea name="ad" rows="5" maxlength="5000" required></textarea></label><button class="pri">Check it</button></form><div id="ad" role="status"></div></section>
<section class="box wide"><h2>Agent team</h2><p>They run from the SIXXAB AI workspace and only draft. You approve.</p><ul class="team">${AGENTS.map((a) => `<li><b>${esc(a.name)}</b><span>${esc(a.job)}</span><span class="mut">Never: ${esc(a.never.charAt(0).toLowerCase() + a.never.slice(1))}</span></li>`).join('')}</ul></section></div>`;
  const draw = () => { $('#main').innerHTML = !session ? signIn() : data ? desk() : problem ? notOwner() : '<p>Loading…</p>'; $('#out').hidden = !session; };
  async function load() {
    data = null; problem = ''; draw();
    try { data = await api(`/api/sector?s=${id}&admin=1`); } catch (e) { problem = e.message || 'That did not work. Please try again.'; }
    draw();
  }
  const save = async (body, done) => { await api('/api/sector', { method: 'POST', body: JSON.stringify({ s: id, ...body }) }); sure = ''; await load(); toast(done); };
  const run = async (f) => { if (busy) return; busy = true; try { await f(); } catch (e) { toast(e.message || 'That did not work. Please try again.'); draw(); } finally { busy = false; } };
  const TAPS = {
    newmail: () => { codeFor = ''; draw(); },
    out: async () => { await signOut(); session = null; data = null; draw(); },
    open: (r) => { if (sure !== `open-${r}`) { sure = `open-${r}`; draw(); return null; } return save({ action: 'checks', region: r, open: true }, 'Open'); },
    close: (r) => save({ action: 'checks', region: r, open: false }, 'Closed'),
    older: async () => { const next = await api(`/api/sector?s=${id}&admin=1&skip=${data.contacts.length}`); data = { ...data, more: next.more, contacts: [...data.contacts, ...next.contacts] }; draw(); },
    erase: (c) => { if (sure !== `erase-${c}`) { sure = `erase-${c}`; draw(); return null; } return save({ action: 'erase', id: c }, 'Erased'); },
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b) run(async () => TAPS[b.dataset.a](b.dataset.id)); });
  document.addEventListener('change', (e) => { const c = e.target.dataset?.check; if (c) run(() => save({ action: 'checks', region: e.target.dataset.region, checks: { [c]: e.target.checked } }, 'Saved')); });
  document.addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target.dataset.f, d = Object.fromEntries(new FormData(e.target));
    run(async () => {
      if (f === 'email') { if (!isEmail(d.email)) return toast('Check the email address'); await sendEmailCode(d.email); codeFor = d.email; return draw(); }
      if (f === 'code') { session = await verifyEmailCode(codeFor, d.code); codeFor = ''; return load(); }
      const found = checkAd(d.ad); $('#ad').innerHTML = found.length ? `<ul>${found.map(([w, why]) => `<li><b>${esc(w)}</b>: ${esc(why)}</li>`).join('')}</ul>` : '<p>Nothing found. A person still reads every advert before it runs.</p>';
      return null;
    });
  });
  session = (await sessionFromRedirect().catch(() => null)) ?? (await getSession().catch(() => null));
  draw(); if (session) await load();
}
