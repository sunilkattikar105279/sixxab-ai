// SIXXAB Brand House (core/brandhouse.ts, server/routes/brandhouse.ts): the page's enquiry form becomes a lead in the
// SIXXAB CRM on the SIXXAB Brands line. Bots are dropped quietly, visitors are capped, and nothing is sent or charged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MemoryStore } from '../core/store.js';
import { loadCrm } from '../core/crm.js';
import { businessLineOf } from '../core/business-line.js';
import { BRAND_HOUSE_INTERESTS, BRAND_HOUSE_LOCATIONS, BrandHouseLimiter, brandHouseNiche, brandHouseNote, checkBrandHouseEnquiry, looksLikeBot } from '../core/brandhouse.js';
import { receiveBrandHouse } from '../server/routes/brandhouse.js';
import { HttpError } from '../server/context.js';

const NOW = Date.parse('2026-12-31T10:00:00Z');
const good = {
  name: 'Asha Patil', phone: '+91 98220 12345', email: 'Asha@Example.com', brand: 'Satara Gold Honey', interest: 'Brand shelf slot',
  team: '3', start: 'Next month', offer: 'Packaging design help', message: 'Can we do a tasting day?', consent: true,
};
const post = (body: unknown, ip = '1.2.3.4') => new Request('https://brands.sixxab.ai/api/brandhouse', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body),
});
const form = (extra: Record<string, unknown> = {}) => ({ ...good, t: NOW - 20_000, website: '', ...extra });

test('brand house: a complete enquiry is cleaned and lands on the SIXXAB Brands line', () => {
  const e = checkBrandHouseEnquiry({ ...good, message: '  Can   we\u0007 talk? ' });
  assert.equal(e.email, 'asha@example.com');
  assert.equal(e.team, 3);
  assert.equal(e.message, 'Can we talk?');
  assert.equal(businessLineOf(brandHouseNiche(e)), 'SIXXAB Brands');
  assert.match(brandHouseNote(e), /Interested in: Brand shelf slot/);
  assert.match(brandHouseNote(e), /Consent to be contacted/);
});

test('brand house: consent, name, a way to reach them and the interest are checked in plain words', () => {
  assert.throws(() => checkBrandHouseEnquiry({ ...good, consent: false }), /Tick the box/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, consent: 'yes' }), /Tick the box/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, name: ' ' }), /name is needed/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, phone: '', email: '' }), /WhatsApp number or an email/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, phone: 'call me' }), /phone number/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, email: 'asha@' }), /email address/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, interest: 'A yacht' }), /Pick what you are interested in/);
  assert.throws(() => checkBrandHouseEnquiry({ ...good, team: '400' }), /Team size/);
  assert.equal(checkBrandHouseEnquiry({ ...good, phone: '', team: '' }).team, null);
});

test('brand house: a filled hidden field or a form sent too fast is a bot', () => {
  assert.equal(looksLikeBot({ t: NOW - 20_000, website: '' }, NOW), false);
  assert.equal(looksLikeBot({ t: NOW - 20_000, website: 'spam.example' }, NOW), true);
  assert.equal(looksLikeBot({ t: NOW - 500 }, NOW), true);
  assert.equal(looksLikeBot({}, NOW), true);
});

test('brand house: the route records one lead, drops bots quietly and caps a visitor', async () => {
  const s = new MemoryStore(), home = async () => 'home', lim = new BrandHouseLimiter(2, 100);
  const r = await receiveBrandHouse(post(form()), s, home, lim, NOW);
  assert.deepEqual(await r.json(), { ok: true });
  let crm = await loadCrm(s, 'home');
  assert.equal(crm.contacts.length, 1);
  assert.equal(businessLineOf(crm.contacts[0].niche), 'SIXXAB Brands');
  assert.match(crm.contacts[0].notes, /Satara Gold Honey/);

  const bot = await receiveBrandHouse(post(form({ website: 'x' })), s, home, lim, NOW);
  assert.deepEqual(await bot.json(), { ok: true });
  crm = await loadCrm(s, 'home');
  assert.equal(crm.contacts.length, 1, 'a bot adds nothing');

  await receiveBrandHouse(post(form({ email: 'b@example.com', phone: '' })), s, home, lim, NOW);
  await assert.rejects(receiveBrandHouse(post(form({ email: 'c@example.com', phone: '' })), s, home, lim, NOW), (e: unknown) => e instanceof HttpError && e.status === 429);
  await assert.rejects(receiveBrandHouse(post(form({ interest: 'nope' }), '9.9.9.9'), s, home, lim, NOW), (e: unknown) => e instanceof HttpError && e.status === 400);
  await assert.rejects(receiveBrandHouse(post(form(), '8.8.8.8'), s, async () => null, new BrandHouseLimiter(), NOW), (e: unknown) => e instanceof HttpError && e.status === 503);
});

test('brand house: the page offers every interest, keeps noindex and never shows a street address', () => {
  const html = fs.readFileSync(new URL('../content/brands/house/index.html', import.meta.url), 'utf8');
  for (const i of BRAND_HOUSE_INTERESTS) assert.ok(html.includes(`>${i}<`), i);
  assert.match(html, /<meta name="robots" content="noindex">/);
  for (const l of BRAND_HOUSE_LOCATIONS) assert.ok(html.includes(`>${l}<`), l);
  for (const area of ['Wakad', 'Pimple Saudagar', 'Hinjewadi']) assert.ok(html.includes(`<h3>${area}</h3>`), area);
  assert.doesNotMatch(html, /White ?Square|Hinjewadi Road|411057|\b304\b|Prime ?Square|Kunal Icon|\b404\b/i);
  assert.doesNotMatch(html, /<script(?![^>]*src=)/, 'no inline scripts (the site CSP allows only same-origin scripts)');
});

test('brand house: each real enquiry emails the admins once, never the visitor, and a failed email still keeps the lead', async () => {
  const s = new MemoryStore(), home = async () => 'org_home', env = { ADMIN_EMAILS: 'owner@example.com, Owner@example.com' };
  const sent: { to: string[]; subject: string; text: string; replyTo?: string }[] = [];
  const mailer = async (m: { to: string[]; subject: string; text: string; replyTo?: string }) => { sent.push(m); return { sent: true, detail: 'ok' }; };
  const r = await receiveBrandHouse(post(form()), s, home, new BrandHouseLimiter(), NOW, mailer, env);
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ['owner@example.com']);
  assert.match(sent[0].subject, /^Brand House enquiry: Asha Patil \(Brand shelf slot\)$/);
  assert.match(sent[0].text, /SIXXAB Brands line: https:\/\/sixxab\.ai\/app\?tab=crm/);
  assert.equal(sent[0].replyTo, 'asha@example.com');
  // A bot sends nothing; with no admin address nothing is sent; a mail failure still saves the lead and answers ok.
  await receiveBrandHouse(post(form({ website: 'x' }), '7.7.7.7'), s, home, new BrandHouseLimiter(), NOW, mailer, env);
  assert.equal(sent.length, 1);
  await receiveBrandHouse(post(form({ email: 'x@example.com', phone: '' }), '6.6.6.6'), s, home, new BrandHouseLimiter(), NOW, mailer, {});
  assert.equal(sent.length, 1);
  const failing = async () => ({ sent: false, detail: 'Resend 403' });
  const ok = await receiveBrandHouse(post(form({ email: 'y@example.com', phone: '' }), '5.5.5.5'), s, home, new BrandHouseLimiter(), NOW, failing, env);
  assert.equal(ok.status, 200);
  assert.ok((await loadCrm(s, 'org_home')).contacts.some((c) => c.email === 'y@example.com'));
});

test('brand house: the location they pick is kept on the lead and in the alert, and an unknown one is dropped', async () => {
  assert.equal(checkBrandHouseEnquiry({ ...good, location: 'Pimple Saudagar' }).location, 'Pimple Saudagar');
  assert.equal(checkBrandHouseEnquiry({ ...good, location: 'Mars' }).location, '');
  assert.match(brandHouseNote(checkBrandHouseEnquiry({ ...good, location: 'Wakad' })), /Location: Wakad/);
  const sent: { text: string }[] = [];
  await receiveBrandHouse(post(form({ location: 'Hinjewadi (opening soon)' }), '4.4.4.4'), new MemoryStore(), async () => 'org_home', new BrandHouseLimiter(), NOW, async (m) => { sent.push(m); return { sent: true, detail: 'ok' }; }, { ADMIN_EMAILS: 'owner@example.com' });
  assert.match(sent[0].text, /Location: Hinjewadi \(opening soon\)/);
});
