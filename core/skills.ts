// SIXXAB Skills rules: trainers, courses and learning tools for employers, colleges and adult learners in India. Shared parts: core/supply-kit.ts.
import { advertCheck, supplyTeam, type Calc, type Rule } from './supply-kit.js';

const COACHING = 'https://pib.gov.in/PressReleasePage.aspx?PRID=2073013';
export const RULES: Rule[] = [
  { level: 'ok', what: 'Monthly plans for training firms, employers and colleges', why: 'We sell our own desk, listings and campaigns at a fixed price.' },
  { level: 'licence', what: 'Calling a course certified', why: 'The awarding body must approve the provider. We ask for the approval before showing it.' },
  { level: 'lawyer', what: 'A share of a training contract', why: 'The contract, GST and refund terms need a lawyer and an accountant first.' },
  { level: 'never', what: 'Promised jobs, selection or ranks', why: 'The consumer authority’s coaching guidelines bar these claims.', src: COACHING },
  { level: 'never', what: 'Selling learners’ phone numbers, or steering a learner for a fee', why: 'Learners choose. Anyone under 18 is handled through a parent or the college.', src: COACHING },
];
export const CALC: Calc = {
  fields: [
    { id: 'seats', value: 25, min: 1, max: 1_000, step: 1 },
    { id: 'fee', value: 6_000, min: 0, max: 1_000_000, step: 100 },
    { id: 'trainer', value: 60_000, min: 0, max: 10_000_000, step: 1_000 },
    { id: 'room', value: 25_000, min: 0, max: 10_000_000, step: 1_000 },
  ],
  run({ seats, fee, trainer, room }) {
    const cost = trainer + room;
    return [{ id: 'even', kind: 'num', value: fee > 0 ? Math.ceil(cost / fee) : null }, { id: 'each', kind: 'inr', value: cost / seats }, { id: 'left', kind: 'inr', value: seats * fee - cost }];
  },
};
export const checkAd = advertCheck([
  [/\b(job (guarantee|offer|security)|placement|selection|rank ?holders?|toppers?|pass rate)\b/i, 'Job, rank and selection claims need proof, the course name and how long the learner studied. Leave them out.'],
  [/पक्की नौकरी|नोकरी पक्की|चयन|निवड निश्चित|टॉपर/, 'Job, rank and selection claims need proof, the course name and how long the learner studied. Leave them out.'],
]);
export const AGENTS = supplyTeam({ buyers: 'employers, colleges and adult learners', suppliers: 'trainers, academies and learning-tool firms', papers: 'trainer certificates and awarding-body approvals', quote: 'food-safety training for 24 kitchen staff', campaign: 'an electrician course with an open batch', numbers: 'how many learners a batch needs to cover its cost' });
