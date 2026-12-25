// SIXXAB Campus rules. No page code here, so the server can run the same checks again when /api/campus exists.

export const DEALS: Record<string, string> = { intl: 'Student applying from abroad', home: 'Student already living there', transfer: 'Student moving from another college there', online: 'Online or distance degree', coach: 'Coaching or tutoring', school: 'School admission (under 18)' };
const S: Record<string, string> = {
  au: 'https://www.studyaustralia.gov.au/en/Agent-Hub/agent-news-index/new-rules-on-agent-commissions-for-onshore-student-transfers',
  us: 'https://www.thompsoncoburn.com/insights/third‑party-recruiters-and-the-incentive-compensation-ban-a-cautionary-tale-for-institutions/',
  gb: 'https://doyleclayton.co.uk/recruitment-agents-new-responsibilities-for-student-sponsors/',
  ugc: 'https://www.tribuneindia.com/news/jobscareers/ugc-aicte-warn-against-franchise-arrangement-between-colleges-ed-tech-companies-362042/amp',
  ccpa: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2073013',
  dpdp: 'https://bestmediainfo.com/mediainfo/mediainfo-digital/dpdp-rules-targeted-ads-children-under-18-may-2027-brands-12916938',
};
export const SOURCES = S;

export interface FeeRule { ok: 'yes' | 'no' | 'check'; why: string; src: string }
/** May we take a success fee? 'yes' (with a condition), 'no', or 'check' (a lawyer has not cleared it, so it stays off). */
export function successFee(country: string, deal: string): FeeRule {
  const r = (ok: FeeRule['ok'], why: string, src = ''): FeeRule => ({ ok, why, src });
  if (deal === 'school') return r('no', 'SIXXAB rule: no fee tied to a child’s admission. Charge a fixed marketing fee.');
  if (deal === 'coach') return r('no', 'SIXXAB rule: no fee tied to coaching enrolments. Charge a fixed marketing fee.');
  if (country === 'US') return deal === 'intl' ? r('yes', 'US law exempts recruiting foreign students who live abroad and cannot get federal student aid. A written contract is still needed.', S.us) : r('no', 'Colleges in US federal student aid may not pay recruiters per enrolment.', S.us);
  if (country === 'AU') return deal === 'transfer' ? r('no', 'Australian providers may not pay agents for onshore transfers after 31 March 2026.', S.au) : deal === 'intl' ? r('yes', 'Commission is allowed for students recruited from abroad, under a written agent agreement.', S.au) : r('check', 'Not cleared by a lawyer yet.');
  if (country === 'GB') return deal === 'intl' ? r('yes', 'Allowed when the university lists us as its agent. It must report the agent on each student’s CAS and follow the Agent Quality Framework.', S.gb) : r('check', 'Not cleared by a lawyer yet.');
  if (country === 'IN' && deal === 'online') return r('no', 'UGC and AICTE do not allow franchise arrangements for online and distance degrees. Fixed advertising only, after a legal check.', S.ugc);
  return r('check', 'Not cleared by a lawyer yet, so only a fixed fee is allowed.');
}

/** Problems in an education advert. An empty list means nothing was found, not that it is approved. */
export function checkAd(text: string, { kind = '', minors = false }: { kind?: string; minors?: boolean } = {}): [string, string][] {
  const t = text.toLowerCase(), out: [string, string][] = [], has = (re: RegExp, why: string) => { const m = t.match(re); if (m) out.push([m[0].trim(), why]); };
  has(/\b(guarantee[ds]?|assured|100\s?%|sure[- ]shot|confirmed (admission|visa|job|seat))/, 'No result can be promised: admission, visa, rank, marks or job.');
  has(/\b(no\.? ?1|number one|best (college|school|university|coaching|institute)|top[- ]ranked|world[- ]class)\b/, 'Name the ranking body, year and position, or remove it.');
  has(/\b(hurry|last few seats|limited seats|seats filling|only \d+ seats|last chance|today only)\b/, 'False urgency. Give the real closing date instead.');
  has(/\b(topper|rank \d+|air \d+|our students? (scored|got|secured))\b/, 'Needs the student’s written consent, given after the result, plus their name, rank, course and whether they paid.');
  has(/\b(ugc|aicte|naac|cbse|government|govt)[- ]?(approved|recogni[sz]ed|accredited|a\+)/, 'Add the approval number or a link to the regulator’s page.');
  has(/\b(free visa|visa free|easy visa|work permit included)\b/, 'Visa decisions belong to the government.');
  has(/\b(donation|management quota|direct admission|without (entrance|exam))\b/, 'Do not advertise paid routes around admission rules.');
  if (/coach/i.test(kind) && /\b(class [1-9]|grade [1-9]|1[0-5][- ]year)\b/.test(t)) out.push(['Young students', 'India’s coaching guidelines set a minimum age of 16.']);
  if (minors && !/parent/.test(t)) out.push(['Audience', 'Speak to parents. Do not aim adverts at under-18s.']);
  return out;
}

export const LEAD = ['new', 'contacted', 'shortlisted', 'applied', 'offer', 'enrolled', 'lost'];
export const PARTNER = ['found', 'checked', 'contacted', 'meeting', 'agreement', 'partner', 'not now'];

export const AGENTS = [
  ['desk', 'Desk Manager', 'Reads every queue and ranks the day’s work.', 'Write today’s desk plan: the five jobs that move the most students and partners forward, who does each, and what needs the owner.'],
  ['scout', 'Directory Scout', 'Finds institutions worth approaching and checks their details.', 'Write a checklist for confirming an institution before we contact it: recognition, website, admissions contact, fees page, warning signs.'],
  ['partner', 'Partnership Agent', 'Prepares the first message, meeting notes and agreement points.', 'Draft a first message to the admissions head offering a fixed-fee page and campaign, plus one follow-up for a week later.'],
  ['guide', 'Student Guide', 'Turns a request into course, place, budget and start date, then drafts a reply.', 'Draft first replies for a student and for a parent. Ask at most three short questions in each.'],
  ['match', 'Matching Agent', 'Lines up choices that fit, and says why each one does.', 'Explain how to compare three study choices fairly: recognition, total cost, course content, outcomes with sources, distance and support.'],
  ['apply', 'Applications Agent', 'Tracks documents, deadlines and offers.', 'Make a document checklist and a 12-week timeline for a postgraduate application abroad.'],
  ['cost', 'Cost and Scholarship Agent', 'Works out the full cost and finds scholarships to check.', 'Draft a cost sheet for one year of study abroad listing every cost line, and questions to ask about scholarships.'],
  ['studio', 'Campaign Studio', 'Writes adverts, posts, reels and pages.', 'Write a three-post campaign for an open day: one post for parents, one for adult students, one reel script of 30 seconds.'],
  ['market', 'Market Analyst', 'Explains demand, supply and fees, with sources.', 'List the ten facts a college should gather before it enters a new country, and the official type of source for each.'],
  ['comply', 'Compliance Agent', 'Checks country rules, consent, claims and age.', 'Write a one-page rule card for our staff on children’s data, consent and advert claims.'],
  ['money', 'Finance Agent', 'Prepares fees, invoices and refunds for approval.', 'Draft plain-language fee terms for an institution: fixed monthly fee, what is included, cancellation and refunds.'],
  ['learn', 'Learning Agent', 'Compares what people edited or rejected and improves the prompts.', 'Write a weekly review form that turns rejected drafts into better instructions for the other agents.'],
].map(([id, name, job, starter]) => ({ id: id!, name: name!, job: job!, starter: starter! }));

export const HOUSE = `You work for SIXXAB Campus, a worldwide education marketplace. Be brief and specific, in plain English.
You only draft. A person reads, edits and sends. Never claim that something was sent, booked, paid or approved.
Never invent rankings, fees, deadlines, scholarships, student names, testimonials, partnerships or approvals. Where a fact is missing write [CHECK] and say who can confirm it.
Never promise admission, a visa, marks, a job or an investment return. No false urgency.
Write to adults: students of 18 or over, and parents. Do not treat people differently by religion, caste, race, sex, disability or origin.`;

const DAY = 864e5, HOUR = 36e5;
export interface CampusRecord { id: string; t: string; at: number; name: string; stage?: string; want?: string; country?: string; deal?: string; next?: string; todo?: string; billed?: boolean; status?: string; spent?: number; leads?: number; cap?: number }
export interface CampusJob { agent: string; when: 0 | 1 | 2; text: string; id: string }
/** Every job waiting, most urgent first. Rules only: no AI cost and nothing sent. */
export function deskWork(recs: CampusRecord[], now: number): CampusJob[] {
  const jobs: CampusJob[] = [], add = (agent: string, when: CampusJob['when'], text: string, id: string) => jobs.push({ agent, when, text, id }), age = (r: CampusRecord) => now - r.at, today = new Date(now - new Date(now).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const L = recs.filter(r => r.t === 'lead' && r.stage !== 'lost'), P = recs.filter(r => r.t === 'partner'), C = recs.filter(r => r.t === 'camp');
  for (const r of L) {
    if (r.stage === 'new') add('guide', age(r) > HOUR ? 0 : 1, `Reply to ${r.name}: ${r.want}`, r.id);
    else if (r.next && r.next <= today) add(r.stage === 'applied' || r.stage === 'offer' ? 'apply' : 'guide', 1, `${r.name}: ${r.todo || 'follow up'}`, r.id);
    if (r.stage === 'shortlisted' && age(r) > 5 * DAY) add('match', 1, `${r.name} has not chosen from the shortlist. Offer a comparison call`, r.id);
    if (r.stage === 'enrolled' && !r.billed) successFee(r.country ?? '', r.deal ?? '').ok === 'yes' ? add('money', 1, `Prepare the success fee invoice for ${r.name}`, r.id) : add('comply', 2, `No success fee for ${r.name}: ${(DEALS[r.deal ?? ''] ?? 'unknown route').toLowerCase()}. Close the record`, r.id);
  }
  for (const c of C) { if (c.status === 'draft') add('comply', 1, `Check and approve the ${c.name} campaign`, c.id); if (c.status === 'live' && c.leads && (c.spent ?? 0) / c.leads > (c.cap ?? Infinity)) add('studio', 1, `${c.name}: each enquiry costs more than the limit. Change the advert or stop it`, c.id); }
  for (const p of P) { if (p.stage === 'agreement') add('partner', 1, `${p.name}: agreement is waiting for a signature`, p.id); if (p.stage === 'meeting' && p.next && p.next <= today) add('partner', 0, `Meeting with ${p.name} today`, p.id); if (p.stage === 'found') add('scout', 2, `Check ${p.name} before first contact`, p.id); }
  if (!P.length) add('scout', 1, 'Pick ten institutions from the directory to approach', '');
  return jobs.sort((a, b) => a.when - b.when);
}

/** Yearly study plan. `loan` is the share borrowed; the payment assumes repayment starts after the course. */
export function costPlan({ fee, living, years, rise, award, loan, rate, term }: Record<'fee' | 'living' | 'years' | 'rise' | 'award' | 'loan' | 'rate' | 'term', number>) {
  let total = 0; for (let i = 0; i < years; i++) total += (fee + living) * (1 + rise / 100) ** i - award;
  total = Math.max(0, total); const borrowed = total * loan / 100, m = rate / 1200, n = term * 12;
  return { total, borrowed, own: total - borrowed, monthly: !borrowed ? 0 : m ? borrowed * m / (1 - (1 + m) ** -n) : borrowed / n };
}

/** Campus's own launch checks. The forms also need the shared six (core/sector-kit.ts CHECKS), kept in the database. */
export const CAMPUS_GATES: [string, string][] = [
  ['parent', 'There is a way to show that a parent sent each request for a person under 18'],
  ['list', 'The current AISHE file has replaced the 2020 college list'],
  ['hosting', 'Paid hosting is on: the free Vercel plan is not for business use'],
];
/** Exactly what people are shown when they agree. Stored with their details. */
export const CAMPUS_CONSENT = 'SIXXAB may contact me about this request and pass it to the institution I named. I can withdraw at any time.';
export const CAMPUS_BUSINESS_CONSENT = 'By sending this you agree that SIXXAB may contact you about it. You can erase your details at any time on My desk.';
export const PARTNER_KINDS = ['University or college', 'School', 'Coaching or tutoring', 'Online course or skills', 'Study consultant', 'Student housing or service'];
/** One spelling for a name, so "Sample University" and "The Sample University" match. */
export const nameKey = (v: string): string => v.toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\d ]/gu, ' ').replace(/\bthe\b/g, ' ').replace(/\s+/g, ' ').trim();
