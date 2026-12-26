// Plain HTML guides for people who search. Every figure is worked out from the project list at build time, and no page names a project or builder.
const mid = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); }, pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const AREA = { mundhawa: 'Mundhwa', wadgaonsheri: 'Vadgaon Sheri', vadgaonsheri: 'Vadgaon Sheri', mohamadwadi: 'Mohammadwadi' };
const area = (p) => { const s = String(p.w || p.l || '').replace(/\b(bk|budruk|kh|khurd|part|ct|m corp|m cl)\b\.?/gi, ' ').replace(/[^a-z ]+/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); return AREA[s.replace(/ /g, '')] ?? s.replace(/\b[a-z]/g, (c) => c.toUpperCase()); };
const MIN = 5, PREMIUM = 11000;

export function premiumAreas(P) {
  const by = {}; for (const p of P) if (p.D === 'Pune' && 'RM'.includes(p.y) && p.u >= 20 && p.p) (by[area(p)] ??= []).push(p);
  return Object.entries(by).filter(([n, a]) => n && !/^(pune|pimpri)/i.test(n) && a.length >= MIN && mid(a.map((p) => p.p)) >= PREMIUM)
    .map(([name, a]) => { const homes = a.reduce((s, p) => s + p.u, 0), sold = a.reduce((s, p) => s + p.u * p.s / 100, 0); return { name, projects: a.length, price: mid(a.map((p) => p.p)), homes, left: Math.round(homes - sold), sold: pc(sold, homes) }; }).sort((x, y) => y.price - x.price);
}

export function guides(P, { asOf, N, day }) {
  const age = (p) => (Date.parse(asOf) - Date.parse(p.g)) / 86_400_000 / 30.4, homes = P.filter((p) => 'RM'.includes(p.y) && p.u >= 20 && p.g && age(p) >= 12 && age(p) <= 24).map((p) => p.s).sort((a, b) => a - b);
  const q = (f) => Math.round(homes[Math.floor(homes.length * f)]), missed = pc(P.filter((p) => p.m > 0).length, P.length), many = pc(P.filter((p) => p.m > 1).length, P.length), moved = pc(P.filter((p) => p.x > 0).length, P.length);
  const table = (heads, rows) => `<table class="stack"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${heads[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const list = (a) => `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>`, h = (t) => `<h2 style="margin-top:36px">${t}</h2>`, go = (href, t) => `<p style="margin-top:28px"><a class="btn pri" href="${href}">${t}</a></p>`;
  const A = premiumAreas(P), link = (u, t) => `<a href="${u}" rel="noopener" style="color:inherit">${t}</a>`;
  return [{
    file: 'read-the-record', title: 'How to use a RERA record to decide on a home | SIXXAB Estates', desc: 'What each fact on the MahaRERA register tells a buyer, how unusual it is, and what to do before you pay.',
    main: `<h1>See the record. Then see the home.</h1><p>Every registered project has a public record. Each fact on it can change what you ask, what you offer or whether you go at all.</p>${go('/estates?s=record#tools', 'Check a project')}
${h('What each fact means for you')}${table(['On the record', 'How common it is', 'What to do'], [
  ['<b>Finish date</b>', 'Every project has one', 'Get the same date in your agreement. If it is later there, ask why.'],
  ['<b>Quarterly report missed</b>', `${missed}% of active projects missed one. ${many}% missed more than one.`, 'After one, ask for the latest report in writing. After two, pause until you have it.'],
  ['<b>Finish date moved</b>', `About ${moved}% of these new projects. In a wider study of ${link('https://www.moneylife.in/article/60-percentage-of-mahareraregistered-projects-have-crossed-declared-completion-dates-finds-data-analysis/82308.html', 'older and newer projects')}, about 15% had moved it, by 25 months on average.`, 'Ask what caused it and what is finished today. Plan for one more delay.'],
  ['<b>Share sold</b>', `About a year after registration, half of projects had sold ${q(.5)}% or less. The busiest quarter had sold ${q(.75)}% or more.`, 'Far below that, ask why and discuss the price. Far above it, do not rush your checks.'],
  ['<b>Average registered price</b>', 'What earlier buyers registered, per sq ft of carpet', 'Compare it with your quote. If you are asked for much more, ask what changed.'],
  ['<b>Other projects by the builder</b>', 'Many builders have no other active project here', 'Visit a finished building and speak to a resident.'],
])}
${h('Use % completion to negotiate')}<p>The progress report shows how much work is done. Compare it with how much of the time is used.</p>${table(['What you see', 'What it means', 'What to ask for'], [
  ['<b>Work is close to the time used</b>', 'The project is on pace', 'Pay as each stage is finished, not before.'],
  ['<b>Work is 15 points or more behind</b>', 'Your risk of waiting is higher', 'A fixed handover date and monthly interest for delay, in the agreement.'],
  ['<b>Work is 30 points or more behind</b>', 'This is a warning, not a bargain', 'Settle the delay first. A lower price does not finish a building.'],
  ['<b>Nearly finished, many homes unsold</b>', 'Empty finished homes cost the builder money', 'A better price, parking, or free maintenance for the first year.'],
  ['<b>Most homes sold</b>', 'The builder has little reason to discount', 'Parking, club fees or a better floor.'],
])}<p style="margin-top:18px">Your first ask can be the rent you will pay while you wait. At ₹25,000 a month for 24 months, that is ₹6 lakh. It is a fair reason, not a promise that the builder will agree.</p>
${h('What the record cannot tell you')}${list(['All projects in our list were registered since August 2025. A clean record can simply be a short one.', 'In this data, projects that missed a report were no more likely to have moved their finish date. Treat a missed report as a question, not proof of delay.', 'It does not show building quality or a clear title. Visit the site, and have a lawyer check the title.'])}<p class="mut">Figures cover ${N(P.length)} active Maharashtra projects on the MahaRERA register, read on ${day}.</p>`,
  }, {
    file: 'pune-premium-report', title: 'Pune premium homes: prices and unsold homes by area | SIXXAB Estates', desc: `Registered prices, homes left and share sold in ${A.length} premium areas of Pune, from the MahaRERA register.`,
    main: `<h1>Pune premium homes, by area</h1><p>What buyers have really paid, and how many homes are left. These are registered sales, not asking prices.</p><div class="kpi"><div><b>${A.length}</b>areas</div><div><b>${N(A.reduce((s, a) => s + a.projects, 0))}</b>projects</div><div><b>${N(A.reduce((s, a) => s + a.left, 0))}</b>homes not yet sold</div></div>
${table(['Area', 'Middle price, ₹ per sq ft carpet', 'Projects', 'Homes', 'Sold'], A.map((a) => [`<b translate="no">${a.name}</b>`, N(a.price), a.projects, N(a.homes), `${a.sold}%`]))}
${h('How to use this')}${list(['Compare your quote per sq ft of carpet with the middle price for the area. Above it, ask what the extra pays for.', 'A low share sold gives you more choice of floors and more reason to discuss the price. New projects also start low, so check the registration date.', 'Homes differ. Size, finish, floor and brand all move the price.'])}
<p class="mut">Active projects in Pune district with 20 or more homes and a registered price. Areas are shown from ${MIN} projects and ₹${N(PREMIUM)} per sq ft. Read on ${day}. No project is named or recommended.</p>${go('/estates?s=pune-report#match', 'Search Pune projects')}`,
  }, {
    file: 'indians-abroad', title: 'Buying a home in India from abroad | SIXXAB Estates', desc: 'What NRIs and OCI cardholders can buy in India, how to pay, how to check a project from abroad and what to ask a tax adviser.',
    main: `<h1>Buy a home in India from abroad</h1><p>Check the project on the public record before anyone in your family travels to see it.</p>${go('/estates?s=abroad#match', 'Tell us what you need')}
${h('The main rules')}${table(['Question', 'Short answer'], [
  ['<b>What can I buy?</b>', 'NRIs and OCI cardholders can buy homes and commercial property without asking the Reserve Bank. Farm land, plantations and farmhouses cannot be bought.'],
  ['<b>How do I pay?</b>', 'By bank transfer from abroad, or from an NRE, FCNR or NRO account. Never in cash or foreign notes.'],
  ['<b>Can I take the money back?</b>', 'Yes, with limits. For homes bought with money from abroad, it covers up to two homes. From an NRO account, up to US$1 million a financial year.'],
  ['<b>Do I deduct tax when I buy?</b>', 'Usually yes. It is 1% when the seller lives in India and the price is ₹50 lakh or more. It is much higher when the seller lives abroad. Ask a tax adviser before you pay.'],
])}
${h('Five checks from your phone')}<ol>${['Find the registration number on the state register. No number, no payment.', 'Read the latest progress report and compare the work done with the time used.', 'Ask for a live video call from the site, not a recorded film.', 'Have your own lawyer check the title and the agreement. Do not use the builder’s lawyer.', 'Give a power of attorney only to someone you trust, for this one property, and have a lawyer word it.'].map((x) => `<li style="margin-bottom:8px">${x}</li>`).join('')}</ol>
<p>Pay the builder’s project account only. Keep every bank record: you need it to take money out later.</p><p><a href="/estates/read-the-record">How to read a project record</a></p>
<p class="mut">Checked on 26 December 2026. This is general information, not legal or tax advice. Sources: ${link('https://www.rbi.org.in/scripts/FS_FAQs.aspx?Id=117', 'Reserve Bank of India')}, ${link('https://www.mea.gov.in/images/pdf/acquisition-and-transfer-of-immovable-property-in-india.pdf', 'Ministry of External Affairs')}, ${link('https://taxguru.in/income-tax/tds-sale-property-resident-nri-sellers.html', 'TaxGuru')}.</p>`,
  }];
}
