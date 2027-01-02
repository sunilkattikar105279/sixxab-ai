// One-click ads: the owner picks a business line, a daily budget and what the ads should get, and presses one button.
// That press saves the line's ready-made ads brief, approves it (the button says so) and has the Ads Agent write this
// round's ads into the studio queue. Every ad still waits for the owner's yes in the studio, posts still wait for
// Publish, and nothing here launches a paid campaign or spends money: launching needs the owner's own ad accounts.
// The plan also splits the daily budget across ad platforms and sets the cost-per-lead line at which a campaign is
// paused and the owner told. Raising a budget always waits for the owner.
import { BUSINESS_LINES } from './business-line.js';
import type { AdGoal } from './adbrief.js';

export type OneClickLine = (typeof BUSINESS_LINES)[number];
export type Platform = 'meta' | 'google' | 'linkedin' | 'youtube';
export const PLATFORM_LABEL: Record<Platform, string> = { meta: 'Meta (Instagram and Facebook)', google: 'Google search', linkedin: 'LinkedIn', youtube: 'YouTube' };

export interface LinePreset {
  line: OneClickLine;
  /** Short name on the chip. */
  short: string;
  offer: string; price: string; audience: string; area: string; goal: AdGoal;
  painPoints: string; voice: string; avoid: string; presenter: string;
  /** Share of the daily budget per platform, in whole percent, adding up to 100. */
  split: Partial<Record<Platform, number>>;
  /** Pause a campaign once a lead costs more than this, in US dollars. */
  maxCostPerLeadUsd: number;
  /** Starting daily budget in US dollars. */
  dailyUsd: number;
  /** The line's own site, where its ads send people. */
  landing: string;
}

export const LINE_PRESETS: LinePreset[] = [
  {
    line: 'SIXXAB AI', short: 'sixxab.ai',
    offer: 'An AI executive team for founders and small businesses: agents that run marketing, sales, finance and support while you approve each step',
    price: 'Free strategy call; plans from $79 a month',
    audience: 'Founders and small-business owners doing every job themselves who want AI agents to take work off their plate',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Doing ten jobs alone, no time for marketing or follow-up, agencies cost too much',
    voice: 'Plain and confident, founder to founder. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, FREE STRATEGY CALL band at the bottom',
    avoid: 'No income promises, no made-up results, no red arrows',
    presenter: 'A small-business founder in their 40s at a desk in a small office',
    split: { meta: 55, google: 30, linkedin: 15 }, maxCostPerLeadUsd: 45, dailyUsd: 30, landing: 'https://sixxab.ai/',
  },
  {
    line: 'SIXXAB CxO', short: 'CxO Network',
    offer: 'Join the SIXXAB CxO Network as a founding member: fractional CxO and consulting work matched to your skills, with training and certification',
    price: 'Free to join for founding members',
    audience: 'Experienced executives and senior leaders who want fractional CxO or consulting work',
    area: 'United States and India', goal: 'leads',
    painPoints: 'Finding steady fractional work, standing out, getting matched to the right clients',
    voice: 'Professional and direct, peer to peer',
    avoid: 'No income guarantees, no job promises',
    presenter: 'A senior executive in their 50s in a bright home office',
    split: { linkedin: 60, meta: 25, google: 15 }, maxCostPerLeadUsd: 30, dailyUsd: 20, landing: 'https://cxo.sixxab.com/apply',
  },
  {
    line: 'SIXXAB Money', short: 'Money',
    offer: 'A free personal money coach for the US and India: plain-English market briefs, a 90-day plan for your goal and a 6-stage money journey',
    price: 'Free; 100 founding spots',
    audience: 'Working adults and families in the US and India who want a plan for saving, debt and investing',
    area: 'United States and India', goal: 'leads',
    painPoints: 'No budget, card debt, no emergency fund, investing that feels like guessing',
    voice: 'Calm, plain words a 15-year-old can follow',
    avoid: 'No buy or sell calls, no promised returns; education only, not investment advice',
    presenter: 'A parent in their 30s at a kitchen table with a phone',
    split: { meta: 60, google: 25, youtube: 15 }, maxCostPerLeadUsd: 8, dailyUsd: 15, landing: 'https://money.sixxab.com/join',
  },
  {
    line: 'SIXXAB School', short: 'School',
    offer: 'SIXXAB School: grow through six life and money stages with an assessment and a personal growth plan',
    price: 'Free 36-question assessment; books from $12',
    audience: 'Students, young professionals and parents who want a clear plan for skills, money and career',
    area: 'India and the United States', goal: 'leads',
    painPoints: 'No clear plan after school, skills that do not match jobs, no one to guide the next step',
    voice: 'Warm and encouraging, like a good teacher',
    avoid: 'No job or income guarantees',
    presenter: 'A young professional in their 20s on a college campus',
    split: { meta: 65, youtube: 20, google: 15 }, maxCostPerLeadUsd: 6, dailyUsd: 10, landing: 'https://school.sixxab.com/',
  },
  {
    line: 'SIXXAB Brands', short: 'Brands',
    offer: 'Start your own food, personal care or home brand with an AI brand co-founder, checked Indian makers and your own store',
    price: 'Free to start; Store plan ₹100 a month',
    audience: 'People in India who want to launch a ghee, snack, skincare or home product brand',
    area: 'India', goal: 'leads',
    painPoints: 'Not knowing what it costs, finding a trusted maker, getting the first customers',
    voice: 'Friendly and practical, in simple words',
    avoid: 'No earnings promises, no made-up reviews',
    presenter: 'A home-business founder in their 30s with product jars on a table',
    split: { meta: 70, google: 30 }, maxCostPerLeadUsd: 5, dailyUsd: 10, landing: 'https://brands.sixxab.ai/brands',
  },
  {
    line: 'SIXXAB Library', short: 'Library',
    offer: 'SIXXAB Library: 51 short, practical ebooks from real life on careers, money, business and family, with kits and a founding membership for every book',
    price: 'Books from $12; kits from $19; founding membership $97',
    audience: 'Working adults, job seekers and new entrepreneurs in the US and India who want practical help for uncertain years',
    area: 'United States and India', goal: 'leads',
    painPoints: 'Worried about jobs and AI, money stress in a downturn, no clear plan for the next step',
    voice: 'Calm and practical, like a mentor who has been there. Show real book covers. Instant PDF, 7-day money-back',
    avoid: 'No income or job guarantees, no fear headlines; education only, not financial, legal or medical advice',
    presenter: 'A professional in their 30s reading on a tablet at a cafe table',
    split: { meta: 70, google: 20, youtube: 10 }, maxCostPerLeadUsd: 6, dailyUsd: 10, landing: 'https://library.sixxab.com/',
  },
  {
    line: 'Sunil Kattikar', short: 'sunilkattikar.com',
    offer: 'Books and help from Sunil Kattikar, founder of SIXXAB: the Survival Kits for careers and money, and a done-for-you service to write, publish and sell your own book',
    price: 'Survival Kit $39; book writing service by package',
    audience: 'Professionals, executives, founders and experts in the US and India; experts who want a book of their own',
    area: 'United States and India', goal: 'leads',
    painPoints: 'Careers shaken by AI, no plan for a downturn, a story or expertise that never became a book',
    voice: 'Personal and direct, founder to reader. From Kongnoli village to leading cloud and AI at global companies',
    avoid: 'No income promises, no made-up reviews; never mention the founder losing a job',
    presenter: 'An executive in their 40s holding a printed book in a home office',
    split: { meta: 60, linkedin: 25, google: 15 }, maxCostPerLeadUsd: 10, dailyUsd: 10, landing: 'https://sunilkattikar.com/',
  },
  {
    line: 'SIXXAB Automation', short: 'AI Automation',
    offer: 'AI automation projects: one busy business process automated with AI agents in 2 to 8 weeks, delivered by a certified pod of fractional leaders and specialists from the SIXXAB CxO Network',
    price: 'Automation Audit $500, credited if you go ahead; projects from $3,000',
    audience: 'Owners and operations leaders of US and Indian businesses with 5 to 200 staff who lose hours to calls, quotes, intake, invoices and follow-up',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Missed calls and slow follow-up, quotes chased by hand, copy-paste between tools, staff busy with admin instead of customers',
    voice: 'Plain and practical, operator to owner. Show the process before and after. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up client results, no hours-saved claims without a source, no income promises, no red arrows',
    presenter: 'An operations manager in their 40s at a desk with a laptop and a whiteboard of a workflow',
    split: { linkedin: 40, meta: 35, google: 25 }, maxCostPerLeadUsd: 60, dailyUsd: 25, landing: 'https://sixxab.ai/automation',
  },
  {
    line: 'SIXXAB Relaunch', short: 'Audit and relaunch',
    offer: 'SIXXAB Relaunch: AI agents audit how customers find an existing business on Google, in AI answers and on its website (SEO, GEO, AEO, local SEO and conversion), then we relaunch it in about 30 days. The owner approves every change',
    price: 'Business Audit $299, credited toward a Relaunch Sprint from $1,499',
    audience: 'Owners of existing US and Indian small businesses (contractors, clinics, law firms, local services, D2C brands) whose sales have stalled and whose website brings few calls',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Sales flat for months, not showing up on Google or in AI answers, a dated website and message, paying for ads to get every customer',
    voice: 'Plain and honest, owner to owner. Show the business before and after the relaunch. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No ranking guarantees, no made-up traffic numbers or client results, no "page one" promises, no red arrows',
    presenter: 'A local business owner in their 40s looking at their own website on a laptop in their shop',
    split: { google: 45, meta: 35, linkedin: 20 }, maxCostPerLeadUsd: 40, dailyUsd: 20, landing: 'https://sixxab.ai/relaunch',
  },
  {
    line: 'SIXXAB Modernize', short: 'AI Modernization',
    offer: 'SIXXAB Modernize: AI modernization for small and mid-size businesses. A free Modernization Scan scores old apps, databases and servers for debt, risk and running cost; then a business case, roadmap, AI-drafted rebuilds reviewed by engineers, and old and new tested side by side before any switch',
    price: 'Free scan; Modernization Assessment $2,500, credited; Pilot Rebuild from $15,000',
    audience: 'Owners, COOs and IT managers of US businesses with 20 to 500 staff that run aging custom apps, on-premise databases, server rooms or spreadsheets used as systems',
    area: 'United States', goal: 'calls',
    painPoints: 'Paying more every year to keep old systems alive, one person who understands the old app, outages, security worries, no clear path to AI',
    voice: 'Calm and expert, engineer to owner. Show the old system and the new one side by side. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No guaranteed savings, no made-up client results, never say the AI rewrites systems on its own, no red arrows',
    presenter: 'An IT manager in their 40s in a small server room, holding a laptop',
    split: { linkedin: 50, google: 30, meta: 20 }, maxCostPerLeadUsd: 80, dailyUsd: 25, landing: 'https://sixxab.ai/modernize',
  },
  {
    line: 'SIXXAB Workforce', short: 'Workforce AI',
    offer: 'SIXXAB Workforce AI: supervised AI teams that take the repeat work in customer support, finance, sales operations, marketing, HR administration, operations and IT. A free 10-minute check scores each function; then an assessment, one eight-week pilot under a named supervisor, and a go or stop on the results',
    price: 'Free check; Assessment $2,500 to $6,000, credited to a pilot; Function pilot $9,000 plus 15% of first-year value saved, $25,000 at most',
    audience: 'Owners, COOs and finance and operations heads of US companies with 20 to 500 staff whose back office grows headcount faster than revenue',
    area: 'United States', goal: 'calls',
    painPoints: 'Back-office work grows with every new customer, hiring is slow and costly, AI pilots stalled on unclear value or weak controls',
    voice: 'Calm and exact, operator to operator. Show people staying in charge of every approval. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No promised savings or headcount cuts, no made-up client results, never say AI replaces the team, no red arrows',
    presenter: 'An operations head in their 40s reviewing an approvals screen with a colleague',
    split: { linkedin: 50, google: 30, meta: 20 }, maxCostPerLeadUsd: 80, dailyUsd: 25, landing: 'https://sixxab.ai/workforce',
  },
  {
    line: 'SIXXAB Money Algo', short: 'Money Algo',
    offer: 'SIXXAB Money Algo: a light, rules-based trading app for Nifty and top F&O stocks, with rule checks, risk limits and a dashboard; orders go through your own broker. It is in a private pilot and not open to the public yet',
    price: 'Not open yet; no fees are set',
    audience: 'Indian retail traders who want rules and risk limits around their own trading, and learners on SIXXAB Money',
    area: 'India', goal: 'leads',
    painPoints: 'Trading on tips and feelings, no fixed risk limits, losses that come from breaking your own rules',
    voice: 'Calm, plain and careful, teacher to learner. Show the risk limits and the dashboard, never profits. Use the One founder, ten jobs poster frame',
    avoid: 'Do not run until it opens and the compliance checks are done. No promised or past returns, no profit screenshots, no buy or sell tips, no claim of SEBI registration, no "easy money" words, always say derivatives carry a high risk of loss, no red arrows',
    presenter: 'A person in their 30s reviewing a risk-limit dashboard on a laptop at home',
    split: { meta: 60, google: 40 }, maxCostPerLeadUsd: 3, dailyUsd: 5, landing: 'https://sixxab.ai/algo',
  },
  {
    line: 'SIXXAB Investing', short: 'Investing',
    offer: 'SIXXAB Investing: Sunil Kattikar invests his own money in Indian consumer brands that have made a first sale and earned a first reorder. Founders on SIXXAB Brands apply free from their dashboard; if it fits, a short call, a product sample and written terms in plain words',
    price: 'Free to apply; no pitch deck needed. Applying is not a promise of investment',
    audience: 'Founders of small Indian consumer brands (honey, spices, ghee, soaps, skincare, home care) with a first sale and repeat buyers',
    area: 'India', goal: 'leads',
    painPoints: 'A product people buy twice but no money for the next batch, little reach, no one to check the numbers with',
    voice: 'Warm and direct, founder to founder, in Sunil\'s own voice. Show real products made in India. Use the One founder, ten jobs poster frame',
    avoid: 'No promise of funding, returns or growth, never invite anyone to invest money, no made-up portfolio brands, no red arrows',
    presenter: 'A young founder in her 30s packing jars of honey at a small workshop table',
    split: { meta: 70, google: 20, linkedin: 10 }, maxCostPerLeadUsd: 3, dailyUsd: 10, landing: 'https://brands.sixxab.ai/brands/backed',
  },  // The sector platforms (core/sectors.ts). A closed platform's page says "not open yet", so its ads wait in the studio until it opens.
  {
    line: 'SIXXAB Estates', short: 'Estates',
    offer: 'SIXXAB Estates: say what home, plot or investment you want and see the registered projects and builders that match, with market figures from public registers. AI agents draft every reply and a person approves it',
    price: 'Free for buyers, renters and investors; builders and agencies pay 5 to 10% only on closed deals',
    audience: 'Home buyers, renters and investors in Indian cities, Indians abroad buying at home, and builders and property agencies who want qualified buyers',
    area: 'India, starting with Maharashtra and Karnataka', goal: 'leads',
    painPoints: 'Not knowing who is really building a project, endless broker calls, prices that are hard to compare',
    voice: 'Plain and trustworthy, like a good local adviser. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No promised returns or price rises, no "guaranteed possession", no project photos without the builder\'s written permission, no red arrows',
    presenter: 'A couple in their 30s looking at a new apartment building in Pune',
    split: { meta: 60, google: 40 }, maxCostPerLeadUsd: 8, dailyUsd: 10, landing: 'https://sixxab.ai/estates',
  },
  {
    line: 'SIXXAB Tech', short: 'Tech',
    offer: 'SIXXAB Tech: describe an IT problem in plain words and compare proposals from checked IT companies, paid by milestone. IT companies get briefs that fit their skills',
    price: 'Free to post a brief; IT companies pay 5 to 10% on paid milestones only',
    audience: 'Small and mid-size business owners in India and the US who need software or IT help, and IT service companies looking for clients',
    area: 'India and the United States', goal: 'leads',
    painPoints: 'Hard to judge IT quotes, projects that overrun, agencies that disappear after the first invoice',
    voice: 'Clear and practical, business owner to business owner. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No delivery-time or cost guarantees, no made-up client logos or case studies, no red arrows',
    presenter: 'A small-business owner in their 40s comparing proposals on a laptop',
    split: { linkedin: 45, google: 35, meta: 20 }, maxCostPerLeadUsd: 40, dailyUsd: 15, landing: 'https://sixxab.ai/tech',
  },
  {
    line: 'SIXXAB Health', short: 'Health',
    offer: 'SIXXAB Health: a desk for clinics and hospitals to answer enquiries, check their posts against the medical advertising rules and get quotes from suppliers',
    price: 'Free for patients and clinics; suppliers pay 5 to 10% on supplies sold to hospitals',
    audience: 'Clinic and small hospital owners in India, and suppliers of medical equipment and consumables',
    area: 'India first', goal: 'leads',
    painPoints: 'Enquiries missed at the front desk, unsure which posts are allowed, slow and opaque supply quotes',
    voice: 'Calm and careful, informational only. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No medical claims or outcomes, no patient stories, no symptoms or diagnoses, no commission or ranking for patients, no red arrows',
    presenter: 'A clinic manager in their 40s at a hospital front desk',
    split: { meta: 50, google: 30, linkedin: 20 }, maxCostPerLeadUsd: 20, dailyUsd: 10, landing: 'https://sixxab.ai/health',
  },
  {
    line: 'SIXXAB Agri', short: 'Agri',
    offer: 'SIXXAB Agri: market prices after transport, crop lots matched with buyers, supplies quotes and registered storage for farmer groups and agri businesses',
    price: 'Free for farmers and farmer groups; buyers and suppliers pay, and nothing is ever taken from a farmer\'s payment',
    audience: 'Farmer producer organisations, farmer groups, traders, processors and agri input suppliers in India',
    area: 'Maharashtra and Karnataka first', goal: 'messages',
    painPoints: 'Selling below the real market price, transport eating the margin, finding storage and honest buyers',
    voice: 'Simple and respectful, in the farmer\'s language. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No price forecasts or hold-or-sell advice, no pesticide names or doses, no income promises, no red arrows',
    presenter: 'A farmer group leader in their 40s standing in an onion field in Sangli',
    split: { meta: 80, youtube: 20 }, maxCostPerLeadUsd: 3, dailyUsd: 5, landing: 'https://sixxab.ai/agri',
  },
  {
    line: 'SIXXAB Finserv', short: 'Finserv',
    offer: 'SIXXAB Finserv: compare loans by their real yearly cost, find bank branches, and give advisers and small banks a desk with checked adverts',
    price: 'Free for customers; banks and vendors pay, never the borrower',
    audience: 'Small banks, cooperative banks, NBFCs, financial advisers and vendors that sell to banks in India',
    area: 'India first', goal: 'calls',
    painPoints: 'Customers comparing on headline rates, compliance risk in adverts, costly lead generation',
    voice: 'Measured and plain, no hype. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No loan approval promises, no insurance quotes, no "lowest rate" claims, no red arrows',
    presenter: 'A branch manager in their 50s at a small cooperative bank',
    split: { linkedin: 50, google: 30, meta: 20 }, maxCostPerLeadUsd: 30, dailyUsd: 10, landing: 'https://sixxab.ai/finserv',
  },
  {
    line: 'SIXXAB Bazaar', short: 'Bazaar',
    offer: 'SIXXAB Bazaar: post a buying request and compare wholesaler quotes on true landed cost, with stock and credit desks for shops and wholesalers',
    price: 'Fixed monthly plans for sellers, no cut of thin wholesale margins',
    audience: 'Kirana and retail shop owners, wholesalers, distributors and brands selling to shops in India',
    area: 'India first', goal: 'messages',
    painPoints: 'Quotes that hide transport and credit costs, running out of stock, chasing payments',
    voice: 'Down to earth, shopkeeper to shopkeeper. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No profit promises, no fake discounts, no red arrows',
    presenter: 'A shop owner in their 40s restocking shelves in a busy kirana store',
    split: { meta: 70, google: 30 }, maxCostPerLeadUsd: 4, dailyUsd: 5, landing: 'https://sixxab.ai/bazaar',
  },
  {
    line: 'SIXXAB Campus', short: 'Campus',
    offer: 'SIXXAB Campus: a directory, campaign studio and agent desk for colleges and coaching centres, with adverts checked against the rules',
    price: 'Free directory listing; colleges and coaching centres pay for campaigns',
    audience: 'Colleges, universities and coaching centres in India that want more of the right students',
    area: 'India first', goal: 'calls',
    painPoints: 'Admissions enquiries that go cold, costly agents, adverts that overpromise',
    voice: 'Warm and credible, for admissions teams. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No placement or job guarantees, no rankings we have not checked, no red arrows',
    presenter: 'An admissions head in their 40s on a college campus',
    split: { linkedin: 40, meta: 40, google: 20 }, maxCostPerLeadUsd: 15, dailyUsd: 10, landing: 'https://sixxab.ai/campus',
  },
  {
    line: 'SIXXAB Local', short: 'Local',
    offer: 'SIXXAB Local: one trusted desk for housing societies and homes in west Pune, covering ironing, tanker water, waste rules, solar and society paperwork',
    price: 'Ironing from ₹15 a piece on a monthly plan; society services quoted after a visit',
    audience: 'Housing society committees and working families in Pimple Saudagar, Wakad and Hinjewadi',
    area: 'West Pune, then the rest of Pune', goal: 'messages',
    painPoints: 'Rising tanker bills, unclear waste rules, late or lost ironing, committee work after office hours',
    voice: 'Neighbourly and exact, with prices and times. Use the One founder, ten jobs poster frame: navy top band with the gold SIXXAB AI logo and a gold two-line headline, the sixxab.ai box at the bottom',
    avoid: 'No promised savings, no claim of PCMC approval, no job guarantees, no red arrows',
    presenter: 'A society secretary in their 40s at the gate of a Pune housing society',
    split: { meta: 70, google: 30 }, maxCostPerLeadUsd: 4, dailyUsd: 5, landing: 'https://sixxab.ai/local',
  },
  {
    line: 'SIXXAB Energy', short: 'Energy',
    offer: 'SIXXAB Energy: a platform that matches solar, EV charging and battery projects with buyers, sites and suppliers, with AI agents for quotes, follow-up and payback numbers',
    price: 'Free strategy call; pricing set per project',
    audience: 'Owners and sales leaders of US solar installers, EV charging companies and battery storage firms who want more qualified projects',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Expensive leads, quotes chased by hand, long sales cycles on commercial projects',
    voice: 'Plain and practical, business to business. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up results, no income or savings promises, no red arrows. The page shows plans and prices but orders are not open yet, so invite people to a free strategy call, not to buy',
    presenter: 'A solar business owner in their 40s on a rooftop with solar panels at sunset',
    split: { google: 40, meta: 35, linkedin: 25 }, maxCostPerLeadUsd: 80, dailyUsd: 25, landing: 'https://sixxab.ai/energy',
  },
  {
    line: 'SIXXAB Labs', short: 'Labs',
    offer: 'SIXXAB Labs: a platform for diagnostic labs and lab equipment firms, matching labs with equipment, software and partners, with AI agents for quotes and follow-up',
    price: 'Free strategy call; pricing set per project',
    audience: 'Owners and operations leaders of clinical labs, imaging centres, lab equipment distributors and instrument makers',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Slow quotes, equipment decisions without clear payback, manual follow-up with clinics and partners',
    voice: 'Plain and practical, business to business. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up results, no income or savings promises, no red arrows. The page shows plans and prices but orders are not open yet, so invite people to a free strategy call, not to buy',
    presenter: 'A lab director in their 40s in a clean diagnostic laboratory with analysers behind',
    split: { linkedin: 45, google: 35, meta: 20 }, maxCostPerLeadUsd: 90, dailyUsd: 25, landing: 'https://sixxab.ai/labs',
  },
  {
    line: 'SIXXAB Freight', short: 'Freight',
    offer: 'SIXXAB Freight: a platform that matches loads, routes and storage with carriers and shippers, with AI agents for quotes, tracking updates and follow-up',
    price: 'Free strategy call; pricing set per project',
    audience: 'Owners and operations leaders of US trucking carriers, freight brokers, 3PLs and warehouses',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Quotes done by hand, shippers chasing updates, empty miles and unused storage',
    voice: 'Plain and practical, business to business. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up results, no income or savings promises, no red arrows. The page shows plans and prices but orders are not open yet, so invite people to a free strategy call, not to buy',
    presenter: 'A logistics manager in their 40s in a warehouse with trucks at the loading docks',
    split: { linkedin: 40, google: 35, meta: 25 }, maxCostPerLeadUsd: 70, dailyUsd: 25, landing: 'https://sixxab.ai/freight',
  },
  {
    line: 'SIXXAB Skills', short: 'Skills',
    offer: 'SIXXAB Skills: a platform for training and coaching businesses, filling batches with the right learners and running enrollment and follow-up with AI agents',
    price: 'Free strategy call; pricing set per project',
    audience: 'Owners of corporate training firms, trade and technical schools, coding bootcamps and coaching businesses',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Half-empty batches, slow follow-up with enquiries, learners who drop off after the first class',
    voice: 'Plain and practical, business to business. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up results, no income or savings promises, no red arrows. The page shows plans and prices but orders are not open yet, so invite people to a free strategy call, not to buy',
    presenter: 'A training company founder in their 40s leading a small workshop in a modern classroom',
    split: { meta: 45, linkedin: 30, google: 25 }, maxCostPerLeadUsd: 50, dailyUsd: 20, landing: 'https://sixxab.ai/skills',
  },
  {
    line: 'SIXXAB Kitchens', short: 'Kitchens',
    offer: 'SIXXAB Kitchens: a platform for cloud kitchens and restaurant groups, matching kitchen space, equipment and suppliers, with AI agents for orders, supplier quotes and profit per order',
    price: 'Free strategy call; pricing set per project',
    audience: 'Owners and operators of multi-unit restaurant groups, caterers, cloud kitchens and food distributors',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Thin margins per order, supplier quotes chased by hand, new locations that are slow to set up',
    voice: 'Plain and practical, business to business. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up results, no income or savings promises, no red arrows. The page shows plans and prices but orders are not open yet, so invite people to a free strategy call, not to buy',
    presenter: 'A restaurant group owner in their 40s in a busy commercial kitchen with chefs behind',
    split: { meta: 50, google: 30, linkedin: 20 }, maxCostPerLeadUsd: 60, dailyUsd: 20, landing: 'https://sixxab.ai/kitchens',
  },
  {
    line: 'SIXXAB Junction', short: 'Junction',
    offer: 'SIXXAB Junction: one place to plan projects that need several sectors at once, such as energy, freight, kitchens and skills, with AI agents that match partners and suppliers',
    price: 'Free strategy call; pricing set per project',
    audience: 'Leaders at engineering and EPC firms, industrial landlords and park developers, and industrial builders running multi-sector projects',
    area: 'United States and India', goal: 'calls',
    painPoints: 'Partners found one by one, projects that stall between trades, numbers spread across spreadsheets',
    voice: 'Plain and practical, business to business. Use the One founder, ten jobs poster frame with the FREE STRATEGY CALL band',
    avoid: 'No made-up results, no income or savings promises, no red arrows. The page shows plans and prices but orders are not open yet, so invite people to a free strategy call, not to buy',
    presenter: 'A project developer in their 50s on an industrial site with solar panels, trucks and a new building',
    split: { linkedin: 55, google: 30, meta: 15 }, maxCostPerLeadUsd: 120, dailyUsd: 30, landing: 'https://sixxab.ai/junction',
  },
];

/** Rupees per dollar used only to turn the presets' dollar amounts into a starting rupee budget. */
export const INR_PER_USD = 80;

export function presetFor(line: string): LinePreset {
  const p = LINE_PRESETS.find((x) => x.line === line);
  if (!p) throw new Error(`Pick a business line: ${LINE_PRESETS.map((x) => x.short).join(', ')}`);
  return p;
}

/** The budget limits and the step of the − and + buttons, per currency. Matches the ads brief's own limits. */
export function budgetLimits(currency: 'USD' | 'INR') {
  return currency === 'INR' ? { min: 400, max: 80_000, step: 400 } : { min: 5, max: 1_000, step: 5 };
}

export function startingBudget(p: LinePreset, currency: 'USD' | 'INR'): number {
  return currency === 'INR' ? p.dailyUsd * INR_PER_USD : p.dailyUsd;
}

export function clampBudget(v: number, currency: 'USD' | 'INR'): number {
  const { min, max } = budgetLimits(currency);
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, Math.round(v * 100) / 100));
}

export interface SplitRow { platform: Platform; label: string; pct: number; daily: number }

/** The daily budget across platforms, to the cent; any rounding remainder goes to the largest share. */
export function budgetSplit(daily: number, split: LinePreset['split']): SplitRow[] {
  const rows = (Object.entries(split) as [Platform, number][]).filter(([, pct]) => pct > 0).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, [, p]) => s + p, 0);
  if (total !== 100) throw new Error('The platform split must add up to 100%');
  const cents = Math.round(daily * 100);
  const out = rows.map(([platform, pct]) => ({ platform, label: PLATFORM_LABEL[platform], pct, daily: Math.floor((cents * pct) / 100) / 100 }));
  const left = cents - out.reduce((s, r) => s + Math.round(r.daily * 100), 0);
  if (out.length) out[0].daily = Math.round((out[0].daily * 100 + left)) / 100;
  return out;
}

export function maxCostPerLead(p: LinePreset, currency: 'USD' | 'INR'): number {
  return currency === 'INR' ? p.maxCostPerLeadUsd * INR_PER_USD : p.maxCostPerLeadUsd;
}

/** The ads brief the one press saves: the line's ready-made answers with the owner's budget and goal. */
export function oneClickBrief(line: string, dailyBudget: number, goal: AdGoal | undefined, currency: 'USD' | 'INR'): Record<string, unknown> {
  const p = presetFor(line);
  return {
    offer: p.offer, price: p.price, audience: p.audience, area: p.area, goal: goal ?? p.goal,
    dailyBudget: clampBudget(dailyBudget, currency), currency, channels: ['instagram', 'facebook'],
    painPoints: p.painPoints, voice: `${p.voice}. The ads send people to ${new URL(p.landing).host}${new URL(p.landing).pathname.replace(/\/$/, '')}`, avoid: p.avoid, proof: '', presenter: p.presenter, images: 3, ugc: 1,
  };
}

/** The link a line's paid ads use: its own site, tagged so each visit shows it came from one-click ads. */
export function landingLink(line: string, platform = 'meta'): string {
  const p = presetFor(line);
  const u = new URL(p.landing);
  u.searchParams.set('utm_source', platform);
  u.searchParams.set('utm_medium', 'paid');
  u.searchParams.set('utm_campaign', `oneclick-${p.short.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`);
  return u.toString();
}

/** One line for the workspace history. */
export function oneClickSummary(line: string, dailyBudget: number, currency: 'USD' | 'INR'): string {
  const p = presetFor(line);
  const split = budgetSplit(dailyBudget, p.split).map((r) => `${r.label} ${r.pct}%`).join(', ');
  return `One-click ads for ${p.short}: ${dailyBudget} ${currency} a day planned across ${split}; pause above ${maxCostPerLead(p, currency)} ${currency} a lead`;
}
