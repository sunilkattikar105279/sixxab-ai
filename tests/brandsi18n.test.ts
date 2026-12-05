// SIXXAB Brands startup page in Hindi and Marathi: every string brands.js draws there has both translations,
// number ranges keep their numbers, and the values sent on to the workspace stay in English.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const I18N = readFileSync(new URL('../content/brands/i18n.js', import.meta.url), 'utf8');
const BRANDS = readFileSync(new URL('../content/brands/brands.js', import.meta.url), 'utf8');

function load(search: string) {
  const store = new Map<string, string>();
  const document = { documentElement: { lang: 'en' }, title: 'SIXXAB Brands | Start your brand and sell your first batch', body: {},
    querySelectorAll: () => [], createTreeWalker: () => ({ nextNode: () => null }) };
  const window: Record<string, unknown> = {};
  vm.runInNewContext(I18N, { window, document, location: { search, href: 'https://brands.sixxab.ai/brands/start' + search }, URLSearchParams, URL,
    NodeFilter: { SHOW_TEXT: 4 }, localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  return { t: window.SXT as (s: string) => string, lang: window.SXLANG as string, document, store };
}

test('?lang= picks the language, is remembered, and sets the page language and title', () => {
  const hi = load('?lang=hi');
  assert.equal(hi.lang, 'hi');
  assert.equal(hi.store.get('sxb.lang'), 'hi');
  assert.equal(hi.document.documentElement.lang, 'hi');
  assert.match(hi.document.title, /अपना ब्रांड शुरू करें/);
  assert.equal(load('?lang=xx').lang, 'en');
  const en = load('');
  assert.equal(en.t('Start free'), 'Start free', 'English is left as it is');
});

test('every fixed string brands.js shows through T() has Hindi and Marathi', () => {
  const literals = [...BRANDS.matchAll(/\bTN?\((['"`])((?:(?!\1).)+)\1/g)].map((m) => m[2]).filter((s) => !s.includes('${'));
  assert.ok(literals.length > 30, `found ${literals.length}`);
  for (const lang of ['hi', 'mr']) {
    const { t } = load('?lang=' + lang);
    for (const s of literals) assert.notEqual(t(s.replace(/\\'/g, "'")), s.replace(/\\'/g, "'"), `${lang}: ${s}`);
  }
});

test('ranges keep their numbers in both languages', () => {
  assert.equal(load('?lang=hi').t('300 to 1,000 pairs'), '300 से 1,000 जोड़ी');
  assert.equal(load('?lang=mr').t('60 to 75%'), '60 ते 75%');
  assert.equal(load('?lang=mr').t('₹5 to 20 lakh'), '₹5 ते 20 लाख');
  assert.equal(load('?lang=hi').t('$10K to $50K'), '$10K से $50K');
  assert.equal(load('?lang=hi').t(' a month'), ' प्रति माह', 'surrounding spaces are kept');
});

test('onboarding answers sent to the workspace stay in English', () => {
  assert.match(BRANDS, /data-k="stage" data-v="\$\{s\[0\]\}">\$\{T\(s\[0\]\)\}/);
  assert.match(BRANDS, /data-k="cat" data-v="\$\{esc\(c\[0\]\)\}">\$\{esc\(T\(c\[0\]\)\)\}/);
  assert.match(BRANDS, /data-k="budget" data-v="\$\{b\}">\$\{T\(b\)\}/);
  assert.match(BRANDS, /data-k="market" data-v="\$\{m\}">\$\{T\(m\)\}/);
});
