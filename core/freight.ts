// SIXXAB Freight rules: transport, storage and cold chain in India. Quotes and desks only, no trip booking. Shared parts: core/supply-kit.ts.
import { advertCheck, supplyTeam, type Calc, type Rule } from './supply-kit.js';

export const RULES: Rule[] = [
  { level: 'ok', what: 'Monthly plans for shippers, transporters and warehouses', why: 'We sell our own desk, listings and campaigns at a fixed price.' },
  { level: 'licence', what: 'Listing a transporter', why: 'Carriers must be registered. We ask for the registration or GST number, vehicle papers and insurance.', src: 'https://www.indiacode.nic.in/bitstream/123456789/2043/1/A200741.pdf' },
  { level: 'lawyer', what: 'Booking a single trip', why: 'The Carriage by Road Act counts brokers and booking companies as common carriers. A lawyer must say whether we need to register first.', src: 'https://www.indiacode.nic.in/bitstream/123456789/2043/1/A200741.pdf' },
  { level: 'never', what: 'Holding freight money or taking charge of goods', why: 'The shipper and the carrier contract with each other and pay each other.' },
];
/** Average cost in rupees of moving one tonne one kilometre, from the NCAER and DPIIT logistics cost study for 2023-24. */
export const TONNE_KM = { road: 3.78, rail: 1.96 };
export const CALC: Calc = {
  fields: [
    { id: 'km', value: 850, min: 1, max: 5_000, step: 10 },
    { id: 'tonnes', value: 9, min: 0.1, max: 5_000, step: 0.5 },
    { id: 'trips', value: 8, min: 1, max: 1_000, step: 1 },
    { id: 'paid', value: 36_000, min: 0, max: 10_000_000, step: 500 },
  ],
  run({ km, tonnes, trips, paid }) {
    const road = km * tonnes * TONNE_KM.road, rail = km * tonnes * TONNE_KM.rail;
    return [{ id: 'road', kind: 'inr', value: road }, { id: 'rail', kind: 'inr', value: rail }, { id: 'mine', kind: 'inr', value: paid / (km * tonnes) }, { id: 'gap', kind: 'inr', value: (paid - road) * trips }];
  },
};
export const checkAd = advertCheck([
  [/\b(never late|zero damage|any goods|always on time)\b/i, 'Delivery promises need terms. Give your usual transit time instead.'],
  [/कभी देर नहीं|कधीही उशीर नाही|शून्य नुकसान/, 'Delivery promises need terms. Give your usual transit time instead.'],
]);
export const AGENTS = supplyTeam({ buyers: 'manufacturers, online sellers and farms', suppliers: 'transporters, warehouses and cold-chain firms', papers: 'carrier registration, GST number, vehicle papers and insurance', quote: 'a weekly 9-tonne load from Kolhapur to Chennai', campaign: 'a cold-chain transporter', numbers: 'the cost of a tonne for each kilometre' });
