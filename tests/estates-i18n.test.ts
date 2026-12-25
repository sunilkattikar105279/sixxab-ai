import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (l: string) => JSON.parse(readFileSync(new URL(`../content/estates/i18n/${l}.json`, import.meta.url), 'utf8')) as Record<string, string>;
const hi = read('hi'), mr = read('mr');

test('Hindi and Marathi cover the same English text', () => {
  assert.deepEqual(Object.keys(hi).sort(), Object.keys(mr).sort());
});

test('every number and name in the English text survives translation', () => {
  for (const [lang, d] of Object.entries({ hi, mr })) for (const [en, out] of Object.entries(d)) {
    assert.ok(out.trim(), `${lang}: ${en}`);
    for (const mark of ['#', '*']) assert.equal(out.split(mark).length, en.split(mark).length, `${lang} ${mark}: ${en}`);
    // #1, #2 … name a number by its place in the English text. A text uses them for all its numbers or for none.
    const named = [...out.matchAll(/#(\d)/g)].map((m) => +m[1]).sort();
    if (named.length) assert.deepEqual(named, Array.from({ length: en.split('#').length - 1 }, (_, i) => i + 1), `${lang}: ${en}`);
  }
});

test('translations hold no markup', () => {
  for (const d of [hi, mr]) for (const out of Object.values(d)) assert.doesNotMatch(out, /[<>]/);
});
