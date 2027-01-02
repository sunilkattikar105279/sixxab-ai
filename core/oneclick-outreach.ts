// One-click outbound and inbound. One press drafts the next batch of first-touch sequences for a business line's newest
// leads (outbound), or a first reply for every enquiry that hasn't heard back yet (inbound). Each draft is saved on the
// lead in the CRM as a normal outreach sequence, written from the lead's own research (its pain points and niche) and
// the line's offer. Nothing is sent: the owner sends each step from the lead's page and presses Sent, as before.
// Pure, with type-only imports, so the server, the tests and the browser all use the same words.
import type { Contact } from './crm.js';
import type { SequenceChannel } from './leadgen-state.js';
import { BUSINESS_LINES, businessLineOf } from './business-line.js';
import { isInbound } from './channels.js';

export type OutreachLine = (typeof BUSINESS_LINES)[number];

export interface OutreachPreset {
  line: OutreachLine;
  short: string;
  /** What we are, in one clause, after "I run". */
  who: string;
  /** What we do for this kind of business, one sentence. */
  value: string;
  /** Used when a lead has no pain points in its research. */
  pain: string;
  /** The one next step we ask for, after "Would". */
  ask: string;
  /** Where the next step happens. */
  landing: string;
  /** Who replies to enquiries, and what they get first. */
  inboundNext: string;
}

export const OUTREACH_PRESETS: OutreachPreset[] = [
  {
    line: 'SIXXAB AI', short: 'sixxab.ai', landing: 'https://sixxab.ai/',
    who: 'SIXXAB AI, where AI agents answer calls, follow up on quotes and run marketing for small businesses, and the owner approves every step',
    value: 'Most owners we talk to lose work to missed calls and slow follow-up, and that is the part our agents take off your plate.',
    pain: 'calls and follow-ups slip when the team is busy',
    ask: 'a 15-minute call next week be worth it to see what that could look like for {company}',
    inboundNext: 'a free 30-minute strategy call where we map where AI agents can save you time first',
  },
  {
    line: 'SIXXAB CxO', short: 'CxO Network', landing: 'https://cxo.sixxab.com/',
    who: 'the SIXXAB CxO Network, a network of experienced fractional CTOs, CFOs, CMOs and AI leaders',
    value: 'Firms like yours bring in a fractional leader for a few hours a month instead of a full-time hire.',
    pain: 'senior roles like CTO, CFO or AI lead are hard to fill full-time',
    ask: 'a short call be useful to see which fractional seat would help {company} most',
    inboundNext: 'a short call to match you with the right fractional leader, or to walk you through joining the network',
  },
  {
    line: 'SIXXAB Money', short: 'Money', landing: 'https://money.sixxab.com/',
    who: 'SIXXAB Money, a money coach platform with plain-English trainings and money agents people use between sessions',
    value: 'Advisors and coaches use it to keep clients learning between meetings, so each meeting goes further.',
    pain: 'clients forget the basics between meetings',
    ask: 'a 15-minute look be worth it to see how {company} could offer it to clients',
    inboundNext: 'your free founding spot and a 90-day plan for your goal',
  },
  {
    line: 'SIXXAB School', short: 'School', landing: 'https://school.sixxab.com/',
    who: 'SIXXAB School, the school of real life, with a 36-question assessment, six growth stages and a 90-day plan for each learner',
    value: 'Schools, studios and coaches use it to show progress after the class ends and keep learners coming back.',
    pain: 'progress after a class is hard to show and learners drift away',
    ask: 'a short call be useful to see how it could work with {company}\'s learners',
    inboundNext: 'the free assessment, which places you on your SIXXAB stage and gives you a 90-day plan',
  },
  {
    line: 'SIXXAB Brands', short: 'Brands', landing: 'https://brands.sixxab.ai/brands',
    who: 'SIXXAB Brands, where AI agents help small consumer brands plan launches, make content and run ads',
    value: 'Small brands use it to keep content and ads going without paying an agency retainer.',
    pain: 'steady content and ads take more time and money than a small team has',
    ask: 'a quick look be worth it to see what the agents would do for {company}\'s next drop',
    inboundNext: 'your free brand workspace, where the Brand Co-founder agent starts your launch plan',
  },
  {
    line: 'SIXXAB Library', short: 'Library', landing: 'https://library.sixxab.com/',
    who: 'the SIXXAB Library, 51 short, practical ebooks on careers, money and starting a business, written from 26 years in business and technology',
    value: 'Coaches, career services and community groups use our kits as ready-made reading for the people they help.',
    pain: 'the people you help need practical reading between sessions',
    ask: 'it help if I sent you the kit list and group pricing for {company}',
    inboundNext: 'the right kit for where you are, with an instant PDF download and a 7-day money-back promise',
  },
  {
    line: 'Sunil Kattikar', short: 'sunilkattikar.com', landing: 'https://sunilkattikar.com/publish.html',
    who: 'a done-for-you book service: we interview you, write and design your book, and publish it on Amazon, in your own store and in the SIXXAB Library',
    value: 'Founders and experts use a book to open doors with clients, speakers\' stages and partners.',
    pain: 'your expertise lives in your head and your talks, not yet in a book',
    ask: 'a 20-minute call be worth it to talk about the book {company} could put out',
    inboundNext: 'a 20-minute call about your book idea, and the package that fits it',
  },
  {
    line: 'SIXXAB Automation', short: 'AI Automation', landing: 'https://sixxab.ai/automation',
    who: 'SIXXAB AI Automation, where a small pod of certified fractional leaders and specialists automates one busy process with AI agents in a few weeks',
    value: 'We start with a one-week audit that maps your top processes and prices the one worth automating first, and the audit fee counts toward the project.',
    pain: 'hours go into calls, quotes, intake and follow-up done by hand',
    ask: 'a 20-minute call be worth it to see which process at {company} is worth automating first',
    inboundNext: 'a free 20-minute call to pick the process to automate first, then the $500 Automation Audit if it fits',
  },
  {
    line: 'SIXXAB Relaunch', short: 'Audit and relaunch', landing: 'https://sixxab.ai/relaunch',
    who: 'SIXXAB Relaunch, where AI agents audit how customers find an existing business on Google, in AI answers and on its website, and we relaunch what is holding it back',
    value: 'We start with a one-week Business Audit that ranks the fixes most likely to bring customers soonest, and the audit fee counts toward the relaunch.',
    pain: 'sales have flattened and the website brings few calls from Google or AI answers',
    ask: 'a 20-minute call be worth it to see what is holding {company} back online',
    inboundNext: 'a free 20-minute call to check how customers find you today, then the $299 Business Audit if it fits',
  },
  {
    line: 'SIXXAB Modernize', short: 'AI Modernization', landing: 'https://sixxab.ai/modernize',
    who: 'SIXXAB Modernize, where we rebuild aging apps, databases and servers with AI and test the old and new systems side by side before anyone switches',
    value: 'You can start with a free Modernization Scan that scores each system for debt, risk and running cost, and the paid assessment counts toward any rebuild.',
    pain: 'old apps and servers cost more every year to keep running and only one or two people understand them',
    ask: 'a 20-minute call be worth it to see which of {company}\'s systems are worth modernizing first',
    inboundNext: 'a free 20-minute call to go through your scan, then the $2,500 Modernization Assessment if it fits',
  },
  {
    line: 'SIXXAB Workforce', short: 'Workforce AI', landing: 'https://sixxab.ai/workforce',
    who: 'SIXXAB Workforce AI, where supervised AI teams take the repeat work in one back-office function at a time while your people keep every approval',
    value: 'You can start with a free 10-minute Workforce AI Check that scores each function, and the paid assessment counts toward a pilot.',
    pain: 'back-office work grows with every new customer and hiring more people to keep up is slow and costly',
    ask: 'a 20-minute call be worth it to see which function at {company} an AI team could take on first',
    inboundNext: 'a free 20-minute call to go through your check, then the Workforce AI Assessment if it fits',
  },
  {
    line: 'SIXXAB Money Algo', short: 'Money Algo', landing: 'https://sixxab.ai/algo',
    who: 'SIXXAB Money Algo, a light, rules-based trading app for Nifty and top F&O stocks that is in a private pilot',
    value: 'It puts rule checks and fixed risk limits around trading, and orders go through your own broker. It is education and tools only, not advice, and it promises no returns.',
    pain: 'trades placed on tips and feelings, with no fixed risk limits',
    ask: 'it be useful to hear when the pilot opens to more people',
    inboundNext: 'a note when the pilot opens to more people, with the risks written out in plain words',
  },
  {
    line: 'SIXXAB Investing', short: 'Investing', landing: 'https://brands.sixxab.ai/brands/backed',
    who: 'SIXXAB Investing, where Sunil Kattikar invests his own money in Indian consumer brands that have made a first sale and earned a first reorder',
    value: 'Founders apply free from their SIXXAB Brands dashboard; applying is not a promise of investment, and there is no pitch deck to write.',
    pain: 'a good product with real repeat buyers can stall for want of a little capital, reach and help with the numbers',
    ask: 'a 20-minute call be worth it to see whether {company} is ready to apply',
    inboundNext: 'a short call and a product sample if it fits, then written terms in plain words',
  },  // The sector platforms (core/sectors.ts): outreach goes to the businesses on the paying side of each one.
  {
    line: 'SIXXAB Estates', short: 'Estates', landing: 'https://sixxab.ai/estates',
    who: 'SIXXAB Estates, where buyers, renters and investors say what they want and see the registered projects and builders that match',
    value: 'Builders and agencies get requests from people who already know their budget and area, and pay only on deals that close.',
    pain: 'most enquiries from portals never turn into site visits',
    ask: 'a short call be useful to see how {company} could get matched buyers',
    inboundNext: 'a short call to understand what you want, then the matching projects and builders',
  },
  {
    line: 'SIXXAB Tech', short: 'Tech', landing: 'https://sixxab.ai/tech',
    who: 'SIXXAB Tech, where business owners describe an IT problem in plain words and compare proposals from checked IT companies',
    value: 'IT companies see only briefs that fit their skills, and the fee is a share of paid milestones, never an upfront charge.',
    pain: 'finding clients with clear briefs and realistic budgets is slow',
    ask: 'a short call be useful to see how {company} could get matched briefs',
    inboundNext: 'a short call to turn your problem into a clear brief that checked IT companies can quote on',
  },
  {
    line: 'SIXXAB Health', short: 'Health', landing: 'https://sixxab.ai/health',
    who: 'SIXXAB Health, a desk where clinics answer enquiries, check posts against the medical advertising rules and get supply quotes',
    value: 'Clinics use it free, and suppliers pay only a share of supplies sold to hospitals.',
    pain: 'front desk enquiries get missed and supply quotes take days',
    ask: 'a short call be useful to see how it could work for {company}',
    inboundNext: 'a short call to see how the clinic desk works, with no patient details shared',
  },
  {
    line: 'SIXXAB Agri', short: 'Agri', landing: 'https://sixxab.ai/agri',
    who: 'SIXXAB Agri, where farmer groups see market prices after transport and get matched with buyers, supplies and storage',
    value: 'Farmers never pay and nothing is taken from their payment; buyers and suppliers pay for the introductions.',
    pain: 'transport costs and middlemen eat into what farmers get',
    ask: 'a short call be useful to see how {company} could use it',
    inboundNext: 'a short call to see prices after transport for your crop and the buyers nearby',
  },
  {
    line: 'SIXXAB Finserv', short: 'Finserv', landing: 'https://sixxab.ai/finserv',
    who: 'SIXXAB Finserv, where customers compare loans by their real yearly cost and small banks and advisers get a desk with checked adverts',
    value: 'Banks and vendors pay, never the borrower, and offers are always ordered by yearly cost.',
    pain: 'good offers lose out to headline rates and adverts carry compliance risk',
    ask: 'a short call be useful to see how {company} could take part',
    inboundNext: 'a short call to see how the desk and the loan comparison work for your customers',
  },
  {
    line: 'SIXXAB Bazaar', short: 'Bazaar', landing: 'https://sixxab.ai/bazaar',
    who: 'SIXXAB Bazaar, where shops post buying requests and compare wholesaler quotes on true landed cost',
    value: 'Sellers pay a fixed monthly plan, so we never take a cut of thin wholesale margins.',
    pain: 'quotes hide transport and credit costs and stock runs out at the wrong time',
    ask: 'a short call be useful to see how {company} could get more shop orders',
    inboundNext: 'a short call to set up your first buying request or seller listing',
  },
  {
    line: 'SIXXAB Campus', short: 'Campus', landing: 'https://sixxab.ai/campus',
    who: 'SIXXAB Campus, a directory, campaign studio and agent desk for colleges and coaching centres',
    value: 'Listing is free, campaigns are checked against the advertising rules, and agents draft replies so no enquiry goes cold.',
    pain: 'admissions enquiries go cold before anyone replies',
    ask: 'a short call be useful to see how it could work for {company}',
    inboundNext: 'a short call to see how the directory and campaign studio could bring you the right students',
  },
  {
    line: 'SIXXAB Local', short: 'Local', landing: 'https://sixxab.ai/local',
    who: 'SIXXAB Local, one desk for housing societies in west Pune covering tanker water, waste rules, ironing, solar and committee paperwork',
    value: 'We start with one problem, show the numbers in a month, and the committee decides whether to go on.',
    pain: 'tanker bills, waste rules and vendor follow-up land on a volunteer committee',
    ask: 'a 20-minute visit be useful to look at the last three tanker bills for {company}',
    inboundNext: 'a 20-minute visit to look at your society and pick one problem to start with',
  },
  {
    line: 'SIXXAB Energy', short: 'Energy', landing: 'https://sixxab.ai/energy',
    who: 'SIXXAB Energy, a platform that matches solar, EV charging and battery projects with buyers, sites and suppliers, with AI agents for quotes and follow-up',
    value: 'Installers use it to find better-fit projects and to get quotes and follow-up out faster, with the owner approving each step.',
    pain: 'quotes and follow-up on commercial projects take too long',
    ask: 'a 20-minute call be worth it to see how this could bring {company} better-fit projects',
    inboundNext: 'a free 20-minute call to look at your pipeline and where agents can help first',
  },
  {
    line: 'SIXXAB Labs', short: 'Labs', landing: 'https://sixxab.ai/labs',
    who: 'SIXXAB Labs, a platform that matches diagnostic labs with equipment, software and partners, with AI agents for quotes and follow-up',
    value: 'Labs and suppliers use it to compare options on payback and to keep quotes and follow-up moving, with a person approving each step.',
    pain: 'quotes, equipment choices and partner follow-up take more time than they should',
    ask: 'a 20-minute call be useful to see how it could help {company}',
    inboundNext: 'a free 20-minute call to see where the platform and agents can help your lab first',
  },
  {
    line: 'SIXXAB Freight', short: 'Freight', landing: 'https://sixxab.ai/freight',
    who: 'SIXXAB Freight, a platform that matches loads, routes and storage with carriers and shippers, with AI agents for quotes and tracking updates',
    value: 'Carriers and brokers use it to answer quotes faster and keep shippers updated without extra staff, with a person approving each step.',
    pain: 'quotes and shipment updates take hours of manual work',
    ask: 'a 20-minute call be worth it to see how this could help {company}',
    inboundNext: 'a free 20-minute call to look at your quoting and updates and where agents can help first',
  },
  {
    line: 'SIXXAB Skills', short: 'Skills', landing: 'https://sixxab.ai/skills',
    who: 'SIXXAB Skills, a platform that helps training and coaching businesses fill batches and run enrollment and follow-up with AI agents',
    value: 'Training providers use it to fill each batch sooner and keep learners engaged, with the owner approving each step.',
    pain: 'batches start half full and enquiries are followed up late',
    ask: 'a 20-minute call be useful to see how it could help {company} fill its next batch',
    inboundNext: 'a free 20-minute call to look at your enrollment and where agents can help first',
  },
  {
    line: 'SIXXAB Kitchens', short: 'Kitchens', landing: 'https://sixxab.ai/kitchens',
    who: 'SIXXAB Kitchens, a platform that matches cloud kitchens and restaurant groups with space, equipment and suppliers, with AI agents for quotes and orders',
    value: 'Operators use it to compare suppliers and see profit per order before they open a new kitchen, with a person approving each step.',
    pain: 'supplier quotes and margins per order are hard to keep on top of',
    ask: 'a 20-minute call be worth it to see how this could help {company}',
    inboundNext: 'a free 20-minute call to look at your kitchens and where agents can help first',
  },
  {
    line: 'SIXXAB Junction', short: 'Junction', landing: 'https://sixxab.ai/junction',
    who: 'SIXXAB Junction, one place to plan projects that need several sectors at once, with AI agents that match partners and suppliers across energy, freight, kitchens and skills',
    value: 'Developers and engineering firms use it to line up partners for each part of a project in one place, with a person approving each step.',
    pain: 'finding and lining up partners for each part of a project takes weeks',
    ask: 'a 20-minute call be useful to see how it could help {company} plan its next project',
    inboundNext: 'a free 20-minute call to look at your next project and the partners it needs',
  },
];

export function outreachPreset(line: string): OutreachPreset {
  const p = OUTREACH_PRESETS.find((x) => x.line === line);
  if (!p) throw new Error(`Pick a business line: ${OUTREACH_PRESETS.map((x) => x.short).join(', ')}`);
  return p;
}

/** Most leads one press drafts, and the default. Each lead gets its own sequence, so a batch is easy to work through. */
export const BATCH_MAX = 50;
export const BATCH_DEFAULT = 25;
export const BATCH_SIZES = [10, 25, 50] as const;

type Lead = Pick<Contact, 'id' | 'name' | 'company' | 'email' | 'phone' | 'stage' | 'source' | 'lastTouch' | 'createdAt' | 'niche' | 'city' | 'painPoints' | 'title' | 'rank' | 'ease'> & {
  sequence?: Contact['sequence'];
};

export interface DraftStep { day: number; channel: SequenceChannel; subject: string; text: string }

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** A person's first name when the lead's name looks like a person, otherwise "there". */
export function firstName(c: Pick<Lead, 'name' | 'company'>): string {
  const name = clean(c.name);
  if (!name || name === clean(c.company)) return 'there';
  if (/\d|@|\b(llc|inc|ltd|pvt|co|company|clinic|group|studio|school|academy|agency|firm|partners|services|owner|founder|team|office)\b/i.test(name)) return 'there';
  const first = name.split(' ')[0].replace(/[^\p{L}'-]/gu, '');
  if (first.length < 2) return 'there';
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** What the lead's business is called in a sentence. */
const companyOf = (c: Pick<Lead, 'company' | 'name'>) => clean(c.company) || clean(c.name) || 'your business';

/** The kind of business, from the part of the niche after the line prefix ("SIXXAB Money: Wealth management firm"). */
export function kindOf(niche: string | null | undefined): string {
  const s = clean(niche);
  const i = s.indexOf(':');
  return (i >= 0 ? s.slice(i + 1) : s).trim().toLowerCase();
}

/** The first pain point from the lead's research, as a clause that reads after "it looks like". */
export function painClause(c: Pick<Lead, 'painPoints'>, fallback: string): string {
  const first = clean(c.painPoints).split(/[;.\n]/).map((x) => x.trim()).find((x) => x.length > 8);
  if (!first) return fallback;
  const clause = first.charAt(0).toLowerCase() + first.slice(1);
  return clause.length > 160 ? `${clause.slice(0, 157).replace(/\s+\S*$/, '')}…` : clause;
}

/** The line's link, tagged so a visit shows it came from one-click outreach. */
export function outreachLink(line: string, kind: 'outbound' | 'inbound' = 'outbound'): string {
  const p = outreachPreset(line);
  const u = new URL(p.landing);
  u.searchParams.set('utm_source', kind === 'outbound' ? 'outreach' : 'reply');
  u.searchParams.set('utm_medium', kind === 'outbound' ? 'email' : 'reply');
  u.searchParams.set('utm_campaign', `oneclick-${p.short.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`);
  return u.toString();
}

const SIGN = 'Sunil';
const OPT_OUT = 'If this isn\'t relevant, just reply "no" and I won\'t write again.';
const fill = (s: string, c: Lead) => s.replace(/\{company\}/g, companyOf(c));

/**
 * The first-touch sequence for one outbound lead: email when the lead has an address, a call when it has a phone, and
 * LinkedIn to find the owner. Written from the lead's own research and the line's offer, in the owner's voice.
 */
export function outboundSequence(line: string, c: Lead): DraftStep[] {
  const p = outreachPreset(line);
  const hi = firstName(c);
  const company = companyOf(c);
  const kind = kindOf(c.niche);
  const pain = painClause(c, p.pain);
  const link = outreachLink(line);
  const ask = fill(p.ask, c);
  const where = clean(c.city) ? ` in ${clean(c.city)}` : '';
  const steps: DraftStep[] = [];
  if (c.email) {
    steps.push({
      day: 0, channel: 'email', subject: `${company}: a quick idea`,
      text: `Hi ${hi},\n\nI run ${p.who}. Looking at ${company}${where}, it looks like ${pain}. ${p.value}\n\nWould ${ask}? You can see how it works here: ${link}\n\n${OPT_OUT}\n\n${SIGN}`,
    });
  }
  if (c.phone) {
    steps.push({
      day: c.email ? 2 : 0, channel: 'call', subject: '',
      text: `Call ${company} at ${c.phone}. Opener: "Hi, this is Sunil. I run ${p.short}. I work with ${kind ? `${kind} businesses` : 'businesses'}${where} where ${pain}. Do you have a minute?" Ask who handles this, then ask: would ${ask}? If they say no, thank them and mark the lead lost. No answer: leave a 20-second voicemail with your name and number, and say you'll send a short note.`,
    });
  }
  steps.push({
    day: steps.length ? 4 : 0, channel: 'linkedin', subject: '',
    text: `Find the owner of ${company} on LinkedIn and send a connection note: "Hi ${hi}, I run ${p.short}. ${p.value} I'd like to connect and share one idea for ${company}." Keep it under 300 characters, and don't pitch again until they accept.`,
  });
  if (c.email) {
    steps.push({
      day: 7, channel: 'email', subject: `Re: ${company}: a quick idea`,
      text: `Hi ${hi},\n\nFollowing up on my note last week. If ${pain} is on your list this quarter, I can show you in 15 minutes what we'd do first for ${company}, with no cost to look.\n\n${link}\n\n${SIGN}`,
    });
    steps.push({
      day: 14, channel: 'email', subject: `Close the loop: ${company}`,
      text: `Hi ${hi},\n\nI'll stop here so I don't crowd your inbox. If the timing is better later, reply with a good month and I'll write then.\n\n${SIGN}`,
    });
  } else {
    steps.push({
      day: 9, channel: 'call', subject: '',
      text: `Second call to ${company}${c.phone ? ` at ${c.phone}` : ''}. Ask for the owner by name if LinkedIn showed one. Keep it to one question: would ${ask}? After this, move the lead to Nurture if there's no answer.`,
    });
  }
  return steps.length >= 2 ? steps : [...steps, { day: 7, channel: 'linkedin', subject: '', text: `Follow up on LinkedIn with ${company} once they accept: one line on ${pain}, and the link ${link}.` }];
}

/** The first reply to an enquiry: email when they gave one, a call when they gave a phone, and one follow-up. */
export function inboundSequence(line: string, c: Lead): DraftStep[] {
  const p = outreachPreset(line);
  const hi = firstName(c);
  const link = outreachLink(line, 'inbound');
  const steps: DraftStep[] = [];
  if (c.email) {
    steps.push({
      day: 0, channel: 'email', subject: 'Thanks for reaching out',
      text: `Hi ${hi},\n\nThanks for getting in touch with ${p.short}. The best next step is ${p.inboundNext}. You can start here: ${link}\n\nIf you'd rather talk, reply with two times that suit you and I'll confirm one.\n\n${SIGN}`,
    });
  }
  if (c.phone) {
    steps.push({
      day: 0, channel: 'call', subject: '',
      text: `Call ${hi === 'there' ? 'them' : hi} at ${c.phone} within 5 minutes if you can. Opener: "Hi, this is Sunil from ${p.short}, thanks for reaching out. What made you get in touch today?" Then offer ${p.inboundNext}.`,
    });
  }
  steps.push({
    day: 1, channel: c.email ? 'email' : 'call', subject: c.email ? 'Checking in' : '',
    text: c.email
      ? `Hi ${hi},\n\nJust checking you saw my note. Here's the link again: ${link}\n\n${SIGN}`
      : `Second try at ${c.phone || 'their number'}. If there's no answer, leave a short voicemail and move on.`,
  });
  return steps;
}

/** The line an enquiry belongs to: its niche's line, or SIXXAB AI when it came in without one. */
export function inboundLine(c: Pick<Lead, 'niche'>): OutreachLine {
  const l = businessLineOf(c.niche);
  return (BUSINESS_LINES as readonly string[]).includes(l) ? (l as OutreachLine) : 'SIXXAB AI';
}

const EASE: Record<string, number> = { Higher: 0, High: 0, Medium: 1, Low: 2, Lower: 2 };
const easeOf = (e: string | null | undefined) => EASE[clean(e).split(':')[0]] ?? 1;

/**
 * The next outbound leads in a line: new leads that came from a prospect list (not enquiries), with no sequence and no
 * touch yet, and an email or a phone to reach them. Best rank first, easier wins first. Skips any id in `skip`.
 */
export function pickOutbound<T extends Lead>(cards: T[], line: string, n: number, skip: Set<string> = new Set()): T[] {
  const want = Math.max(1, Math.min(BATCH_MAX, Math.round(n) || BATCH_DEFAULT));
  return cards
    .filter((c) => c.stage === 'lead' && businessLineOf(c.niche) === line && !isInbound(c) && !c.sequence && !c.lastTouch && (c.email || c.phone) && !skip.has(c.id))
    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || easeOf(a.ease) - easeOf(b.ease) || a.createdAt.localeCompare(b.createdAt))
    .slice(0, want);
}

/** Enquiries that haven't heard back: new leads from a form, call, WhatsApp, email or ad, with no sequence or touch. Oldest first. */
export function pickInbound<T extends Lead>(cards: T[], n: number, skip: Set<string> = new Set()): T[] {
  const want = Math.max(1, Math.min(BATCH_MAX, Math.round(n) || BATCH_DEFAULT));
  return waitingEnquiries(cards).filter((c) => !skip.has(c.id)).slice(0, want);
}

/** Every enquiry still waiting for a first reply, oldest first. */
export function waitingEnquiries<T extends Lead>(cards: T[]): T[] {
  return cards
    .filter((c) => c.stage === 'lead' && isInbound(c) && !c.sequence && !c.lastTouch && (c.email || c.phone))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** One line for the workspace history. */
export function outreachSummary(kind: 'outbound' | 'inbound', drafted: number, line?: string): string {
  if (kind === 'inbound') return `One-click inbound: first replies drafted for ${drafted} enquir${drafted === 1 ? 'y' : 'ies'}, nothing sent`;
  return `One-click outbound for ${outreachPreset(line ?? '').short}: sequences drafted for ${drafted} lead${drafted === 1 ? '' : 's'}, nothing sent`;
}

/** A sample lead for the preview on the CRM tab, so the owner reads the exact words before pressing. */
export function sampleLead(line: string): Lead {
  const sample: Record<string, Partial<Lead>> = {
    'SIXXAB AI': { company: 'Lakeside Dental', niche: 'SIXXAB AI: Dental', city: 'Plano', painPoints: 'After-hours calls go to voicemail; slow follow-up on treatment plans' },
    'SIXXAB CxO': { company: 'Northwind Consulting', niche: 'SIXXAB CxO: Small consultancy', city: 'Austin', painPoints: 'No full-time CTO or CFO; AI roadmap unclear' },
    'SIXXAB Money': { company: 'Harbor Wealth Partners', niche: 'SIXXAB Money: Wealth management firm', city: 'Denver', painPoints: 'Teaching money basics one client at a time; limited reach' },
    'SIXXAB School': { company: 'Bright Path Tutoring', niche: 'SIXXAB School: tutoring and test prep', city: 'Pune', painPoints: 'Results after training are hard to prove; learners drop off' },
    'SIXXAB Brands': { company: 'Ember Candle Co', niche: 'SIXXAB Brands: Candle and home fragrance brand', city: 'Charleston', painPoints: 'Sales are seasonal; content needed for every drop' },
    'SIXXAB Library': { company: 'Career Bridge Coaching', niche: 'SIXXAB Library: Career coaching', city: 'Dallas', painPoints: 'Clients need practical reading between sessions' },
    'Sunil Kattikar': { company: 'Summit Advisory', niche: 'Sunil Kattikar: Executive coach', city: 'Mumbai', painPoints: 'Twenty years of expertise, no book yet' },
    'SIXXAB Relaunch': { company: 'Cedar Creek Plumbing', niche: 'SIXXAB Relaunch: Plumbing contractor', city: 'Arlington', painPoints: 'Website gets few calls from Google; competitors show in AI answers' },
    'SIXXAB Modernize': { company: 'Prairie Distribution', niche: 'SIXXAB Modernize: Regional distributor', city: 'Oklahoma City', painPoints: 'Order system on a 14-year-old custom app; database on a server in the back office' },
    'SIXXAB Workforce': { company: 'Bluebonnet Home Health', niche: 'SIXXAB Workforce: Home health agency', city: 'San Antonio', painPoints: 'Billing and scheduling staff keep growing; intake questions answered by hand' },
    'SIXXAB Money Algo': { company: 'Pune Traders Circle', niche: 'SIXXAB Money Algo: Trading learners group', city: 'Pune', painPoints: 'Members trade on tips with no fixed risk limits' },
    'SIXXAB Investing': { company: 'Sahyadri Farm Honey', niche: 'SIXXAB Investing: Honey brand', city: 'Satara', painPoints: 'First reorders coming in; no money for the next batch and packaging' },
    'SIXXAB Automation': { company: 'Ridgeline Roofing', niche: 'SIXXAB Automation: Roofing contractor', city: 'Fort Worth', painPoints: 'Quotes chased by hand; storm-season calls go to voicemail' },
    'SIXXAB Energy': { company: 'Sunridge Solar', niche: 'SIXXAB Energy: Solar installer / developer', city: 'Phoenix', painPoints: 'Leads cost too much; commercial quotes chased by hand' },
    'SIXXAB Labs': { company: 'ClearPath Diagnostics', niche: 'SIXXAB Labs: Clinical / diagnostic laboratory', city: 'Houston', painPoints: 'Partner clinics wait for quotes; analyser upgrade unclear on payback' },
    'SIXXAB Freight': { company: 'Redline Logistics', niche: 'SIXXAB Freight: Freight broker / 3PL', city: 'Chicago', painPoints: 'Quotes done by hand; shippers call for every update' },
    'SIXXAB Skills': { company: 'Peak Skills Academy', niche: 'SIXXAB Skills: Corporate / professional training', city: 'Atlanta', painPoints: 'Batches half full; enquiries followed up late' },
    'SIXXAB Kitchens': { company: 'Harvest Table Group', niche: 'SIXXAB Kitchens: Multi-unit restaurant group', city: 'Austin', painPoints: 'Supplier quotes chased by hand; delivery margins unclear' },
    'SIXXAB Junction': { company: 'Keystone Engineering', niche: 'SIXXAB Junction: Engineering / EPC firm', city: 'Denver', painPoints: 'Partners lined up one by one; projects stall between trades' },
  };
  return {
    id: 'sample', name: 'Priya Shah', email: 'priya@example.com', phone: '(555) 010-0100', stage: 'lead', source: 'apollo', lastTouch: null,
    createdAt: '2026-12-01T00:00:00Z', title: '', rank: 1, ease: 'High', niche: '', city: '', painPoints: '', company: '', ...sample[line],
  };
}
