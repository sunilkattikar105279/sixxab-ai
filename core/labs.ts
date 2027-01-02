// SIXXAB Labs rules: equipment, software and sample collection for diagnostic labs in India. Business supplies only: no patients, no test
// orders and no referrals. The shared parts are in core/supply-kit.ts.
import { advertCheck, payback, supplyTeam, type Calc, type Rule } from './supply-kit.js';

const NMC = 'https://medicaldialogues.in/pdf_upload/2026/10/07/nmc-guidelines-on-ethical-advertising-and-public-communication-478642.pdf';
export const RULES: Rule[] = [
  { level: 'ok', what: 'Monthly plans for labs and the firms that supply them', why: 'We sell our own desk and campaigns to businesses at a fixed price.' },
  { level: 'licence', what: 'Listing a seller of medical devices', why: 'The seller must hold the medical device licence that covers the product. We ask for the number first.' },
  { level: 'lawyer', what: 'A fee on equipment or software sold to a lab', why: 'A health lawyer must agree the model before we earn on a sale.' },
  { level: 'never', what: 'Any fee, lead payment or paid ranking on patients, tests or referrals', why: 'Doctors may not pay or receive commissions for patients, and we keep well away from it.', src: NMC },
  { level: 'never', what: 'Patient names, samples or results on this platform', why: 'Labs keep their own records. Our forms ask about the lab, never about a patient.' },
];
/** Working days a lab runs in a month. */
export const LAB_DAYS = 26;
export const CALC: Calc = {
  fields: [
    { id: 'price', value: 650_000, min: 10_000, max: 50_000_000, step: 10_000 },
    { id: 'tests', value: 40, min: 1, max: 5_000, step: 1 },
    { id: 'charge', value: 180, min: 1, max: 20_000, step: 10 },
    { id: 'reagent', value: 70, min: 0, max: 20_000, step: 5 },
    { id: 'running', value: 35_000, min: 0, max: 5_000_000, step: 1_000 },
  ],
  run({ price, tests, charge, reagent, running }) {
    const each = charge - reagent, left = tests * LAB_DAYS * each - running;
    return [{ id: 'each', kind: 'inr', value: each }, { id: 'left', kind: 'inr', value: left }, { id: 'months', kind: 'months', value: payback(price, left) }];
  },
};
export const checkAd = advertCheck([
  [/\b(cure[sd]?|painless|success rate|patients? (say|stor)|testimonial|discount|\d+\s?% off|free (test|check-?up)|refer(ral)? (bonus|reward|fee))\b/i, 'Health adverts cannot use cures, patient stories, discounts or referral rewards.'],
  [/इलाज पक्का|दर्दरहित|वेदनारहित|छूट|सवलत|मुफ़्त जांच|मोफत तपासणी/, 'Health adverts cannot use cures, patient stories, discounts or referral rewards.'],
]);
export const AGENTS = supplyTeam({ buyers: 'diagnostic labs', suppliers: 'lab equipment, software and sample-transport firms', papers: 'the medical device licence and service terms', quote: 'a biochemistry analyser with reagents and service for three years', campaign: 'a lab equipment supplier that sells to labs, not to patients', numbers: 'the months until an analyser has paid for itself' });
