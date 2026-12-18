// A founder's public SIXXAB Brands store at brands.sixxab.ai/s/<link> (and sixxab.ai/brands/s/<link>).
// Loads the live catalog from /api/brandstore, keeps a cart in this tab, saves the order for the founder, then opens
// WhatsApp on the customer's own phone with the order message and, when the store has one, a UPI link to pay.
// Everything from the store is written as text, never as HTML.
(function () {
  'use strict';
  var root = document.getElementById('shop');
  var slug = (location.pathname.match(/\/s\/([a-z0-9-]{3,40})\/?$/) || [])[1] || '';
  var shop = null;
  var cart = {};

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function rupees(n) { return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function status(text) { root.textContent = ''; root.appendChild(el('p', { class: 'sh-wait', text: text })); }

  function load() {
    if (!slug) { status('This store link is not right. Check the link you were sent.'); return; }
    fetch('/api/brandstore?slug=' + encodeURIComponent(slug)).then(function (r) {
      return r.json().then(function (b) { if (!r.ok) throw new Error(b.error || 'This store is not open yet.'); return b; });
    }).then(function (b) { shop = b.shop; render(); }).catch(function (e) { status(e.message || 'This store could not open just now.'); });
  }

  function count() { return Object.keys(cart).reduce(function (s, k) { return s + cart[k]; }, 0); }
  function total() {
    return Math.round(shop.products.reduce(function (s, p) { return s + (cart[p.id] || 0) * p.price; }, 0) * 100) / 100;
  }
  function setQty(id, q) { if (q <= 0) delete cart[id]; else cart[id] = Math.min(99, q); render(); }

  function render() {
    document.title = shop.name + ' | Order on WhatsApp';
    document.getElementById('sh-badge').hidden = !shop.badge;
    root.textContent = '';
    root.appendChild(el('header', { class: 'sh-head' }, [
      el('h1', { text: shop.name }),
      shop.tagline ? el('p', { class: 'sh-tag', text: shop.tagline }) : null,
      shop.city ? el('p', { class: 'sh-city', text: shop.city }) : null,
      shop.about ? el('p', { class: 'sh-about', text: shop.about }) : null,
    ]));
    var list = el('ul', { class: 'sh-grid', 'aria-label': 'Products' });
    shop.products.forEach(function (p) {
      var q = cart[p.id] || 0;
      var img = /^https:\/\//.test(p.imageUrl) ? el('img', { src: p.imageUrl, alt: p.name, loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('div', { class: 'sh-noimg', 'aria-hidden': 'true' });
      var price = el('p', { class: 'sh-price', text: rupees(p.price) });
      if (p.mrp > p.price) price.appendChild(el('s', { text: rupees(p.mrp) }));
      var buy = !p.inStock ? el('p', { class: 'sh-out', text: 'Out of stock' })
        : q ? el('div', { class: 'sh-qty' }, [
          el('button', { type: 'button', 'aria-label': 'One less ' + p.name, text: '−', onclick: function () { setQty(p.id, q - 1); } }),
          el('span', { text: String(q) }),
          el('button', { type: 'button', 'aria-label': 'One more ' + p.name, text: '+', onclick: function () { setQty(p.id, q + 1); } }),
        ])
        : el('div', { class: 'sh-qty' }, [el('button', { type: 'button', class: 'sh-add', text: 'Add', onclick: function () { setQty(p.id, 1); } })]);
      list.appendChild(el('li', { class: 'sh-item', 'data-product': p.id }, [img, el('h2', { text: p.name }), price, p.description ? el('p', { text: p.description }) : null, buy]));
    });
    root.appendChild(list);
    if (!shop.products.length) root.appendChild(el('p', { class: 'sh-wait', text: 'Products are coming soon.' }));
    if (count()) root.appendChild(cartBar());
  }

  function cartBar() {
    var name = el('input', { name: 'customer', placeholder: 'Your first name', maxlength: '60', autocomplete: 'given-name', 'aria-label': 'Your first name' });
    var area = el('input', { name: 'area', placeholder: 'Area or pin code', maxlength: '80', 'aria-label': 'Area or pin code' });
    var note = el('input', { name: 'note', placeholder: 'Note for the store (optional)', maxlength: '200', 'aria-label': 'Note for the store' });
    var err = el('p', { class: 'sh-err', role: 'alert' });
    var go = el('button', { type: 'submit', class: 'sh-btn go', text: 'Order on WhatsApp' });
    var form = el('form', { class: 'sh-form', onsubmit: function (e) {
      e.preventDefault(); err.textContent = '';
      if (!name.value.trim()) { err.textContent = 'Please add your first name.'; name.focus(); return; }
      go.disabled = true; go.textContent = 'Sending…';
      fetch('/api/brandstore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        slug: slug, customer: name.value.trim(), area: area.value.trim(), note: note.value.trim(),
        items: Object.keys(cart).map(function (id) { return { id: id, qty: cart[id] }; }),
      }) }).then(function (r) {
        return r.json().then(function (b) { if (!r.ok) throw new Error(b.error || 'The order did not go through.'); return b; });
      }).then(done).catch(function (e2) { err.textContent = e2.message; go.disabled = false; go.textContent = 'Order on WhatsApp'; });
    } }, [name, area, note, go]);
    return el('div', { class: 'sh-cart', role: 'region', 'aria-label': 'Your order' }, [el('div', { class: 'sh-cart-in' }, [
      el('div', { class: 'sh-sum' }, [el('span', { text: count() + (count() === 1 ? ' item' : ' items') }), el('span', { text: rupees(total()) })]),
      form, err,
    ])]);
  }

  // Only payment pages on these hosts are shown, the same list the server accepts (core/brandhub.ts PAY_LINK_HOSTS).
  var PAY_HOSTS = ['rzp.io', 'razorpay.me', 'pages.razorpay.com', 'buy.stripe.com', 'paypal.me', 'www.paypal.me', 'imjo.in', 'www.instamojo.com', 'payments.cashfree.com'];
  function payLink(v) {
    try { var u = new URL(String(v || '')); return u.protocol === 'https:' && !u.username && !u.password && !u.port && PAY_HOSTS.indexOf(u.hostname.toLowerCase()) >= 0 ? u.toString() : ''; } catch (e) { return ''; }
  }

  function done(b) {
    cart = {};
    var wa = 'https://wa.me/' + encodeURIComponent(b.whatsapp) + '?text=' + encodeURIComponent(b.message);
    render();
    var box = el('section', { class: 'sh-done', 'aria-label': 'Order sent' }, [
      el('h2', { text: 'Order ' + b.order.number + ' is ready' }),
      el('p', { text: 'Send it to ' + shop.name + ' on WhatsApp to confirm. Total ' + rupees(b.order.total) + '.' }),
      el('a', { class: 'sh-btn', href: wa, target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
      b.upi ? el('a', { class: 'sh-btn alt', href: b.upi, text: 'Pay ' + rupees(b.order.total) + ' by UPI' }) : null,
      b.upi ? el('p', { text: 'The UPI link opens your UPI app on this phone. Pay once the store confirms your order.' }) : null,
      payLink(b.payLink) ? el('a', { class: 'sh-btn alt', href: payLink(b.payLink), target: '_blank', rel: 'noopener noreferrer', text: 'Pay by card or netbanking' }) : null,
      payLink(b.payLink) ? el('p', { text: 'This opens ' + shop.name + '\u2019s own payment page. Enter ' + rupees(b.order.total) + ' and order ' + b.order.number + ' there.' }) : null,
    ]);
    root.insertBefore(box, root.children[1] || null);
    box.scrollIntoView({ behavior: 'smooth' });
  }

  load();
})();
