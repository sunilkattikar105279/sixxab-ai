// The books and approvals part of the SIXXAB Bazaar desk page. It only draws what /api/bazaar sends and names the buttons;
// every rule runs on the server (core/bazaar-approvals.ts) and in the database.
const KIND = { order: 'Stock order', reminder: 'Payment reminder', campaign: 'Campaign' };
const BOOK = { stock: 'Stock', due: 'Money owed to you', camp: 'Campaigns' };
const CAMP = { draft: 'Not approved', approved: 'Approved', live: 'Running' };

/** `h` holds the desk page's own drawing helpers, so both parts look and escape the same way. */
export function makeWork(h) {
  const { esc, N, cash, day, date, btn, field, pick, table } = h;
  const LANG = { en: 'English', hi: 'Hindi', mr: 'Marathi' };
  const WHY = { limit: 'The AI limit for this month is used up, so this is our fixed wording.', off: 'AI writing is switched off, so this is our fixed wording.', failed: 'The AI’s lines did not pass our checks or did not arrive, so this is our fixed wording.' };
  /** How the next reminder or campaign is written. Kept for this visit only. */
  let voice = { lang: 'en', ai: true };
  let editing = null; // { kind, id } of the record in the form
  const area = (name, label, v, rows) => `<label>${label}<textarea name="${name}" rows="${rows}" required minlength="10" maxlength="4000">${esc(v)}</textarea></label>`;
  const val = (v) => `value="${esc(v ?? '')}"`;

  const waiting = (d) => `<article class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${KIND[d.kind]}: ${esc(d.name)}</h3><span class="row">${d.kind === 'order' ? '' : `<span class="tag o">${LANG[d.lang]}</span>`}<span class="tag r">Waiting for you</span></span></div>
${d.kind === 'order' ? `<p>${esc(d.body)}</p>` : ''}${d.kind === 'campaign' ? `<p>Budget you would be agreeing to: <b>${cash(d.budget)} a month</b>. To change it, edit the campaign.</p>` : ''}
<form data-f="approve" data-id="${esc(d.id)}">${d.kind === 'order' ? `<div class="pair">${field('qty', `Quantity, ${esc(d.unit)}`, `type="number" min="0.01" step="any" required ${val(d.qty)}`)}${field('by_date', 'Needed by', `type="date" min="${date(0)}" required ${val(d.by_date)}`)}</div>` : area('final', 'Read it and change what you like', d.body, d.kind === 'campaign' ? 10 : 5)}
<div class="row"><button class="pri">${d.kind === 'order' ? 'Approve and ask sellers' : 'Approve these words'}</button>${btn('reject', d.id, 'Reject')}</div></form>
<p class="sm mut" style="margin:10px 0 0">${d.writer === 'ai' ? '<b>Friendly lines written by AI.</b> Check every word.' : d.note ? WHY[d.note] : 'Written with our fixed wording.'} Asked for by ${esc(d.made_by)}. ${d.kind === 'order' ? 'Approving posts this as a request on your desk. You still choose the seller.' : 'Approving saves the words. Nothing is sent or published: you copy and send them yourself.'}</p></article>`;

  const decided = (d) => [`${KIND[d.kind]}: ${esc(d.name)}`, `<span class="tag ${d.status === 'approved' ? '' : 'o'}">${d.status === 'approved' ? (d.edited ? 'Approved with changes' : 'Approved') : 'Rejected'}</span>${d.writer === 'ai' ? ' <span class="sm mut">AI draft</span>' : ''}${d.reason ? `<br><span class="sm">${esc(d.reason)}</span>` : ''}`, `${esc(d.decided_by)}<br><span class="sm mut">${esc(day(String(d.decided_at).slice(0, 10)))}</span>`, !d.final ? '' : d.stale ? '<span class="sm mut">The record changed since, so these words may be wrong. Prepare a new draft.</span>' : btn('copy', d.id, 'Copy the words')];

  /** The language and AI choice, shown when there is a reminder or campaign to prepare. */
  const choice = (W) => (!W.ai || !W.jobs.some((j) => j.can && j.kind !== 'order') ? '' : `<div class="card" style="margin:0 0 14px"><div class="pair"><label>Language for reminders and campaigns<select id="voice-lang">${W.ai.langs.map(([l, name]) => `<option value="${esc(l)}"${l === voice.lang ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>${W.ai.on ? `<label class="ck"><input type="checkbox" id="voice-ai" ${voice.ai ? 'checked' : ''}>Let AI add friendly lines to campaigns</label>` : ''}</div><p class="sm mut" style="margin:10px 0 0">${W.ai.on ? `${N(W.ai.used)} of ${N(W.ai.most)} AI drafts used this month. Payment reminders are always our own fixed wording. For a campaign, AI adds two friendly lines around your offer. It sees only the campaign’s name and product, so keep people’s names out of those.` : 'AI writing is switched off. You get our fixed wording in the language you choose.'}</p></div>`);
  const form = (kind, r) => {
    const v = r?.data ?? {}, n = (name, label, value, more = 'min="0" step="any"') => field(name, label, `type="number" ${more} required ${val(value)}`);
    const body = {
      stock: () => `${field('name', 'Product and grade', `required minlength="3" maxlength="120" ${val(r?.name)}`)}<div class="pair">${pick('unit', 'Unit', h.units(), v.unit)}${n('stock', 'In stock now', v.stock)}${n('daily', 'Sold in a day', v.daily)}</div><div class="pair">${n('lead', 'Days to arrive', v.lead ?? 2, 'min="0" max="120" step="1"')}${n('pack', 'Sold in packs of', v.pack ?? 1)}</div>`,
      due: () => `${field('name', 'Customer', `required minlength="2" maxlength="120" placeholder="Name only, no phone number" ${val(r?.name)}`)}<div class="pair">${n('amount', 'Amount, ₹', v.amount, 'min="1" step="0.01"')}${field('due', 'Due on', `type="date" required ${val(v.due)}`)}</div>`,
      camp: () => `${field('name', 'Campaign name', `required minlength="2" maxlength="120" ${val(r?.name)}`)}${field('product', 'Product or range', `required minlength="2" maxlength="80" ${val(v.product)}`)}${field('offer', 'Real offer', `required minlength="5" maxlength="160" ${val(v.offer)}`)}${field('terms', 'Terms', `required minlength="5" maxlength="300" ${val(v.terms)}`)}${field('link', 'Address or link', `required minlength="3" maxlength="200" ${val(v.link)}`)}<div class="pair">${field('ends', 'Offer ends', `type="date" required ${val(v.ends ?? date(14))}`)}${n('budget', 'Monthly budget, ₹', v.budget, 'min="1" step="1"')}${n('cap', 'Most to pay per enquiry, ₹', v.cap, 'min="1" step="any"')}</div>${r ? `<div class="pair">${n('spent', 'Spent so far, ₹', v.spent)}${n('leads', 'Enquiries so far', v.leads, 'min="0" step="1"')}</div>` : ''}`,
    }[kind]();
    return `<form data-f="record_save" data-id="${esc(r?.id ?? '')}" class="card" style="margin-top:12px"><input type="hidden" name="kind" value="${kind}">${body}<div class="row"><button class="pri">Save</button>${btn('record_cancel', '', 'Cancel')}</div></form>`;
  };
  const COLS = {
    stock: [['Item', 'In stock', 'Sold a day', 'On order', ''], (r) => [`<b>${esc(r.name)}</b>`, `${N(r.data.stock)} ${esc(r.data.unit)}`, N(r.data.daily), `${r.coming ? N(r.coming) : 'None'}${r.arrived ? '<br><span class="tag o">Arrived: count your stock</span>' : ''}`]],
    due: [['Customer', 'Amount', 'Due on', ''], (r) => [`<b>${esc(r.name)}</b>`, cash(r.data.amount), `${esc(day(r.data.due))}${r.data.due < date(0) ? ' <span class="tag r">Late</span>' : ''}`]],
    camp: [['Campaign', 'Budget a month', 'Spent', 'Ends', 'State', ''], (r) => [`<b>${esc(r.name)}</b><br><span class="sm mut">${esc(r.data.offer)}</span>`, cash(r.data.budget), `${cash(r.data.spent)}<br><span class="sm mut">${N(r.data.leads)} enquiries</span>`, esc(day(r.data.ends)), `<span class="tag ${r.status === 'draft' ? 'o' : ''}">${CAMP[r.status]}</span>`]],
  };
  const book = (W, kind) => {
    const list = W.records.filter((r) => r.kind === kind), [cols, cells] = COLS[kind], on = editing?.kind === kind, r = on && W.records.find((x) => x.id === editing.id);
    return `<section id="book-${kind}" style="margin-top:26px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${BOOK[kind]}</h3>${on ? '' : btn('record_new', kind, 'Add')}</div>${on ? form(kind, r || null) : ''}${table(cols, list.map((x) => [...cells(x), `<div class="row">${btn('record_edit', x.id, 'Change')}${btn('record_erase', x.id, 'Erase')}</div>`]), 'Nothing here yet.')}</section>`;
  };

  return {
    /** Decisions first: what waits for a person, then what could be prepared. */
    top(S) {
      const W = S.work;
      if (!W) return S.admin ? '<p class="card">Books and approvals need one more database script: run supabase/migrations/0006_sixxab_bazaar_approvals.sql in Supabase. The rest of this desk works without it.</p>' : '';
      if (!W.records.length) return '';
      return `<section style="margin-bottom:34px"><h2>Waiting for your approval</h2>${W.waiting.map(waiting).join('') || '<p class="card">Nothing is waiting for you.</p>'}${W.jobs.length ? `<h3 style="margin-top:22px">Work the rules found</h3>${choice(W)}${table(['When', 'What', ''], W.jobs.map((j) => [`<span class="tag ${['r', '', 'o'][j.when]}">${['Now', 'Today', 'This week'][j.when]}</span>`, esc(j.text), j.can ? btn('prepare', j.record, 'Prepare a draft') : '']), '')}` : ''}</section>`;
    },
    books(S) {
      const W = S.work;
      if (!W) return '';
      return `<section style="margin-top:40px"><h2>Your books</h2><p>Keep these up to date and the rules above tell you what needs doing. Only your desk can see them. Erasing a record also erases the words of its drafts.</p>${S.desk.sample && !W.records.length ? `<p>${btn('work_samples', '', 'Fill in sample records', 'pri')}</p>` : ''}${(S.desk.kind === 'shop' ? ['stock', 'due', 'camp'] : ['due', 'camp']).map((k) => book(W, k)).join('')}${W.decided.length ? `<h3 style="margin-top:30px">Decided</h3>${table(['Draft', 'Decision', 'By', ''], W.decided.map(decided), '')}` : ''}</section>`;
    },
    saved() { editing = null; },
    changed(t) { if (t.id === 'voice-lang') voice = { ...voice, lang: t.value }; else if (t.id === 'voice-ai') voice = { ...voice, ai: t.checked }; },
    clicks({ state, draw, send, sure, toast }) {
      const open = (kind, id) => { editing = { kind, id }; draw(); document.querySelector(`#book-${kind} form input:not([type=hidden])`)?.focus(); };
      return {
        prepare: (id) => {
          const W = state().work, kind = W.jobs.find((j) => j.record === id)?.kind, words = !!W.ai && kind !== 'order', ai = kind === 'campaign' && !!W.ai?.on && voice.ai;
          if (ai) toast('Writing. This can take up to a minute.');
          send({ action: 'prepare', id, ...(words ? { lang: voice.lang, ai } : {}) }, 'Draft ready. Read it before you approve.');
        },
        reject: (id) => { const reason = window.prompt('Why not? This helps improve the drafts. You can leave it empty.'); if (reason !== null) send({ action: 'reject', id, reason }, 'Rejected'); },
        copy: (id) => navigator.clipboard.writeText(state().work.decided.find((d) => d.id === id)?.final ?? '').then(() => toast('Copied. Send it yourself when you are ready.'), () => toast('This browser did not allow copying.')),
        record_new: (kind) => open(kind, null), record_edit: (id) => open(state().work.records.find((r) => r.id === id).kind, id), record_cancel: () => { editing = null; draw(); },
        record_erase: (id) => sure('Erase this record and the words of its drafts? This cannot be undone.', () => send({ action: 'record_erase', id }, 'Erased')),
        work_samples: () => send({ action: 'work_samples' }, 'Sample records added'),
      };
    },
  };
}
