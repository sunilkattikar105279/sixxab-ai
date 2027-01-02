/* Zabby: first-level support chat on every SIXXAB portal. No dependencies, no cookies, nothing stored on the device.
   Answers come from POST /api/helpdesk on the origin this script is served from; "Talk to a person" opens a ticket
   in the SIXXAB Support tab. Change the name here and in core/helpdesk.ts (HELP_NAME). */
(function () {
  'use strict';
  if (window.__zabby) return;
  window.__zabby = true;
  var NAME = 'Zabby';
  var SUPPORT = 'support@sunilkattikar.com';
  var me = document.currentScript;
  var API = (me && me.src ? new URL(me.src).origin : location.origin) + '/api/helpdesk';
  // The share and follow bar ships with Zabby, so every site that loads this file gets it too (it shows only on landing pages).
  (function () {
    if (window.__sxSocial || document.querySelector('script[data-sx-social]')) return;
    var s = document.createElement('script');
    s.src = (me && me.src ? new URL(me.src).origin : 'https://sixxab.ai') + '/social.js';
    s.defer = true; s.setAttribute('data-sx-social', '');
    (document.body || document.head).appendChild(s);
  })();

  var host = location.hostname.replace(/^www\./, '').toLowerCase();
  var path = location.pathname.toLowerCase();

  function portalId() {
    if (host === 'cxo.sixxab.com' || path.indexOf('/cxo') === 0) return 'cxo';
    if (host === 'brands.sixxab.ai' || path.indexOf('/brands') === 0) return 'brands';
    if (host === 'school.sixxab.com' || path.indexOf('/school') === 0) return 'school';
    if (host === 'estates.sixxab.ai') return 'estates';
    if (host === 'money.sixxab.com') return 'money';
    if (host === 'algo.sixxab.com') return 'algo';
    if (host === 'library.sixxab.com' || host === 'sunilkattikar.com' || /^sunil-kattikar-library-/.test(host)) {
      if (/^\/(school|pathways|makerlab|circle|read|habits)/.test(path)) return 'school';
      if (path.indexOf('/money') === 0) return 'money';
      return 'library';
    }
    if (/^sixxab-money-/.test(host)) return 'money';
    var first = (path.split('/')[1] || '').replace(/\.html$/, '');
    var known = ['app', 'estates', 'campus', 'finserv', 'health', 'agri', 'tech', 'bazaar', 'relaunch', 'automation', 'appointments', 'fundraising', 'marketing', 'modernize', 'workforce', 'local', 'algo', 'energy', 'labs', 'freight', 'skills', 'kitchens', 'junction'];
    if (known.indexOf(first) >= 0) return first;
    if (first === 'login') return 'app';
    return 'home';
  }
  var P = portalId();
  var MINORS = P === 'school' || P === 'campus' || P === 'money' || P === 'algo';
  var HEALTH = P === 'health';
  var ACCENT = { home: '#C8962F', app: '#C8962F', cxo: '#1F6F5C', brands: '#0E7C66', school: '#6A4BD8', estates: '#B4532A', money: '#0F6E56', library: '#B08A1E', campus: '#2F6FD6', finserv: '#5B3FB0', health: '#C2410C', agri: '#3F7D20', tech: '#1D5FA8', bazaar: '#9F1239', relaunch: '#C8962F', automation: '#C8962F', appointments: '#C8962F', fundraising: '#C8962F', marketing: '#C8962F', modernize: '#0F766E', workforce: '#0F766E', local: '#0F766E', algo: '#0F766E', energy: '#0F766E', labs: '#0F766E', freight: '#0F766E', skills: '#0F766E', kitchens: '#0F766E', junction: '#0F766E' }[P] || '#C8962F';
  var CHIPS = {
    home: ['What do your AI agents do?', 'How do I book a strategy call?', 'Who approves what the agents do?'],
    app: ['I can\u2019t sign in', 'Where is my CRM?', 'How do approvals work?'],
    cxo: ['Is it free to join?', 'How do I apply?', 'What is the AI Skill Check?'],
    brands: ['What do the plans include?', 'How does the store work?', 'Can I talk to a person?'],
    school: ['When does cohort 1 start?', 'Are the first weeks free?', 'Who is it for?'],
    estates: ['Where does the project data come from?', 'Are you a broker?', 'How do I search?'],
    campus: ['What can I search here?', 'Is it open yet?', 'Can I talk to a person?'],
    money: ['Is SIXXAB Money free?', 'What is the 90-day plan?', 'Can I talk to a person?'],
    library: ['I didn\u2019t get my download link', 'How do refunds work?', 'What is Founding Member access?'],
    finserv: ['When will it open?', 'Can I talk to a person?'],
    health: ['When will it open?', 'Can I talk to a person?'],
    agri: ['When will it open?', 'Can I talk to a person?'],
    tech: ['When will it open?', 'Can I talk to a person?'],
    bazaar: ['When will it open?', 'Can I talk to a person?'],
    energy: ['How does the solar calculator work?', 'When will it open?'],
    labs: ['Is this for patients?', 'When will it open?'],
    freight: ['Can I book a truck?', 'When will it open?'],
    skills: ['Who is this for?', 'When will it open?'],
    kitchens: ['Can I order food here?', 'When will it open?'],
    junction: ['What can I plan here?', 'When will it open?'],
    modernize: ['What does the free scan do?', 'What does a pilot cost?', 'Can I talk to a person?'],
    workforce: ['Is this about cutting jobs?', 'What does a pilot cost?', 'Can I talk to a person?'],
    local: ['Which areas do you serve?', 'When will it open?', 'Can I talk to a person?'],
  }[P] || ['What can SIXXAB do for my business?', 'Can I talk to a person?'];
  var GREETING = MINORS
    ? 'Hey! I\u2019m ' + NAME + ', the SIXXAB help bot. Ask me anything about this page. If you\u2019re under 18, ask a parent or guardian to help with sign-ups or talking to our team.'
    : HEALTH
      ? 'Hi! I\u2019m ' + NAME + ', the SIXXAB help bot. Please don\u2019t share any health details here. If it\u2019s urgent, call your local emergency number.'
      : 'Hey! I\u2019m ' + NAME + ', the SIXXAB help bot \u2728 Ask me anything about this page, or tap a question.';
  var left = !!document.getElementById('fab');

  var css = '' +
    '.zb,.zb *{box-sizing:border-box;font-family:Inter,"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif}' +
    '.zb-fab{position:fixed;' + (left ? 'left' : 'right') + ':max(16px,env(safe-area-inset-' + (left ? 'left' : 'right') + ',0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147483000;display:flex;align-items:center;gap:8px;border:1px solid rgba(20,33,61,.12);background:#FFFDF8;color:#14213D;border-radius:999px;padding:8px 14px 8px 8px;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 10px 30px rgba(20,33,61,.18);transition:transform .15s ease}' +
    '.zb-fab:hover{transform:translateY(-2px)}.zb-fab:focus-visible,.zb button:focus-visible,.zb input:focus-visible,.zb textarea:focus-visible{outline:3px solid ' + ACCENT + ';outline-offset:2px}' +
    '.zb-av{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;background:linear-gradient(135deg,#F3D27A,#C8962F);color:#14213D;font:800 16px/1 "Bricolage Grotesque","Plus Jakarta Sans",sans-serif;flex:none}' +
    '.zb-dot{width:8px;height:8px;border-radius:50%;background:#22A06B;box-shadow:0 0 0 3px rgba(34,160,107,.18)}' +
    '.zb-box{position:fixed;' + (left ? 'left' : 'right') + ':max(16px,env(safe-area-inset-' + (left ? 'left' : 'right') + ',0px));bottom:calc(72px + env(safe-area-inset-bottom,0px));z-index:2147483001;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100svh - 100px));background:#FFFDF8;color:#14213D;border:1px solid rgba(20,33,61,.12);border-radius:22px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(20,33,61,.28)}' +
    '.zb-box[hidden]{display:none}' +
    '.zb-top{display:flex;align-items:center;gap:10px;padding:14px 14px 12px;border-bottom:1px solid rgba(20,33,61,.08);background:linear-gradient(180deg,' + ACCENT + '14,transparent)}' +
    '.zb-top b{display:block;font-size:15px}.zb-top small{display:flex;align-items:center;gap:6px;color:#5B6478;font-size:12px}' +
    '.zb-x{margin-left:auto;border:0;background:transparent;font-size:22px;line-height:1;color:#5B6478;cursor:pointer;padding:4px 8px;border-radius:8px}' +
    '.zb-msgs{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}' +
    '.zb-m{max-width:86%;padding:10px 12px;border-radius:16px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}' +
    '.zb-b{background:#F1ECE1;border-bottom-left-radius:6px;align-self:flex-start}.zb-u{background:' + ACCENT + ';color:#fff;border-bottom-right-radius:6px;align-self:flex-end}' +
    '.zb-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 8px}' +
    '.zb-chip{border:1px solid ' + ACCENT + '55;background:#fff;color:#14213D;border-radius:999px;padding:6px 10px;font-size:12.5px;cursor:pointer}' +
    '.zb-row{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(20,33,61,.08)}' +
    '.zb-row input{flex:1;min-width:0;border:1px solid rgba(20,33,61,.18);border-radius:12px;padding:10px 12px;font-size:16px;background:#fff;color:#14213D}' +
    '.zb-send{border:0;border-radius:12px;background:#14213D;color:#fff;font-weight:700;padding:0 14px;cursor:pointer}' +
    '.zb-person{margin:0 12px 12px;border:1px dashed ' + ACCENT + ';background:transparent;color:#14213D;border-radius:12px;padding:9px;font-weight:700;font-size:13px;cursor:pointer}' +
    '.zb-form{padding:14px;display:flex;flex-direction:column;gap:9px;overflow:auto;flex:1}' +
    '.zb-form label{font-size:12.5px;color:#5B6478;display:flex;flex-direction:column;gap:4px}' +
    '.zb-form input[type=text],.zb-form textarea{border:1px solid rgba(20,33,61,.18);border-radius:12px;padding:10px 12px;font-size:16px;background:#fff;color:#14213D}' +
    '.zb-form textarea{min-height:84px;resize:vertical}' +
    '.zb-tick{flex-direction:row!important;align-items:flex-start;gap:8px!important;color:#14213D!important}' +
    '.zb-err{color:#B42318;font-size:13px;min-height:1em}' +
    '.zb-note{font-size:11.5px;color:#5B6478}' +
    '.zb-typing{display:inline-flex;gap:4px}.zb-typing i{width:6px;height:6px;border-radius:50%;background:#8A90A2;animation:zbp 1s infinite}.zb-typing i:nth-child(2){animation-delay:.15s}.zb-typing i:nth-child(3){animation-delay:.3s}' +
    '@keyframes zbp{0%,80%,100%{opacity:.3}40%{opacity:1}}@media (prefers-reduced-motion:reduce){.zb-fab{transition:none}.zb-typing i{animation:none}}';

  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var root = el('div', { class: 'zb' });
  root.appendChild(el('style', {}, css));
  var fab = el('button', { class: 'zb-fab', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'zb-box', 'aria-label': 'Open ' + NAME + ', SIXXAB help chat' }, '<span class="zb-av" aria-hidden="true">Z</span>Ask ' + NAME);
  var box = el('section', { class: 'zb-box', id: 'zb-box', role: 'dialog', 'aria-label': NAME + ', SIXXAB help', hidden: '' });
  box.innerHTML = '<div class="zb-top"><span class="zb-av" aria-hidden="true">Z</span><div><b>' + NAME + '</b><small><span class="zb-dot"></span>SIXXAB help bot \u00b7 a person is one tap away</small></div><button class="zb-x" type="button" aria-label="Close">\u00d7</button></div><div class="zb-view"></div>';
  root.appendChild(fab); root.appendChild(box);
  (document.body || document.documentElement).appendChild(root);
  var view = box.querySelector('.zb-view');
  view.style.cssText = 'flex:1;display:flex;flex-direction:column;min-height:0';

  var hist = []; var lines = []; var busy = false; var started = false; var msgs, input;

  function chatView() {
    view.innerHTML = '<div class="zb-msgs" aria-live="polite"></div><div class="zb-chips"></div><form class="zb-row"><input type="text" maxlength="500" placeholder="Type your question" aria-label="Your question" autocomplete="off"><button class="zb-send" type="submit">Send</button></form><button class="zb-person" type="button">Talk to a person</button>';
    msgs = view.querySelector('.zb-msgs'); input = view.querySelector('input');
    lines.forEach(function (l) { bubble(l.who, l.text, true); });
    if (!lines.length) bubble('b', GREETING);
    var chips = view.querySelector('.zb-chips');
    if (hist.length === 0) chips.innerHTML = CHIPS.map(function (c) { return '<button class="zb-chip" type="button">' + esc(c) + '</button>'; }).join('');
    chips.onclick = function (e) { var b = e.target.closest('.zb-chip'); if (b) { chips.innerHTML = ''; send(b.textContent); } };
    view.querySelector('form').onsubmit = function (e) { e.preventDefault(); chips.innerHTML = ''; send(input.value); input.value = ''; };
    view.querySelector('.zb-person').onclick = personView;
  }
  function bubble(who, text, replay) {
    var m = el('div', { class: 'zb-m zb-' + who }); m.textContent = text; msgs.appendChild(m); msgs.scrollTop = msgs.scrollHeight;
    if (!replay) lines.push({ who: who, text: text });
    return m;
  }
  function send(q) {
    q = String(q || '').trim().slice(0, 500);
    if (!q || busy) return;
    if (/talk to a person|human|real person|agent please/i.test(q) && q.length < 40) { bubble('u', q); hist.push({ role: 'user', text: q }); personView(); return; }
    busy = true; bubble('u', q); hist.push({ role: 'user', text: q });
    var wait = el('div', { class: 'zb-m zb-b' }, '<span class="zb-typing" aria-label="' + NAME + ' is typing"><i></i><i></i><i></i></span>'); msgs.appendChild(wait); msgs.scrollTop = msgs.scrollHeight;
    var ctl = window.AbortController ? new AbortController() : null; var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
    fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ask', portal: P, messages: hist }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); })
      .then(function (res) {
        wait.remove(); clearTimeout(tm);
        if (res.ok && res.j.answer) { bubble('b', res.j.answer); hist.push({ role: 'assistant', text: res.j.answer }); if (res.j.handoff) offerPerson(); }
        else { hist.pop(); bubble('b', res.j.error || ('I couldn\u2019t answer that just now. Tap \u201cTalk to a person\u201d, or write to ' + SUPPORT + '.')); if (res.status === 402) offerPerson(); }
      })
      .catch(function () { wait.remove(); clearTimeout(tm); hist.pop(); bubble('b', 'I couldn\u2019t reach the help desk just now. Tap \u201cTalk to a person\u201d, or write to ' + SUPPORT + '.'); })
      .then(function () { busy = false; if (input) input.focus(); });
  }
  function offerPerson() {
    var b = el('button', { class: 'zb-chip', type: 'button' }, 'Talk to a person'); b.onclick = personView;
    var wrap = el('div', { class: 'zb-m zb-b' }); wrap.style.background = 'transparent'; wrap.style.padding = '0'; wrap.appendChild(b); msgs.appendChild(wrap); msgs.scrollTop = msgs.scrollHeight;
  }
  function personView() {
    var lastQ = ''; for (var i = hist.length - 1; i >= 0; i--) if (hist[i].role === 'user') { lastQ = hist[i].text; break; }
    view.innerHTML = '<form class="zb-form" novalidate>' +
      '<b>Talk to a person</b><div class="zb-note">' + (MINORS ? 'A person from the SIXXAB team replies by email. If you\u2019re under 18, ask a parent or guardian to fill this in.' : 'A person from the SIXXAB team picks this up and replies to you directly.') + '</div>' +
      '<label>' + 'Your name' + '<input type="text" name="name" maxlength="80" autocomplete="name" required></label>' +
      '<label>' + (MINORS ? 'Email' : 'Email or WhatsApp number') + '<input type="text" name="contact" maxlength="120" autocomplete="' + (MINORS ? 'email' : 'on') + '" required></label>' +
      '<label>What do you need?<textarea name="message" maxlength="1000" required>' + esc(HEALTH ? '' : lastQ) + '</textarea></label>' +
      (HEALTH ? '<div class="zb-note">Please don\u2019t include health details. This chat is not sent with your message.</div>' : (lines.length > 1 ? '<label class="zb-tick"><input type="checkbox" name="withChat" checked> Send my chat with ' + NAME + ' too, so nobody asks twice</label>' : '')) +
      '<label class="zb-tick"><input type="checkbox" name="contactOk"> OK for the SIXXAB team to reply to me about this</label>' +
      '<div class="zb-note">Never send passwords, codes or card numbers. We use these details only to reply.</div>' +
      '<div class="zb-err" role="alert"></div>' +
      '<div style="display:flex;gap:8px"><button class="zb-person" type="button" data-back style="margin:0;flex:1">Back to chat</button><button class="zb-send" type="submit" style="flex:1;padding:10px">Send to a person</button></div></form>';
    var f = view.querySelector('form');
    f.querySelector('[data-back]').onclick = chatView;
    f.onsubmit = function (e) {
      e.preventDefault(); var err = f.querySelector('.zb-err'); err.textContent = '';
      var sendBtn = f.querySelector('.zb-send'); sendBtn.disabled = true; sendBtn.textContent = 'Sending\u2026';
      var withChat = f.elements.withChat ? f.elements.withChat.checked : false;
      var transcript = withChat ? lines.slice(1).map(function (l) { return (l.who === 'u' ? 'Visitor: ' : NAME + ': ') + l.text; }) : [];
      fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'handoff', portal: P, name: f.elements.name.value, contact: f.elements.contact.value, message: f.elements.message.value, page: location.host + location.pathname, transcript: transcript, contactOk: f.elements.contactOk.checked }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (res.ok && res.j.ok) {
            var who = esc(f.elements.contact.value.trim());
            view.innerHTML = '<div class="zb-form"><b>Sent \u2714</b><p style="margin:0;font-size:14px;line-height:1.5">Your message is with the SIXXAB team' + (res.j.ticket ? ' as ticket #' + esc(res.j.ticket) : '') + '. A person will reply to ' + who + '.</p><button class="zb-person" type="button" style="margin:8px 0 0">Back to chat</button></div>';
            view.querySelector('button').onclick = chatView;
          } else { err.textContent = res.j.error || ('That didn\u2019t send. Please write to ' + SUPPORT + '.'); sendBtn.disabled = false; sendBtn.textContent = 'Send to a person'; }
        })
        .catch(function () { err.textContent = 'That didn\u2019t send. Please write to ' + SUPPORT + '.'; sendBtn.disabled = false; sendBtn.textContent = 'Send to a person'; });
    };
    var first = f.querySelector('input'); if (first) first.focus();
  }
  function open() { box.hidden = false; fab.setAttribute('aria-expanded', 'true'); if (!started) { started = true; chatView(); } if (input) input.focus(); }
  function close() { box.hidden = true; fab.setAttribute('aria-expanded', 'false'); fab.focus(); }
  fab.onclick = function () { box.hidden ? open() : close(); };
  // Any link to #chat on a page (the landing page's "Chat with us now" tile) opens this chat.
  document.addEventListener('click', function (e) { var a = e.target && e.target.closest && e.target.closest('a[href="#chat"]'); if (a) { e.preventDefault(); open(); } });
  if (location.hash === '#chat') open();
  box.querySelector('.zb-x').onclick = close;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
})();
