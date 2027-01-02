// SIXXAB Junction rules: one plan that needs several SIXXAB platforms. It splits the plan and passes each part on. Shared parts: core/supply-kit.ts.
import { advertCheck, supplyTeam, type Calc, type Rule } from './supply-kit.js';

export const RULES: Rule[] = [
  { level: 'ok', what: 'Monthly plans for project owners, developers and partners', why: 'We sell planning desks and listings at a fixed price.' },
  { level: 'licence', what: 'Listing a partner for one part of a plan', why: 'The papers that part’s own platform asks for apply here too: solar, labs, transport, training or food.' },
  { level: 'lawyer', what: 'One contract that covers several trades', why: 'It could make us the main contractor, liable for everyone’s work. Each supplier signs with the customer until a lawyer agrees otherwise.' },
  { level: 'never', what: 'Holding project money for the suppliers', why: 'The customer pays each supplier directly.' },
];
/** Common plans and the platforms each one needs. `to` is a path on sixxab.ai. */
export const PLANS = [
  { id: 'kitchen', to: ['kitchens', 'skills', 'freight'] }, { id: 'fleet', to: ['energy', 'skills'] }, { id: 'lab', to: ['energy', 'labs'] },
  { id: 'cold', to: ['freight', 'kitchens', 'skills'] }, { id: 'crew', to: ['skills', 'energy'] }, { id: 'shed', to: ['freight', 'energy'] },
] as const;
const PARTS = ['space', 'equipment', 'energy', 'transport', 'people'] as const;
export const CALC: Calc = {
  fields: [
    { id: 'space', value: 300_000, min: 0, max: 1_000_000_000, step: 10_000 },
    { id: 'equipment', value: 650_000, min: 0, max: 1_000_000_000, step: 10_000 },
    { id: 'energy', value: 230_000, min: 0, max: 1_000_000_000, step: 10_000 },
    { id: 'transport', value: 90_000, min: 0, max: 1_000_000_000, step: 10_000 },
    { id: 'people', value: 80_000, min: 0, max: 1_000_000_000, step: 10_000 },
    { id: 'spare', value: 10, min: 0, max: 100, step: 1 },
  ],
  run(v) {
    const parts = PARTS.reduce((t, k) => t + v[k], 0), spare = parts * v.spare / 100;
    return [{ id: 'parts', kind: 'inr', value: parts }, { id: 'spare', kind: 'inr', value: spare }, { id: 'total', kind: 'inr', value: parts + spare }];
  },
};
export const checkAd = advertCheck([[/\b(turnkey at any cost|on time,? every time)\b/i, 'Say who does each part and on what terms.']]);
export const AGENTS = supplyTeam({ buyers: 'businesses whose plan needs several trades', suppliers: 'partners for each part of a plan', papers: 'the licence each part of the plan needs', quote: 'solar panels, two chargers and driver training for one warehouse', campaign: 'an industrial park with units to let', numbers: 'the whole budget with a reserve for surprises' });
