// The SIXXAB fund list: early-stage venture funds a founder (SIXXAB itself, or a partner's business on sixxab.ai) can
// research for a raise. Each fund was checked against its own website on CHECKED_ON; where a fund has no website we
// could read, `source` is 'directories' and the card says so. Funds change focus and pause investing, so the page tells
// founders to confirm on the fund's site before reaching out. Pure data plus filters: no I/O, safe for the browser.

export const CHECKED_ON = '2026-12-02';

export const FUND_STAGES = ['pre-seed', 'seed', 'series-a', 'growth'] as const;
export const FUND_SECTORS = ['generalist', 'ai', 'saas', 'fintech', 'health', 'climate', 'consumer', 'deeptech', 'defense', 'media', 'food', 'crypto'] as const;
export const FUND_REGIONS = ['us', 'europe', 'india', 'middle-east', 'asia-pacific', 'israel', 'global'] as const;

export type FundStage = (typeof FUND_STAGES)[number];
export type FundSector = (typeof FUND_SECTORS)[number];
export type FundRegion = (typeof FUND_REGIONS)[number];

export const STAGE_LABEL: Record<FundStage, string> = { 'pre-seed': 'Pre-seed', seed: 'Seed', 'series-a': 'Series A', growth: 'Series B and growth' };
export const SECTOR_LABEL: Record<FundSector, string> = {
  generalist: 'Generalist', ai: 'AI', saas: 'Software and SaaS', fintech: 'Fintech', health: 'Health and biotech', climate: 'Climate and energy',
  consumer: 'Consumer', deeptech: 'Deep tech and hardware', defense: 'Defense and security', media: 'Media, gaming and sports', food: 'Food and agriculture', crypto: 'Crypto and web3',
};
export const REGION_LABEL: Record<FundRegion, string> = { us: 'United States', europe: 'Europe and UK', india: 'India', 'middle-east': 'Middle East', 'asia-pacific': 'Asia-Pacific', israel: 'Israel', global: 'Global' };

export interface Fund {
  id: string;
  name: string;
  /** The fund's own site as we read it; null when none could be found. */
  website: string | null;
  /** Set when `website` is not a standalone fund site, e.g. a page on its owner's site. */
  websiteLabel?: string;
  hq: string | null;
  regions: FundRegion[];
  stages: FundStage[];
  sectors: FundSector[];
  check: string | null;
  /** What the fund says it backs, in our words. */
  focus: string;
  /** Where the facts came from: the fund's own site, or directories and press when no site could be read. */
  source: 'own-site' | 'directories';
  /** A hard limit on who it backs, e.g. one university's spinouts or one country's founders. */
  only?: string;
  /** Why a founder should check this fund before spending time on it (inactive, not a fund, unclear identity). */
  caution?: string;
  /** How it was listed in the list we started from, and what the check found. Kept for SIXXAB's own records. */
  listed: { stage: string; focus: string; verdict: 'matches' | 'differs' | 'unverified'; note: string };
}

export const VC_FUNDS: Fund[] = [
  {
    id: '1752vc', name: '1752vc', website: 'https://www.1752.vc/', hq: 'Los Angeles, US (remote-first)', regions: ['us', 'global'],
    stages: ['pre-seed', 'seed'], sectors: ['generalist'], check: '$100K on acceptance to its accelerator program',
    focus: 'Accelerator-style fund that is industry agnostic. Takes bootstrapped, pre-seed and seed companies that can show product progress.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Generalist', verdict: 'matches', note: 'Runs as an accelerator program rather than a classic fund (formerly Pegasus Angel Accelerator).' },
  },
  {
    id: 'theventures', name: 'TheVentures', website: 'https://theventures.vc/', hq: 'Seoul, South Korea', regions: ['asia-pacific'],
    stages: ['pre-seed', 'seed'], sectors: ['generalist'], check: null,
    focus: 'Early-stage investor that backs founders in any sector, even before traction. Mainly Korea, and helps companies expand to the US and Southeast Asia.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'Generalist, Consumer', verdict: 'differs', note: 'The site says early stage, even before traction, and never mentions Series A. It is Korea-focused.' },
  },
  {
    id: '1517-fund', name: '1517 Fund', website: 'https://www.1517fund.com/', hq: 'United States', regions: ['us'],
    stages: ['pre-seed', 'seed'], sectors: ['saas', 'deeptech', 'health'], check: '$50K to $1M first checks; leads pre-seed rounds',
    focus: 'Backs students, college dropouts and deep tech scientists working outside academia: software, hardware and biotech.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Deep Tech, SaaS', verdict: 'matches', note: 'Also invests at seed, and in hardware and biotech.' },
  },
  {
    id: '2pi-ventures', name: '2Pi Ventures', website: 'https://2pi.vc/', hq: 'Riyadh, Saudi Arabia', regions: ['middle-east'],
    stages: ['pre-seed', 'seed', 'series-a'], sectors: ['ai', 'saas'], check: null,
    focus: 'B2B tech startups that build AI into their product: mostly B2B SaaS, some deep tech. GCC and MENA first.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed to A', focus: 'AI, SaaS', verdict: 'matches', note: 'B2B only, GCC and MENA first. Not the same firm as Pi Ventures in India.' },
  },
  {
    id: 'telescope-partners', name: 'Telescope Partners', website: 'https://www.telescopepartners.com/', hq: 'San Francisco, US', regions: ['us'],
    stages: ['series-a', 'growth'], sectors: ['saas'], check: null,
    focus: 'Thesis-driven early growth investor in B2B enterprise software.',
    source: 'own-site',
    listed: { stage: 'Series A', focus: 'SaaS', verdict: 'differs', note: 'An early growth investor that names no rounds; not a pre-seed or seed fund.' },
  },
  {
    id: 'bluestone-vp', name: 'BlueStone Venture Partners', website: 'https://www.bluestonevp.com/', hq: 'US Southwest', regions: ['us'],
    stages: ['seed', 'series-a', 'growth'], sectors: ['health'], check: '$250K to $1M typical',
    focus: 'Medtech: devices, diagnostics, digital health and research tools. Prefers New Mexico, Arizona, Texas and Oklahoma.',
    source: 'own-site',
    listed: { stage: 'Series A', focus: 'Biotech', verdict: 'differs', note: 'Medtech rather than drug-development biotech. Series A and B, and will look at seed.' },
  },
  {
    id: 'cleveland-avenue', name: 'Cleveland Avenue', website: 'https://www.clevelandavenue.com/', hq: 'Chicago, US', regions: ['us', 'global'],
    stages: ['seed', 'series-a', 'growth'], sectors: ['consumer', 'food', 'ai'], check: null,
    focus: 'Lifestyle consumer brands, food and beverage, agtech and food tech, plus some robotics, AI and software services.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'SaaS, Media', verdict: 'differs', note: 'Consumer and food focus, no media focus. The site names no stage; directories say seed to Series B.' },
  },
  {
    id: 'elkstone', name: 'Elkstone', website: null, hq: 'Dublin, Ireland', regions: ['europe'],
    stages: ['seed'], sectors: ['generalist'], check: '€1M to €2M typical (2022 fund news)',
    focus: 'Generalist investor in Irish early-stage companies.',
    source: 'directories', caution: 'We could not confirm its own website. Details come from Enterprise Ireland and press coverage.',
    listed: { stage: 'Seed to A', focus: 'Fintech, Biotech', verdict: 'unverified', note: 'Press describes a generalist Irish seed investor, not a fintech or biotech specialist.' },
  },
  {
    id: 'uu-invest', name: 'Uppsala universitet Invest AB', website: 'https://www.uu.se/en/staff/gateway/research/innovation-support/idea-development/funding', websiteLabel: 'Uppsala University page',
    hq: 'Uppsala, Sweden', regions: ['europe'], stages: ['pre-seed'], sectors: ['generalist'], check: null,
    focus: 'State-owned holding company run by Uppsala University that is often the first outside investor in its projects and new companies.',
    source: 'own-site', only: 'Only invests in projects and companies built on Uppsala University research or education.',
    listed: { stage: 'Pre-Seed', focus: 'Biotech, AI', verdict: 'differs', note: 'No sector focus stated; only Uppsala University spinouts.' },
  },
  {
    id: 'vy-capital', name: 'Vy Capital', website: 'https://www.vycapital.com/', hq: 'Dubai, UAE (offices in London, Los Angeles, San Francisco)', regions: ['global', 'middle-east'],
    stages: ['growth'], sectors: ['generalist'], check: null,
    focus: 'Global technology investor with more than $15B under management, making large, concentrated bets.',
    source: 'own-site', caution: 'Known for large later-stage rounds and reported in 2025 to have stopped taking outside money: not a seed or Series A target.',
    listed: { stage: 'Seed to A', focus: 'Consumer, SaaS', verdict: 'differs', note: 'A later-stage investor; no seed, consumer or SaaS focus stated.' },
  },
  {
    id: 'goodpaper-ventures', name: 'GoodPaper Ventures', website: 'https://www.goodpaperventures.com/', hq: 'United States (Arizona, Maryland, Colorado)', regions: ['us'],
    stages: ['pre-seed', 'seed'], sectors: ['generalist', 'consumer'], check: '$100K to $5M (directories)',
    focus: 'Generalist across industries. Its portfolio mixes consumer apps with genomics and services.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Consumer', verdict: 'differs', note: 'The site calls it a generalist and names no stage; directories say pre-seed and seed.' },
  },
  {
    id: 'next-frontier', name: 'Next Frontier Capital', website: 'https://nextfrontiercapital.com/', hq: 'Bozeman, Montana, US', regions: ['us'],
    stages: ['seed', 'series-a'], sectors: ['ai', 'fintech', 'defense'], check: '$2M to $5M, aiming for double-digit ownership',
    focus: 'Enterprise AI, critical infrastructure, financial systems and national security.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'AI, Climate', verdict: 'differs', note: 'No climate focus on the site. It adds critical infrastructure, financial systems and national security.' },
  },
  {
    id: 'conversion-capital', name: 'Conversion Capital', website: 'https://conversioncapital.com/', hq: 'San Francisco, New York and Washington DC, US', regions: ['us', 'europe'],
    stages: ['pre-seed', 'seed', 'series-a'], sectors: ['ai', 'saas', 'fintech', 'defense', 'health'], check: '$500K to $5M first checks (2022 fund news)',
    focus: 'Invests from day zero in AI, software and cloud infrastructure, fintech, national security, health and industrial tech, in the US and UK.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed to A', focus: 'SaaS, AI', verdict: 'matches', note: 'Stages come from the firm’s own 2022 fund announcement; the site says early stage.' },
  },
  {
    id: 'sandhill-markets', name: 'Sandhill Markets', website: null, hq: 'San Francisco, US', regions: ['us'],
    stages: ['seed'], sectors: ['fintech'], check: null,
    focus: 'A private-markets platform that offered investors pooled stakes in pre-IPO and some early-stage companies. It is a startup itself, not a fund.',
    source: 'directories', caution: 'Not a venture fund, and its website appears to be offline.',
    listed: { stage: 'Seed', focus: 'Fintech, SaaS', verdict: 'unverified', note: 'Its site would not load; directories describe a private-markets platform, not a VC fund.' },
  },
  {
    id: 'elysium-vc', name: 'Elysium Venture Capital', website: 'https://ely.vc/', hq: 'Sunnyvale, California, US', regions: ['us', 'europe', 'asia-pacific'],
    stages: ['seed', 'growth'], sectors: ['consumer', 'crypto', 'saas', 'fintech', 'ai'], check: null,
    focus: 'Early and growth stage in consumer tech, blockchain, SaaS, fintech and AI, across the US, Europe and China.',
    source: 'own-site', caution: 'The site looks out of date (2019), so confirm it is still investing.',
    listed: { stage: 'Seed', focus: 'Fintech', verdict: 'differs', note: 'Fintech is one of five sectors; it also invests at growth stage.' },
  },
  {
    id: 'lead-capital', name: 'LEAD Capital', website: 'https://leadcapital.org/', hq: 'Amman, Jordan', regions: ['middle-east'],
    stages: ['pre-seed', 'seed'], sectors: ['generalist', 'saas', 'ai', 'fintech'], check: null,
    focus: 'First institutional round across many software and hardware sectors, Middle East first, two to five deals a year.',
    source: 'own-site', caution: 'Several firms use similar names. This is LEAD Capital in Amman, the only exact match we found.',
    listed: { stage: 'Seed to A', focus: 'Generalist, SaaS', verdict: 'differs', note: 'Pre-seed and seed, not Series A. The listed fund may be a different firm with a similar name.' },
  },
  {
    id: 'looking-glass', name: 'Looking Glass Capital', website: 'https://lookingglass.vc/', hq: 'New York, US', regions: ['us'],
    stages: ['pre-seed', 'seed'], sectors: ['health', 'climate'], check: '$500K to $1M typical (directories)',
    focus: 'Mission-driven founders at pre-seed and seed in health, climate and empowerment.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Health, Climate', verdict: 'matches', note: 'Also invests at seed, and in empowerment.' },
  },
  {
    id: 'concept-to-co', name: 'Concept to Co', website: 'https://concepttoco.com/', hq: 'New York area, US', regions: ['us'],
    stages: ['seed', 'series-a'], sectors: ['consumer'], check: null,
    focus: 'Early to mid stage fund that helps launch and grow consumer brands, with more than 80 investments.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'Consumer', verdict: 'matches', note: 'The site says early to mid stage without naming rounds.' },
  },
  {
    id: 'devc', name: 'DeVC', website: 'https://devc.com/', hq: 'Bengaluru, India', regions: ['india', 'us'],
    stages: ['pre-seed'], sectors: ['ai', 'consumer', 'saas', 'fintech', 'deeptech', 'media', 'crypto'], check: '$50K to $500K first check',
    focus: 'First checks in AI, consumer, developer tools and infrastructure, fintech, hardware and deep tech, gaming, web3 and industrial. An India-registered fund.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'SaaS, Edtech', verdict: 'differs', note: 'No edtech on the site; software appears as developer tools and infrastructure.' },
  },
  {
    id: 'union-labs', name: 'Union Labs', website: 'https://unionlabs.com/', hq: 'San Francisco Bay Area, US', regions: ['us'],
    stages: ['pre-seed', 'seed'], sectors: ['deeptech', 'ai'], check: '$500K to $2.5M (press)',
    focus: 'Early-stage deep tech investor backing physical AI: robotics and connected devices.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Deep Tech, AI', verdict: 'matches', note: 'The site says early stage; press says pre-seed and seed.' },
  },
  {
    id: 'bvm-capital', name: 'BVM Capital', website: null, hq: 'Bossier City, Louisiana, US', regions: ['us'],
    stages: ['seed', 'series-a'], sectors: ['health', 'food'], check: null,
    focus: 'Life sciences, health and agriculture in the US Southeast, according to directories.',
    source: 'directories', caution: 'No website found, and one directory says it no longer operates.',
    listed: { stage: 'Series A', focus: 'Biotech, Food & Ag', verdict: 'unverified', note: 'No official site; known deals are biotech and health.' },
  },
  {
    id: 'kernel-equity', name: 'Kernel Equity', website: 'https://www.kernelequity.com/', hq: 'Nashville, Tennessee, US', regions: ['us'],
    stages: ['seed'], sectors: ['health', 'saas', 'media'], check: null,
    focus: 'Equity firm that takes majority or minority stakes and builds the technology itself, mostly in healthcare, legal and music software.',
    source: 'own-site', caution: 'Works more like a holding company or venture studio than a seed fund.',
    listed: { stage: 'Seed', focus: 'Generalist', verdict: 'differs', note: 'Not a classic fund and not broad generalist; the site names no stage.' },
  },
  {
    id: 'radical-investments', name: 'Radical Investments', website: null, hq: 'Dallas, Texas, US', regions: ['us'],
    stages: ['pre-seed', 'seed', 'series-a'], sectors: ['saas', 'media'], check: null,
    focus: 'Mark Cuban’s personal investment company, according to directories; many deals come through Shark Tank.',
    source: 'directories', caution: 'Not a fund, and it has no website.',
    listed: { stage: 'Seed', focus: 'SaaS, Media', verdict: 'unverified', note: 'A personal investment vehicle; deals run from pre-seed to Series B.' },
  },
  {
    id: 'conviction', name: 'Conviction', website: 'https://conviction.com/', hq: 'San Francisco, US', regions: ['us'],
    stages: ['seed', 'series-a'], sectors: ['ai'], check: '$1M to $25M',
    focus: 'AI-native software companies at seed and Series A, often as the first investor.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'AI', verdict: 'matches', note: '' },
  },
  {
    id: 'siol-vc', name: 'Síol Venture Capital', website: 'https://siol.vc/', hq: 'Fairfax, Virginia, US', regions: ['us'],
    stages: ['pre-seed'], sectors: ['health', 'climate', 'defense'], check: null,
    focus: 'Pre-seed companies in heavily regulated industries; a directory lists health, energy, government tech and dual-use.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Biotech, Climate', verdict: 'differs', note: 'The site names regulated industries, not biotech or climate, and is based in Virginia.' },
  },
  {
    id: 'gso-innovation', name: 'GSO Innovation', website: 'https://www.gsocapital.com/gso-innovation', hq: 'Bordeaux, France', regions: ['europe'],
    stages: ['seed', 'series-a'], sectors: ['generalist'], check: null,
    focus: 'Seed and Series A in B2B startups from all sectors, with a path to profitability.',
    source: 'own-site', only: 'Only invests in companies in France’s Grand Sud-Ouest region.',
    listed: { stage: 'Seed to A', focus: 'Generalist', verdict: 'matches', note: 'Limited to B2B startups in south-west France.' },
  },
  {
    id: 'element-14', name: 'Element 14 Capital', website: 'https://element14.vc/', hq: 'United States', regions: ['us'],
    stages: ['pre-seed'], sectors: ['ai', 'climate'], check: null,
    focus: 'First checks in vertical AI, AI infrastructure, and energy that cuts the power cost of AI.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'AI, Climate', verdict: 'differs', note: 'Energy and AI infrastructure rather than climate in general.' },
  },
  {
    id: 'axial-vc', name: 'Axial', website: 'https://axialvc.com/', hq: 'San Francisco, US', regions: ['us'],
    stages: ['pre-seed', 'seed', 'series-a'], sectors: ['health'], check: null,
    focus: 'Early-stage, founder-led life sciences companies, often when they are no more than an idea.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed to A', focus: 'Biotech, AI', verdict: 'differs', note: 'Life sciences only; the site does not mention AI.' },
  },
  {
    id: 'start-capital', name: 'Start Capital', website: 'https://start-capital.com/', hq: 'London, UK', regions: ['europe', 'global'],
    stages: ['seed'], sectors: ['saas', 'health', 'ai', 'deeptech', 'fintech'], check: '£100K to £500K (directories)',
    focus: 'Global seed and early stage investor, from enterprise software to biotechnology.',
    source: 'own-site', caution: 'The site looks out of date (2021), so confirm it is still investing.',
    listed: { stage: 'Seed to A', focus: 'Fintech, SaaS', verdict: 'differs', note: 'Leans to health, AI and hardware, with a few fintech companies.' },
  },
  {
    id: 'archetype-ventures', name: 'Archetype Ventures', website: 'https://archetype.vc/', hq: 'Tokyo, Japan', regions: ['asia-pacific'],
    stages: ['seed'], sectors: ['saas', 'fintech', 'ai', 'deeptech', 'health'], check: null,
    focus: 'Seed and early stage B2B tech in Japan.',
    source: 'own-site',
    listed: { stage: 'Seed', focus: 'SaaS, Fintech', verdict: 'matches', note: 'Broader B2B tech in Japan. Not the New York crypto fund Archetype.' },
  },
  {
    id: 'dff-ventures', name: 'DFF Ventures', website: 'https://dff.ventures/', hq: 'Amsterdam, Netherlands', regions: ['europe', 'middle-east'],
    stages: ['pre-seed', 'seed'], sectors: ['generalist', 'saas'], check: '€250K to €3M',
    focus: 'Sector-agnostic pre-seed and seed in Europe, the UK and MENA, with a sweet spot in marketplaces, vertical SaaS and recommerce. Prefers B2B.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed to A', focus: 'Consumer', verdict: 'differs', note: 'Pre-seed and seed only, and prefers B2B over consumer.' },
  },
  {
    id: '10d', name: '10D', website: 'https://www.10d.vc/', hq: 'Tel Aviv, Israel', regions: ['israel'],
    stages: ['seed', 'series-a'], sectors: ['deeptech', 'health', 'saas', 'fintech', 'defense'], check: null,
    focus: 'Early-stage deep tech, digital health, medical devices, cyber, enterprise software and fintech.',
    source: 'own-site', only: 'Only invests in Israeli founders.',
    listed: { stage: 'Seed to A', focus: 'Deep Tech, Biotech', verdict: 'differs', note: 'Deep tech matches; health is digital health and devices, not biotech.' },
  },
  {
    id: 'ride-ventures', name: 'Ride Ventures', website: null, hq: 'San Diego area, US', regions: ['us'],
    stages: ['seed'], sectors: ['saas', 'ai', 'fintech'], check: '$100K to $500K (directory)',
    focus: 'Small seed investor that usually co-invests across software, fintech, AI and more, according to directories.',
    source: 'directories', caution: 'No website found, and several firms share this name.',
    listed: { stage: 'Pre-Seed', focus: 'SaaS, AI', verdict: 'unverified', note: 'Directories say seed-focused, pre-seed only selectively.' },
  },
  {
    id: 'astralis-capital', name: 'Astralis Capital', website: 'https://astraliscapital.com/', hq: 'Los Angeles area, US', regions: ['us', 'global'],
    stages: ['seed'], sectors: ['media'], check: null,
    focus: 'Seed and early stage in real-money gaming, sports betting, sports and media tech.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'Gaming, Media', verdict: 'matches', note: 'Gaming here means real-money gaming and sports betting; the site does not name Series A.' },
  },
  {
    id: 'overview', name: 'Overview', website: 'https://overview.earth/', hq: 'New York, US', regions: ['us'],
    stages: ['pre-seed', 'seed'], sectors: ['climate'], check: null,
    focus: 'Earliest-stage investing in cutting methane and other super pollutants.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Climate, Impact', verdict: 'differs', note: 'A narrow methane and super-pollutant focus rather than climate and impact broadly.' },
  },
  {
    id: 'zino-ventures', name: 'Zino Ventures', website: 'https://www.zino.co.nz/', hq: 'Auckland, New Zealand', regions: ['asia-pacific'],
    stages: ['series-a', 'growth'], sectors: ['generalist'], check: '1M to 2M per company (Growth Fund)',
    focus: 'Its Growth Fund backs technology companies at Series A and B as they expand into Chinese-speaking markets.',
    source: 'own-site', only: 'Only New Zealand companies.', caution: 'Parts of the site look dated, so confirm it is still investing.',
    listed: { stage: 'Seed to A', focus: 'Generalist', verdict: 'differs', note: 'Series A and B for New Zealand companies, not seed.' },
  },
  {
    id: 'zoic-capital', name: 'Zoic Capital', website: 'https://zoiccapital.com/', hq: 'Seattle, Washington, US', regions: ['us'],
    stages: ['seed', 'series-a'], sectors: ['health', 'deeptech'], check: null,
    focus: 'Hard-science companies with strong IP and health technology, from seed to Series A.',
    source: 'own-site',
    listed: { stage: 'Seed to A', focus: 'Biotech', verdict: 'matches', note: 'Broader than biotech: hard science and health technology.' },
  },
  {
    id: 'team-global', name: 'Team Global', website: 'https://www.teamglobal.net/', hq: 'Berlin, Germany', regions: ['europe', 'global'],
    stages: ['seed', 'series-a', 'growth'], sectors: ['deeptech', 'climate'], check: null,
    focus: 'Tech holding company and venture builder backing frontier tech in aerospace, mobility, energy, robotics and lasers.',
    source: 'own-site', caution: 'A holding company rather than a classic fund, and we found no defense focus.',
    listed: { stage: 'Seed to A', focus: 'Defense', verdict: 'differs', note: 'No defense focus found; frontier tech instead.' },
  },
  {
    id: 'warmup-ventures', name: 'Warmup Ventures', website: 'https://www.warmupventures.com/', hq: 'Jaipur, India', regions: ['india'],
    stages: ['pre-seed', 'seed'], sectors: ['generalist'], check: 'Co-investment checks up to $750K',
    focus: 'Sector-agnostic tech micro-VC that prefers to be the first check after the founders. An India-registered fund.',
    source: 'own-site',
    listed: { stage: 'Pre-Seed', focus: 'Generalist', verdict: 'matches', note: 'Also invests at seed.' },
  },
  // Indian consumer and food funds, added 2026-12-31 so brands on SIXXAB Brands (and SIXXAB Investing's backed brands)
  // have a starting list for their next round. Checked that day against each fund's own site where one could be read.
  {
    id: 'sauce-vc', name: 'Sauce.vc', website: 'https://www.sauce.vc/', hq: 'New Delhi, India', regions: ['india'],
    stages: ['seed', 'series-a', 'growth'], sectors: ['consumer', 'food'], check: null,
    focus: 'Consumer-focused venture capital in India, with separate seed and growth funds. Brands it has backed include food, innerwear, travel gear, beauty and pet care. An India-registered fund.',
    source: 'own-site',
    listed: { stage: 'Seed to growth', focus: 'Consumer brands, India', verdict: 'matches', note: 'Added 2026-12-31 for Indian consumer and food brands; the site gives no cheque size.' },
  },
  {
    id: 'dsg-consumer-partners', name: 'DSG Consumer Partners', website: 'https://dsgcp.com/', hq: null, regions: ['india', 'asia-pacific'],
    stages: ['seed', 'series-a'], sectors: ['consumer', 'food'], check: null,
    focus: 'Backs consumer brands in India and Southeast Asia since 2012, across snacking, coffee, condiments, home cooking, skincare, period care and pet care.',
    source: 'own-site',
    listed: { stage: 'Early stage', focus: 'Consumer brands, India and Southeast Asia', verdict: 'unverified', note: 'Added 2026-12-31. The site says early-stage without naming rounds or a cheque size.' },
  },
  {
    id: 'rukam-capital', name: 'Rukam Capital', website: 'https://www.rukamcapital.com/', hq: 'New Delhi, India', regions: ['india'],
    stages: ['seed', 'series-a'], sectors: ['consumer', 'food'], check: null,
    focus: 'Invests in early-stage consumer brands; its portfolio includes beauty, dairy, kitchenware and home products.',
    source: 'own-site',
    listed: { stage: 'Early stage', focus: 'Consumer brands', verdict: 'unverified', note: 'Added 2026-12-31. The site says early-stage without naming rounds, regions or a cheque size; the portfolio is Indian.' },
  },
  {
    id: 'omnivore', name: 'Omnivore', website: 'https://www.omnivore.vc/', hq: null, regions: ['india'],
    stages: ['seed', 'series-a'], sectors: ['food', 'climate'], check: null,
    focus: 'Invests in founders building resilient agrifood systems: farm, food and rural businesses. Its own site gives no stage or region; directories and press describe an India agrifood fund.',
    source: 'directories',
    listed: { stage: 'Early stage', focus: 'Agrifood, India', verdict: 'unverified', note: 'Added 2026-12-31. Focus from its own site; stage and India from directories and press.' },
  },
  {
    id: 'fireside-ventures', name: 'Fireside Ventures', website: null, hq: null, regions: ['india'],
    stages: ['seed', 'series-a'], sectors: ['consumer', 'food'], check: null,
    focus: 'Early-stage fund for Indian consumer brands, described in press as backing new consumer brands across food, personal care and home.',
    source: 'directories',
    caution: 'Its own site could not be read on 2026-12-31: confirm the fund and how it takes introductions before spending time on it.',
    listed: { stage: 'Early stage', focus: 'Consumer brands, India', verdict: 'unverified', note: 'Added 2026-12-31. Its own site could not be read; facts from press and directories.' },
  },
];

/** A ready filter for Indian consumer and food brands, such as those on SIXXAB Brands. */
export const INDIA_CONSUMER_SECTORS: FundSector[] = ['consumer', 'food'];
export function indiaConsumerFunds(list: Fund[] = VC_FUNDS): Fund[] {
  return sortedFunds(list).filter((f) => f.regions.includes('india') && f.sectors.some((s) => INDIA_CONSUMER_SECTORS.includes(s) || s === 'generalist'));
}

export interface FundFilter { stage?: FundStage | 'all'; sector?: FundSector | 'all'; region?: FundRegion | 'all'; hideCaution?: boolean }

/** Generalist funds count for every sector, and global funds for every region, so a filter never hides a fund that would take the deal. */
export function matchesFund(f: Fund, q: FundFilter): boolean {
  if (q.stage && q.stage !== 'all' && !f.stages.includes(q.stage)) return false;
  if (q.sector && q.sector !== 'all' && !f.sectors.includes(q.sector) && !f.sectors.includes('generalist')) return false;
  if (q.region && q.region !== 'all' && !f.regions.includes(q.region) && !f.regions.includes('global')) return false;
  if (q.hideCaution && f.caution) return false;
  return true;
}

/** Alphabetical, with funds to check first at the end. */
export function sortedFunds(list: Fund[] = VC_FUNDS): Fund[] {
  return [...list].sort((a, b) => Number(Boolean(a.caution)) - Number(Boolean(b.caution)) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export function filterFunds(q: FundFilter, list: Fund[] = VC_FUNDS): Fund[] {
  return sortedFunds(list).filter((f) => matchesFund(f, q));
}

/** The pipeline entry a founder adds from the list. No relationship is filled in, so under Rule 506(b) the raise
 *  workspace keeps outreach blocked until the founder records a warm introduction. */
export function fundToInvestor(f: Fund): { name: string; firm: string; type: 'vc'; nextStep: string; notes: string } {
  const site = f.website ? ` Site: ${f.website}` : '';
  return {
    name: f.name,
    firm: '',
    type: 'vc',
    nextStep: 'Find a warm introduction, then record how you know them',
    notes: `From the SIXXAB fund list (checked ${CHECKED_ON}). ${f.focus}${f.only ? ` ${f.only}` : ''}${f.caution ? ` Check first: ${f.caution}` : ''}${site}`.slice(0, 2000),
  };
}

export const listedVerdicts = () => VC_FUNDS.reduce((acc, f) => ({ ...acc, [f.listed.verdict]: (acc[f.listed.verdict] ?? 0) + 1 }), {} as Record<string, number>);
