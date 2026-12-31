// SIXXAB Brands category pages (brands.sixxab.ai/brands/<category>): one page each for honey, spices, skincare and
// home care, answering "how do I start a ___ brand in India". The maker hubs, gross margin and first-order size come
// from the same category list the Brands page shows (content/brands/brands.js CATS), so the two never drift apart.
// Every other line restates what the Brands page already says about licences, makers, stores and plans.
import fs from 'node:fs';
import path from 'node:path';
import { familyGraph } from '../src/landing/entity.js';

const SITE = 'https://brands.sixxab.ai';

export const BRAND_CATEGORIES = [
  {
    slug: 'honey', cat: 'Farm honey', noun: 'honey',
    title: 'How to start a honey brand in India',
    desc: 'Start a honey brand in India: where the makers are, first order size, FSSAI and label basics, a first batch budget and where to sell first.',
    lead: 'Start with one hero honey from a farmer group or beekeeper you trust, get FSSAI registration, lab-test a sample, and sell it first on your own website and WhatsApp with the farm’s story on the label.',
    licence: 'FSSAI registration or licence for food, plus Legal Metrology label details (net quantity, MRP, dates).',
    budget: 'A rough first batch of farm products is ₹50,000 to 2 lakh. That is a sample estimate; the co-founder checks live prices when you sign up.',
    tips: [
      'Buy from a farmer group or FPO you can visit, and keep the batch and source on record for every jar.',
      'Lab-test a sample before you print labels, and keep the report: buyers and apps ask for it.',
      'Lead with the farm’s story and where the honey comes from. That is what sets a small honey brand apart.',
    ],
  },
  {
    slug: 'spices', cat: 'Spices', noun: 'spice',
    title: 'How to start a spice brand in India',
    desc: 'Start a spice brand in India: maker hubs in Kerala, Guntur and Unjha, first order size, FSSAI and label basics, and where to sell first.',
    lead: 'Pick one or two hero spices or blends, source them from an established spice hub, get FSSAI registration and a shelf-ready label, and prove reorders on your own website and WhatsApp before you go to the apps.',
    licence: 'FSSAI registration or licence for food, plus Legal Metrology label details (net quantity, MRP, dates).',
    budget: 'Most first launches land between ₹1 and 5 lakh depending on category and quantity. The co-founder splits your budget line by line.',
    tips: [
      'Start narrow: one hero spice or blend sells better than a shelf of twenty.',
      'Ask each maker for a sample and their FSSAI details before you place a first order.',
      'Plan shelf life and packaging early: quick-commerce apps ask for both before they list you.',
    ],
  },
  {
    slug: 'skincare', cat: 'Skincare', noun: 'skincare',
    title: 'How to start a skincare brand in India',
    desc: 'Start a skincare brand in India: contract makers in Baddi, Mumbai and Ahmedabad, first order size, cosmetics licence basics and where to sell first.',
    lead: 'Work with a contract maker that already holds a cosmetics manufacturing licence, launch one hero product with a tested formula and a full label, and sell first on your own website and one marketplace.',
    licence: 'Cosmetics need a licence under Indian drug and cosmetic rules, plus Legal Metrology label details. Your maker’s licence and your label claims both matter.',
    budget: 'Most first launches land between ₹1 and 5 lakh depending on category and quantity. The co-founder splits your budget line by line.',
    tips: [
      'Choose a maker that already makes and ships cosmetics under its own licence, and ask for samples of your exact formula.',
      'Keep label claims to what the formula and its tests support.',
      'Launch one hero product online first, and add a range once buyers reorder it.',
    ],
  },
  {
    slug: 'home-care', cat: 'Home care', noun: 'home care',
    title: 'How to start a home care brand in India',
    desc: 'Start a home care brand in India: makers in Ahmedabad, Delhi NCR and Hyderabad, first order size, label basics and where to sell first.',
    lead: 'Start with one cleaner or care product that solves a clear everyday problem, have a contract maker in an established hub make your first batch, get the label right, and sell first on your own website and WhatsApp.',
    licence: 'Legal Metrology label details (net quantity, MRP, dates) and the rules for your exact product type. The co-founder gives you the checklist with official links.',
    budget: 'Most first launches land between ₹1 and 5 lakh depending on category and quantity. The co-founder splits your budget line by line.',
    tips: [
      'Pick one product and one clear promise, such as a floor cleaner or a dish wash, before adding a range.',
      'Ask each maker for a sample and the details of what is in the product, so your label is complete.',
      'Refills and reorders are where home care makes money: plan a refill pack from day one.',
    ],
  },
];

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildBrandCategories(dist, root) {
  const brandsDir = path.join(root, 'content', 'brands');
  const src = fs.readFileSync(path.join(brandsDir, 'brands.js'), 'utf8');
  const m = src.match(/const CATS=(\[[\s\S]*?\]\]);/);
  if (!m) throw new Error('brands.js CATS list not found');
  const CATS = new Function(`return ${m[1]}`)();
  const index = fs.readFileSync(path.join(brandsDir, 'index.html'), 'utf8');
  const headEnd = index.indexOf('</head>');
  const symbolsStart = index.indexOf('<svg width="0" height="0"');
  const symbols = index.slice(symbolsStart, index.indexOf('</svg>', symbolsStart) + 6);
  const footer = index.slice(index.indexOf('<footer'), index.indexOf('</footer>') + 9).replaceAll('href="#', 'href="/brands#');
  if (headEnd < 0 || symbolsStart < 0 || !footer.startsWith('<footer')) throw new Error('brands index.html layout changed');
  const urls = [];
  for (const c of BRAND_CATEGORIES) {
    const row = CATS.find((x) => x[0] === c.cat);
    if (!row) throw new Error(`category ${c.cat} not in brands.js`);
    const [, group, , hubs, margin, firstOrder] = row;
    const url = `${SITE}/brands/${c.slug}`;
    urls.push(url);
    const faq = [
      [`How much does it cost to start a ${c.noun} brand in India?`, c.budget],
      [`Where are ${c.noun} makers in India?`, `${c.cat} makers cluster in ${hubs}. Many start with a first order of ${firstOrder}.`],
      [`What licences does a ${c.noun} brand need?`, `${c.licence} SIXXAB Brands gives you the checklist, forms and official links; filing stays with you or a licensed agent.`],
      [`Can I sell my ${c.noun} brand on Blinkit, Zepto or Instamart?`, 'Each app decides who it lists and usually wants a shelf-ready product: FSSAI where it applies, GS1 barcodes, a full label, shelf life and steady stock. Most brands first prove reorders on their own website and ONDC, then apply.'],
    ];
    let head = index.slice(0, headEnd)
      .replace(/<title>.*?<\/title>/s, `<title>${esc(c.title)} | SIXXAB Brands</title>`)
      .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(c.desc)}`)
      .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
      .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(c.title)}`)
      .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(c.desc)}`)
      .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
      .replace('<script src="/brands/ab.js"></script>\n', '');
    const ld = familyGraph([
      { '@type': 'Article', '@id': `${url}#article`, headline: c.title, description: c.desc, url, inLanguage: 'en', author: { '@id': 'https://sunilkattikar.com/#person' }, publisher: { '@id': 'https://brands.sixxab.ai/#org' }, about: `${c.cat} brands in India` },
      { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'SIXXAB Brands', item: `${SITE}/brands` }, { '@type': 'ListItem', position: 2, name: c.title, item: url }] },
    ]);
    const css = `<style>
.cp{max-width:860px;margin:0 auto}
.cp h1{font-size:clamp(2rem,4.4vw,3rem);margin:.3rem 0 .8rem}
.cp h2{font-size:1.5rem;margin:2.2rem 0 .7rem}
.cp p,.cp li{font-size:1.02rem;line-height:1.65;color:var(--ink)}
.cp .lead{font-size:1.15rem}
.cp .crumb{font-size:.85rem;color:var(--mute)}
.cp dl.fact{display:grid;grid-template-columns:170px 1fr;gap:8px 16px;padding:18px 20px;border:1px solid var(--line);border-radius:16px;background:#fff;margin:1.2rem 0}
.cp dl.fact dt{color:var(--mute);font-size:.92rem}.cp dl.fact dd{margin:0;font-weight:600}
.cp ol,.cp ul{padding-left:1.2rem;display:grid;gap:.5rem}
.cp details{border-top:1px solid var(--line);padding:12px 0}.cp summary{cursor:pointer;font-weight:700}
.cp .ctas{display:flex;flex-wrap:wrap;gap:10px;margin:1.4rem 0}
.cp .more{display:flex;flex-wrap:wrap;gap:10px}.cp .more a{border:1px solid var(--line);border-radius:999px;padding:8px 14px;text-decoration:none;background:#fff}
.cp .note{font-size:.88rem;color:var(--mute)}
@media (max-width:640px){.cp dl.fact{grid-template-columns:1fr}}
</style>`;
    const others = BRAND_CATEGORIES.filter((x) => x.slug !== c.slug).map((x) => `<a href="/brands/${x.slug}">${esc(x.title.replace('How to start a ', 'Start a ').replace(' in India', ''))}</a>`).join('');
    const body = `<header><div class="wrap">
  <a class="sx-logo" href="/brands" aria-label="SIXXAB Brands home"><svg width="44" height="37"><use href="#sxmark"/></svg><span class="sx-wm"><b>SIXXAB</b><small><i></i>BRANDS<i></i></small></span></a>
  <nav><a href="/brands#categories">Categories</a><a href="/brands#journey">Six stages</a><a href="/brands#pricing">Pricing</a><a href="/brands#faq">FAQ</a></nav>
  <a class="btn gold" href="/brands/start">Start free</a>
</div></header>
<main class="band"><article class="cp">
<p class="crumb"><a href="/brands">SIXXAB Brands</a> › ${esc(group)} › ${esc(c.cat)}</p>
<h1>${esc(c.title)}</h1>
<p class="lead">${esc(c.lead)}</p>
<dl class="fact"><dt>Where makers are</dt><dd>${esc(hubs)}</dd><dt>Typical gross margin</dt><dd>${esc(margin)}</dd><dt>First order</dt><dd>${esc(firstOrder)}</dd><dt>Licences</dt><dd>${esc(c.licence)}</dd></dl>
<h2>Six steps to your first sale</h2>
<ol>
<li><b>Pick one hero product.</b> Choose the one ${esc(c.noun)} product you can explain in a sentence, and launch that before a range.</li>
<li><b>Find a maker.</b> ${esc(c.cat)} makers cluster in ${esc(hubs)}. Ask two or three for samples and their registration details, and compare price at your first order size of ${esc(firstOrder)}.</li>
<li><b>Get licences and a full label.</b> ${esc(c.licence)} Filing stays with you or a licensed agent.</li>
<li><b>Budget the first batch.</b> ${esc(c.budget)}</li>
<li><b>Sell on your own website first.</b> A store on your own domain with UPI, cards and WhatsApp orders, plus pop-ups and exhibitions, shows you who reorders.</li>
<li><b>Then marketplaces and quick commerce.</b> Once reorders hold, list on Amazon, Flipkart, Nykaa or Meesho and apply to Blinkit, Zepto and Instamart with the sales numbers they ask for.</li>
</ol>
<h2>What to get right in ${esc(c.noun)}</h2>
<ul>${c.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
<h2>How SIXXAB Brands helps</h2>
<p>SIXXAB Brands gives you an AI brand co-founder that answers in English, Hindi or Marathi, makers marked Verified only after we check their GST registration, photos or a visit and a sample, a shelf-ready pack checklist, and your own website and store with WhatsApp orders. Nothing goes to a maker until you approve it.</p>
<p>You can start free with 15 questions a day and a store you can build and preview. The Store plan at ₹100 a month publishes your store with WhatsApp orders and a UPI pay link, and Pro at ₹499 a month adds 200 products.</p>
<div class="ctas"><a class="btn gold" href="/brands/start">Start your ${esc(c.noun)} brand free</a><a class="btn ghost" href="/brands#categories">See all categories</a></div>
<h2>Questions</h2>
${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
<h2>Other categories</h2>
<div class="more">${others}</div>
<p class="note" style="margin-top:1.6rem">Costs and margins are typical ranges, not quotes. Licence rules change; check the official source for your product before you file.</p>
</article></main>`;
    const html = `${head}${css}\n${ld}\n</head>\n<body data-page="category">\n${symbols}\n${body}\n${footer}\n</body>\n</html>\n`;
    fs.mkdirSync(path.join(dist, 'brands', c.slug), { recursive: true });
    fs.writeFileSync(path.join(dist, 'brands', c.slug, 'index.html'), html);
  }
  return urls;
}
