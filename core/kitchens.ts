// SIXXAB Kitchens rules: space, equipment, ingredients and packaging for cloud kitchens in India. No food orders. Shared parts: core/supply-kit.ts.
import { advertCheck, supplyTeam, type Calc, type Rule } from './supply-kit.js';

const FSSAI = 'https://taxguru.in/corporate-law/fssai-clarifies-ondc-compliance-rules-due-multi-entity-e-commerce-model.html';
export const RULES: Rule[] = [
  { level: 'ok', what: 'Monthly plans for kitchens and their suppliers', why: 'We sell our own desk, listings and campaigns at a fixed price.' },
  { level: 'licence', what: 'Listing a food business or ingredient seller', why: 'Every food seller must show a valid FSSAI number. We ask for it first.', src: FSSAI },
  { level: 'licence', what: 'Taking food orders from diners', why: 'A platform that helps with food orders needs its own central FSSAI licence. We do not take food orders.', src: FSSAI },
  { level: 'lawyer', what: 'A fee on a kitchen lease or equipment sale', why: 'A property agent’s registration may be needed. A lawyer must check first.' },
  { level: 'never', what: 'Health claims for food without proof', why: 'Food adverts may not claim to treat or prevent illness.' },
];
const DAYS = 30;
export const CALC: Calc = {
  fields: [
    { id: 'orders', value: 60, min: 1, max: 5_000, step: 1 },
    { id: 'value', value: 320, min: 20, max: 10_000, step: 10 },
    { id: 'food', value: 32, min: 0, max: 100, step: 1 },
    { id: 'app', value: 26, min: 0, max: 100, step: 1 },
    { id: 'pack', value: 18, min: 0, max: 1_000, step: 1 },
    { id: 'fixed', value: 165_000, min: 0, max: 10_000_000, step: 1_000 },
  ],
  run({ orders, value, food, app, pack, fixed }) {
    const per = value * (1 - (food + app) / 100) - pack;
    return [{ id: 'per', kind: 'inr', value: per }, { id: 'even', kind: 'num', value: per > 0 ? Math.ceil(fixed / per / DAYS) : null }, { id: 'left', kind: 'inr', value: per * orders * DAYS - fixed }];
  },
};
export const checkAd = advertCheck([
  [/\b(healthiest|cures?|immunity|chemical[- ]free|diabetic|weight loss)\b/i, 'Food adverts cannot make health claims without proof.'],
  [/रोग बरा|बीमारी ठीक|रोगप्रतिकार|मधुमेह/, 'Food adverts cannot make health claims without proof.'],
]);
export const AGENTS = supplyTeam({ buyers: 'cloud kitchens, home chefs and canteens', suppliers: 'kitchen landlords, equipment, ingredient and packaging firms', papers: 'the FSSAI number, GST number and trade licence', quote: 'a two-burner range, fryer and exhaust for a 250 sq ft kitchen', campaign: 'a cloud kitchen with a new lunch menu', numbers: 'the profit left on each order' });
