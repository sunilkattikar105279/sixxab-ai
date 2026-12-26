// Plain HTML pages for the free tools, so people can find them by search. Every example is worked out by the same functions the tools use.
import { PAY_STAGES, leaseCost } from './estates-assist.js';
import { BUILD_STAGES, buildCost } from './estates-build.js';
import { payEarly, rentOrBuy } from './estates-dream.js';

export interface ToolPage { file: string; title: string; desc: string; main: string }
const N = (n: number) => new Intl.NumberFormat('en-IN').format(Math.round(n)), rs = (n: number) => `₹${N(n)}`;
export const lakh = (n: number) => (n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : `₹${+(n / 1e5).toFixed(1)} lakh`);
const table = (heads: string[], rows: string[][]) => `<table class="stack"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${heads[i]}">${i ? c : `<b>${c}</b>`}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const list = (a: string[]) => `<ul>${a.map((x) => `<li style="margin-bottom:8px">${x}</li>`).join('')}</ul>`, h2 = (t: string) => `<h2 style="margin-top:36px">${t}</h2>`, note = (t: string) => `<p class="mut" style="margin-top:20px">${t}</p>`;
const open = (href: string, t: string) => `<p style="margin:22px 0 28px"><a class="btn pri" href="${href}">${t}</a></p>`, link = (u: string, t: string) => `<a href="${u}" rel="noopener" style="color:inherit">${t}</a>`;

export function toolPages(rates: { india: { src: string; url: string; c: Record<string, number[]> } }): ToolPage[] {
  const price = 1e7, loan = 5e6, rate = 8.5, years = 20, early = [2000, 5000, 10000, 20000].map((x) => ({ x, r: payEarly(loan, rate, years, x)! }));
  const homes = [[5e6, 15000], [7.5e6, 25000], [1e7, 35000], [2e7, 60000]].map(([p, rent]) => ({ p, rent, r: rentOrBuy({ price: p, deposit: p * 0.2, rate, rent, upkeepPct: 1, savingsRate: 6 }) }));
  const leases = [[15000, 11, 50000], [25000, 11, 100000], [40000, 24, 200000], [60000, 36, 300000]].map(([r, m, d]) => ({ r, m, d, c: leaseCost(r, m, d) }));
  const cities = Object.entries(rates.india.c).sort(([a], [b]) => a.localeCompare(b));
  return [{
    file: 'when-to-pay-the-builder', title: 'When to pay the builder: limits at each stage in Maharashtra | SIXXAB Estates', desc: 'How much of a flat’s price a builder may ask for at each stage of work, with an example for a ₹1 crore home and a free check.',
    main: `<h1>Is the builder asking too much, too soon?</h1><p>In Maharashtra, payments should follow finished work. Check the stage before you pay the next demand.</p>${open('/estates?tool=pay&s=pay-stages#tools', 'Check my payment')}
${table(['Stage finished', 'Most you should have paid in total', 'For a ₹1 crore home'], PAY_STAGES.map((s) => [s.name, `${s.upTo}%`, lakh(price * s.upTo / 100)]))}
${h2('Before each payment')}${list(['Never pay more than 10% before the agreement is registered. That limit is in the RERA law.', 'Ask for the architect’s certificate that the stage is finished.', 'Visit, or ask for a live video call, and match the work with the demand letter.', 'Pay only into the project account named in your agreement, and keep the receipt.'])}
${note('The first line is the law’s own limit. The other stages follow Maharashtra’s model agreement for sale. Your agreement may differ, so read its schedule and ask a lawyer.')}`,
  }, {
    file: 'rent-or-buy', title: 'Rent or buy a home in India: the monthly cost compared | SIXXAB Estates', desc: 'Compare rent with the money you never get back when you buy: loan interest, upkeep and what the deposit could have earned.',
    main: `<h1>Rent or buy this year?</h1><p>Do not compare rent with the loan payment. Compare it with the money you never get back when you buy.</p>${open('/estates?tool=rent&s=rent-or-buy#tools', 'Use my own numbers')}
${table(['Price of the home', 'Rent for a similar home', 'Cost of owning in year one', 'Cheaper by the month'], homes.map((x) => [lakh(x.p), `${rs(x.rent)} a month`, `${rs(x.r.buy)} a month`, `${x.r.gap > 0 ? 'Renting' : 'Buying'}, by ${rs(Math.abs(x.r.gap))}`]))}
${h2('What the cost of owning counts')}${list(['Interest on the loan, not the part that repays it.', 'Society charges, repairs and property tax.', 'What your deposit would have earned in savings.'])}
${h2('When buying still makes sense')}${list(['You will stay for many years, so the buying costs are spread out.', 'The payment is a quarter of your take-home pay or less.', 'You have six months of living costs saved after the deposit.'])}
${note('Example: 20% deposit, 8.5% loan, 1% upkeep a year and 6% on savings. Price rises, rent rises, tax and buying costs are not counted. This is education, not financial advice.')}`,
  }, {
    file: 'finish-home-loan-early', title: 'Finish your home loan early: what a small extra payment saves | SIXXAB Estates', desc: 'See how many years and how much interest an extra ₹2,000 to ₹20,000 a month saves on a ₹50 lakh home loan.',
    main: `<h1>Finish the home loan early</h1><p>A small extra payment each month goes straight to the loan, so you pay less interest every month after it.</p>${open('/estates?tool=early&s=loan-early#tools', 'Use my own loan')}
${h2('On a ₹50 lakh loan at 8.5% for 20 years')}${table(['Extra each month', 'Loan ends sooner by', 'Interest saved'], early.map(({ x, r }) => [rs(x), `${(r.monthsSaved / 12).toFixed(1)} years`, lakh(r.interestSaved)]))}
${h2('Before you pay extra')}${list(['Clear credit cards and personal loans first. They cost more.', 'Keep six months of living costs in savings.', 'Ask the bank to reduce the number of years, not the monthly payment. That saves more.', 'Check your rate every year and ask the bank for the one it gives new customers.'])}
${note(`Banks may not charge a prepayment fee on a floating-rate home loan taken by a person for a home (${link('https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12878', 'Reserve Bank of India')}). Check a fixed-rate loan. This is education, not financial advice.`)}`,
  }, {
    file: 'rent-agreement-cost', title: 'Rent agreement cost in Maharashtra: stamp duty and registration | SIXXAB Estates', desc: 'Work out stamp duty and registration for a leave and licence agreement in Maharashtra, with four worked examples.',
    main: `<h1>What a rent agreement costs in Maharashtra</h1><p>Stamp duty is 0.25% of the whole rent, plus the same rate on 10% a year of interest counted on the refundable deposit.</p>${open('/estates?tool=lease&s=rent-agreement#tools', 'Work out my cost')}
${table(['Monthly rent', 'Months', 'Refundable deposit', 'Stamp duty', 'Total in a city'], leases.map((x) => [rs(x.r), String(x.m), rs(x.d), rs(x.c.duty), rs(x.c.total)]))}
${h2('Good to know')}${list(['Registration is ₹1,000 in a municipal corporation area and ₹500 in a rural area.', 'Every leave and licence agreement in Maharashtra must be in writing and registered, even for 11 months.', 'One agreement can run for up to 60 months.', 'Service charges for an agent or doorstep visit are extra. Ask for the government fee and the service fee separately.'])}
${note('Checked on 26 December 2026. A deposit that is not returned counts in full for stamp duty. Confirm the amount on the state’s registration website before you pay.')}`,
  }, {
    file: 'house-construction-cost', title: `House construction cost per sq ft in ${cities.length} Indian cities | SIXXAB Estates`, desc: `Building cost per sq ft and for a 1,500 sq ft house in ${cities.length} Indian cities, what is not included and how to pay by stage.`,
    main: `<h1>What it costs to build a house, by city</h1><p>These ranges are for the building work with a standard finish. Land, fees and interiors are extra.</p>${open('/estates?s=build-cost#build', 'Plan my own house')}
${table(['City', '₹ per sq ft', 'House of 1,500 sq ft'], cities.map(([c, r]) => { const b = buildCost(r as [number, number], 1500, 'standard'); return [c, `${N(r[0])} to ${N(r[1])}`, `${lakh(b.low)} to ${lakh(b.high)}`]; }))}
${h2('Pay after each stage, not before')}${table(['Stage', 'Share of the cost'], BUILD_STAGES.map((s) => [s.name, `${s.share}%`]))}
${h2('Before you sign with a contractor')}${list(['Get three written quotes for the same list of work.', 'Add 15% to 25% for design fees, permits, boundary wall and connections.', 'Write the brands, the finish date and the cost of delay in the contract.'])}
${note(`Rates: ${link(rates.india.url, rates.india.src)}. Real quotes change with the plot, soil and design.`)}`,
  }, {
    file: 'check-a-property-advert', title: 'How to check a property advert in Maharashtra | SIXXAB Estates', desc: 'Six things to look for in a flat or plot advert before you call: the RERA number, the QR code, the area and promises no one can keep.',
    main: `<h1>Check a property advert before you call</h1><p>An honest advert is easy to check. Look for these six things, or paste the text and we will read it.</p>${open('/estates?tool=ad&s=advert#tools', 'Check an advert')}
${table(['Look for', 'What to do'], [
  ['The MahaRERA number', 'A registered project’s advert must show it. No number means do not pay.'], ['The QR code and website', 'Scan it. It should open the project on maharera.maharashtra.gov.in, not a sales page.'],
  ['The agent’s number', 'If an agent runs the advert, ask for the agent’s own registration number.'], ['“Pre-launch” or “soft launch”', 'A project cannot be advertised or sold before it is registered. Wait.'],
  ['“Assured” or “guaranteed” returns', 'No one can promise what a home will earn. Treat it as a warning.'], ['Super built-up area', 'Ask for the carpet area and work out the price per sq ft from that.'],
])}${note('This covers wording only. A clean advert does not mean a project is safe, so read its record and have a lawyer check the title.')}<p><a href="/estates/read-the-record" style="color:inherit">How to read a project record</a></p>`,
  }];
}
