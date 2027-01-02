// SIXXAB Energy rules: rooftop solar, EV charging, electric fleets and batteries in India. The shared parts are in core/supply-kit.ts.
import { advertCheck, payback, supplyTeam, type Calc, type Rule } from './supply-kit.js';

export const RULES: Rule[] = [
  { level: 'ok', what: 'Monthly plans for installers, charging sites and societies', why: 'We sell our own desk and campaigns at a fixed price. We do not install, sell power or hold project money.' },
  { level: 'licence', what: 'Listing an installer for subsidised home solar', why: 'The installer must be registered with the PM Surya Ghar scheme. We ask for the vendor number before showing “papers checked”.', src: 'https://solar.delhi.gov.in/page/central-subsidy' },
  { level: 'lawyer', what: 'A fee on an installed project', why: 'A share of a project could make us an agent of the installer. A lawyer and an accountant must agree the contract and the GST first.' },
  { level: 'never', what: 'A fee on a customer’s subsidy, or a promised subsidy', why: 'The government decides who qualifies. We show the published amounts and link to the scheme.', src: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2244670' },
];

/** Units one kilowatt of rooftop solar makes in a month in much of India. A site survey gives the real figure. */
export const UNITS_PER_KW = 120;
const SUBSIDY = { firstKw: 2, perKw: 30_000, nextKw: 1, nextPerKw: 18_000 };
/** The central home subsidy as published: ₹30,000 a kW for two, ₹18,000 for the third, ₹78,000 at most. */
export const homeSubsidy = (kw: number): number => SUBSIDY.perKw * Math.min(kw, SUBSIDY.firstKw) + SUBSIDY.nextPerKw * Math.min(Math.max(0, kw - SUBSIDY.firstKw), SUBSIDY.nextKw);

export const CALC: Calc = {
  fields: [
    { id: 'units', value: 360, min: 50, max: 200_000, step: 10 },
    { id: 'tariff', value: 9, min: 1, max: 30, step: 0.5 },
    { id: 'costkw', value: 60_000, min: 20_000, max: 200_000, step: 1_000 },
  ],
  run({ units, tariff, costkw }) {
    const kw = Math.max(1, Math.round(units / UNITS_PER_KW)), cost = kw * costkw, save = Math.min(units, kw * UNITS_PER_KW) * tariff * 12;
    return [{ id: 'kw', kind: 'num', value: kw }, { id: 'cost', kind: 'inr', value: cost }, { id: 'save', kind: 'inr', value: save }, { id: 'years', kind: 'years', value: payback(cost, save) }, { id: 'subsidy', kind: 'inr', value: homeSubsidy(kw) }];
  },
};
export const checkAd = advertCheck([
  [/\b(free (solar|electricity|power)|zero (electricity )?bill|government approved)\b/i, 'Savings and subsidy depend on the home. Say “may qualify” and link to the scheme.'],
  [/(मुफ़्त|मुफ्त|मोफत) (सोलर|सौर|बिजली|वीज)|शून्य बिल/, 'Savings and subsidy depend on the home. Say “may qualify” and link to the scheme.'],
]);
export const AGENTS = supplyTeam({ buyers: 'homes, housing societies and factories', suppliers: 'solar installers, charger firms and battery suppliers', papers: 'the scheme vendor number or state electrical licence', quote: 'a 30 kW rooftop solar system for a housing society', campaign: 'a rooftop solar installer', numbers: 'solar payback in years' });
