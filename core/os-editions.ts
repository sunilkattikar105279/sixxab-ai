// Industry editions (like GoHighLevel snapshots): one click sets a business up for its trade: the front desk's
// questions and emergencies, a starter website page, the review request, what each pipeline stage means, the agents
// to switch on and the numbers to watch: HVAC, dental/clinic, real estate, D2C brand and IT services. Applying an edition only writes
// settings and drafts; nothing is sent or published.
// Healthcare editions keep to business and scheduling data only: no symptoms, treatments or records.
import { OsError } from './os-errors.js';
import { newId, type Store } from './store.js';
import type { AuditEvent } from './types.js';
import type { Section } from './os-pages.js';
import { slugify } from './os-pages.js';
import { loadFrontDesk, saveFrontDesk } from './frontdesk.js';
import type { DealStage } from './crm.js';

export interface Edition {
  id: 'hvac' | 'dental' | 'realestate' | 'd2c' | 'itservices';
  name: string; trade: string; healthcare: boolean;
  /** The front desk vertical in core/frontdesk.ts. */
  vertical: string;
  stages: Record<DealStage, string>;
  agents: { id: string; does: string }[];
  kpis: { name: string; target: string }[];
  scripts: { name: string; text: string }[];
  reviewAsk: string;
  page: (business: string, city: string) => { title: string; description: string; sections: Section[] };
}

const s = (kind: Section['kind'], heading: string, body: string, items: [string, string][] = []): Section => ({ kind, heading, body, items: items.map(([title, text]) => ({ title, text })) });

export const EDITIONS: Edition[] = [
  {
    id: 'hvac', name: 'HVAC and plumbing', trade: 'Heating, cooling and plumbing contractors', healthcare: false, vertical: 'hvac',
    stages: { lead: 'New call, form or chat', contacted: 'Called back and qualified', qualified: 'Visit or estimate booked', proposal: 'Estimate sent', won: 'Job sold and scheduled', lost: 'Went elsewhere or no answer' },
    agents: [
      { id: 'front-desk', does: 'Answers calls and chats 24/7, takes the job details and handles emergencies safely' },
      { id: 'speed-to-lead', does: 'Calls or texts every new lead back within a minute' },
      { id: 'proposal-writer', does: 'Drafts good-better-best estimates from the visit notes' },
      { id: 'comment-responder', does: 'Drafts review replies and review requests after each job' },
    ],
    kpis: [{ name: 'Calls answered', target: '95% or more' }, { name: 'Lead to booked visit', target: '50% or more' }, { name: 'Estimate to sold job', target: '40% or more' }, { name: 'New reviews a month', target: '10 or more' }, { name: 'Maintenance plan members', target: 'Grow every month' }],
    scripts: [
      { name: 'Missed-call text-back', text: 'Sorry we missed your call! This is {business}. Is this about a repair, an install or maintenance? Reply here or book a time: {booking}' },
      { name: 'Estimate follow-up (day 2)', text: 'Hi {first}, checking in on the estimate for your {system}. Happy to answer questions or lock in a date this week.' },
      { name: 'Seasonal tune-up', text: 'Hi {first}, it\'s time for your {season} tune-up. Want us to book you in? {booking}' },
    ],
    reviewAsk: 'Hi {first}, thanks for choosing {business} today. If our technician did a great job, would you leave a quick review? {link}',
    page: (b, city) => ({
      title: `${b}: heating, cooling and plumbing${city ? ` in ${city}` : ''}`.slice(0, 80),
      description: `Fast, honest HVAC and plumbing service${city ? ` in ${city}` : ''}. Repairs, installs and maintenance. Book online in a minute.`.slice(0, 160),
      sections: [
        s('hero', `Heating, cooling and plumbing${city ? ` in ${city}` : ''}, fixed right`, `${b} answers day and night. Tell us what's wrong and we'll get a technician to you.`),
        s('services', 'What we do', '', [['AC repair and install', 'Cooling problems diagnosed and fixed, and new systems sized for your home.'], ['Heating and furnaces', 'Furnace and heat pump repairs, replacements and safety checks.'], ['Plumbing', 'Leaks, water heaters, drains and fixtures.'], ['Maintenance plans', 'Seasonal tune-ups that keep systems running and catch problems early.']]),
        s('reviews', 'What customers say', ''),
        s('faq', 'Questions', '', [['Do you handle emergencies?', 'Yes. Call [PHONE] any time; if you smell gas, leave the building first and call 911 and your gas company from outside.'], ['What areas do you serve?', '[SERVICE AREA]'], ['How soon can you come?', 'Often the same or next day. Book online to see open times.']]),
        s('cta', 'Need help now?', 'Book a time online or send us a message. We\'ll confirm right away.'),
      ],
    }),
  },
  {
    id: 'dental', name: 'Dental practice and clinic', trade: 'Dental practices and outpatient clinics', healthcare: true, vertical: 'dental',
    stages: { lead: 'New enquiry', contacted: 'Called back', qualified: 'Appointment requested', proposal: 'Appointment offered', won: 'Appointment kept', lost: 'Did not book' },
    agents: [
      { id: 'front-desk', does: 'Answers calls and chats, takes new or existing patient, visit type and preferred time only' },
      { id: 'speed-to-lead', does: 'Calls or texts new enquiries back within a minute to offer a time' },
      { id: 'comment-responder', does: 'Drafts review replies that never confirm anyone is a patient' },
    ],
    kpis: [{ name: 'Calls answered', target: '95% or more' }, { name: 'Enquiry to booked', target: '60% or more' }, { name: 'Show rate', target: '90% or more' }, { name: 'New patients a month', target: 'Grow every month' }, { name: 'New reviews a month', target: '10 or more' }],
    scripts: [
      { name: 'Missed-call text-back', text: 'Sorry we missed your call! This is {business}. To book a visit, reply here or pick a time: {booking}. Please don\'t share health details by text.' },
      { name: 'Reminder (day before)', text: 'Hi {first}, a reminder of your visit at {business} tomorrow at {time}. Reply C to confirm or R to reschedule.' },
      { name: 'Recall', text: 'Hi {first}, it may be time for your next check-up at {business}. Book a time that suits you: {booking}' },
    ],
    reviewAsk: 'Hi {first}, thank you for choosing {business}. If you were happy with our service, a quick review helps others find us: {link}',
    page: (b, city) => ({
      title: `${b}${city ? `: dentist in ${city}` : ''}`.slice(0, 80),
      description: `Friendly dental care${city ? ` in ${city}` : ''}. New patients welcome. Book online to pick a time.`.slice(0, 160),
      sections: [
        s('hero', `Dental care${city ? ` in ${city}` : ''} that fits your day`, `${b} welcomes new patients. Pick a time online or send a message and our team will help.`),
        s('services', 'Visits we offer', '', [['Check-ups and cleaning', 'Routine visits for the whole family.'], ['Consultations', 'Talk through options with the dentist.'], ['Cosmetic dentistry', 'Whitening and smile options.'], ['Urgent appointments', 'Same-day times when we can.']]),
        s('reviews', 'What patients say', ''),
        s('faq', 'Questions', '', [['Do you take new patients?', 'Yes. Book online or send us a message.'], ['Which insurance do you accept?', '[INSURANCE LIST]'], ['What if it is an emergency?', 'For severe swelling, trouble breathing or swallowing, or heavy bleeding, call 911 now.']]),
        s('cta', 'Book your visit', 'Choose a time online or send us a message. We\'ll confirm right away.'),
      ],
    }),
  },
  {
    id: 'realestate', name: 'Real estate agents and brokers', trade: 'Agents, brokers and property managers', healthcare: false, vertical: 'other',
    stages: { lead: 'New buyer, seller or renter enquiry', contacted: 'Called back and qualified', qualified: 'Viewing or valuation booked', proposal: 'Offer or listing agreement out', won: 'Deal closed or listing signed', lost: 'Went elsewhere or not ready' },
    agents: [
      { id: 'front-desk', does: 'Answers enquiries day and night: buying, selling or renting, area, budget and timing' },
      { id: 'speed-to-lead', does: 'Calls or texts every portal and website lead back within a minute' },
      { id: 'proposal-writer', does: 'Drafts listing presentations and offer summaries from your notes' },
      { id: 'comment-responder', does: 'Drafts review replies and asks happy clients for reviews after closing' },
    ],
    kpis: [{ name: 'Calls answered', target: '95% or more' }, { name: 'Lead to booked viewing', target: '30% or more' }, { name: 'Viewings to offers', target: '20% or more' }, { name: 'New reviews a month', target: '5 or more' }],
    scripts: [
      { name: 'Missed-call text-back', text: 'Sorry we missed your call! This is {business}. Are you looking to buy, sell or rent? Reply here or book a time: {booking}' },
      { name: 'New listing alert', text: 'Hi {first}, a new home that matches what you asked for just came up in {area}. Want a viewing this week? {booking}' },
      { name: 'After-viewing follow-up', text: 'Hi {first}, thanks for viewing today. Any questions, or shall we talk about next steps?' },
    ],
    reviewAsk: 'Hi {first}, it was a pleasure helping you with your move. Would you leave {business} a quick review? {link}',
    page: (b, city) => ({
      title: `${b}: real estate${city ? ` in ${city}` : ''}`.slice(0, 80),
      description: `Buy, sell or rent${city ? ` in ${city}` : ''} with ${b}. Book a viewing or a free home valuation online.`.slice(0, 160),
      sections: [
        s('hero', `Buy, sell or rent${city ? ` in ${city}` : ''} with a team that answers`, `${b} replies day and night. Tell us what you're looking for and book a viewing or valuation.`),
        s('services', 'How we help', '', [['Buying', 'Homes that fit your budget and area, with viewings booked around you.'], ['Selling', 'A valuation, a listing plan and regular updates until it sells.'], ['Renting', 'Homes to rent and tenants for landlords.'], ['Property management', '[IF OFFERED]']]),
        s('reviews', 'What clients say', ''),
        s('faq', 'Questions', '', [['Which areas do you cover?', '[AREAS]'], ['Is the valuation free?', '[CHECK]'], ['How fast can I view a home?', 'Often within a day or two. Book online to see open times.']]),
        s('cta', 'Ready to move?', 'Book a viewing or valuation online, or send us a message.'),
      ],
    }),
  },
  {
    id: 'd2c', name: 'D2C brand', trade: 'Online brands selling direct to customers', healthcare: false, vertical: 'other',
    stages: { lead: 'New enquiry or wholesale request', contacted: 'Replied', qualified: 'Sample or order discussed', proposal: 'Quote or order form sent', won: 'Order placed', lost: 'No order' },
    agents: [
      { id: 'front-desk', does: 'Answers order, delivery and product questions on chat, WhatsApp and email' },
      { id: 'comment-responder', does: 'Drafts replies to reviews and comments in your brand voice' },
      { id: 'ads-agent', does: 'Writes ad creatives from your approved brief; you approve every spend' },
      { id: 'proposal-writer', does: 'Drafts wholesale and bulk-order quotes' },
    ],
    kpis: [{ name: 'Chats answered', target: '95% or more' }, { name: 'Enquiry to order', target: '20% or more' }, { name: 'Repeat customers', target: 'Grow every month' }, { name: 'New reviews a month', target: '20 or more' }],
    scripts: [
      { name: 'Order question reply', text: 'Hi {first}, thanks for asking! Your order {order} is {status}. Anything else I can help with?' },
      { name: 'Review request', text: 'Hi {first}, hope you love your {product}. Would you leave a quick review? {link}' },
      { name: 'Win-back', text: 'Hi {first}, it has been a while! Here is what is new at {business}: {link}' },
    ],
    reviewAsk: 'Hi {first}, thanks for ordering from {business}. If you love it, would you leave a quick review? {link}',
    page: (b) => ({
      title: `${b}: shop direct`.slice(0, 80),
      description: `Shop ${b} direct. Questions about an order? Chat with us any time.`.slice(0, 160),
      sections: [
        s('hero', `${b}, made for you`, 'Order direct and get answers any time on chat, WhatsApp or email.'),
        s('services', 'Our range', '', [['[PRODUCT 1]', '[ONE LINE]'], ['[PRODUCT 2]', '[ONE LINE]'], ['[PRODUCT 3]', '[ONE LINE]'], ['Bulk and gifting', 'Ask for a quote for larger orders.']]),
        s('reviews', 'What customers say', ''),
        s('faq', 'Questions', '', [['How long does delivery take?', '[DELIVERY TIMES]'], ['What is your return policy?', '[RETURNS]'], ['Do you ship outside the country?', '[CHECK]']]),
        s('cta', 'Questions before you buy?', 'Send us a message and we will reply quickly.'),
      ],
    }),
  },
  {
    id: 'itservices', name: 'IT services and software firm', trade: 'IT services, MSPs and software studios', healthcare: false, vertical: 'agency',
    stages: { lead: 'New enquiry or RFP', contacted: 'Discovery call booked', qualified: 'Scope agreed', proposal: 'Proposal or SOW sent', won: 'Contract signed', lost: 'Lost or paused' },
    agents: [
      { id: 'speed-to-lead', does: 'Replies to every enquiry within a minute and books a discovery call' },
      { id: 'proposal-writer', does: 'Drafts proposals and statements of work from discovery notes' },
      { id: 'sales-crm', does: 'Keeps the pipeline current and drafts follow-ups on quiet deals' },
      { id: 'comment-responder', does: 'Asks happy clients for reviews and drafts replies' },
    ],
    kpis: [{ name: 'Enquiries answered', target: '95% or more' }, { name: 'Enquiry to discovery call', target: '40% or more' }, { name: 'Proposal to won', target: '30% or more' }, { name: 'New reviews a month', target: '3 or more' }],
    scripts: [
      { name: 'Enquiry reply', text: 'Hi {first}, thanks for reaching out to {business}. What are you looking to build or fix? Book a 30-minute discovery call here: {booking}' },
      { name: 'Proposal follow-up (day 3)', text: 'Hi {first}, checking in on the proposal. Happy to walk through scope or timing on a quick call.' },
      { name: 'Case study share', text: 'Hi {first}, here is how we helped a team like yours: {link}' },
    ],
    reviewAsk: 'Hi {first}, thanks for working with {business}. Would you share a short review of the project? {link}',
    page: (b, city) => ({
      title: `${b}: IT services and software`.slice(0, 80),
      description: `${b} builds, runs and secures technology for growing businesses${city ? ` in ${city}` : ''}. Book a discovery call.`.slice(0, 160),
      sections: [
        s('hero', 'Technology that works, from a team that answers', `${b} builds, runs and secures the systems your business depends on. Book a 30-minute discovery call.`),
        s('services', 'What we do', '', [['Software development', 'Web, mobile and internal tools built to your scope.'], ['Cloud and infrastructure', 'Migration, hosting and cost control.'], ['Managed IT and security', 'Monitoring, backups, access and support.'], ['AI and automation', 'Agents and workflows that take routine work off your team.']]),
        s('reviews', 'What clients say', ''),
        s('faq', 'Questions', '', [['How do projects start?', 'With a discovery call, then a written scope and quote.'], ['Do you offer support after launch?', '[CHECK]'], ['Which industries do you work with?', '[INDUSTRIES]']]),
        s('cta', 'Let\'s talk about your project', 'Book a discovery call or send us a message.'),
      ],
    }),
  },
];

export const editionById = (id: string) => EDITIONS.find((e) => e.id === id);

export const EDITION_EVENTS = ['os.edition'];

export async function appliedEditions(store: Store, orgId: string): Promise<string[]> {
  return [...new Set((await store.listAuditByActions(orgId, EDITION_EVENTS)).map((e) => String(e.detail.edition)))];
}

export interface ApplyResult { edition: string; frontDesk: boolean; pageDraft: { title: string; slug: string; description: string; sections: Section[] } }

/** Applies an edition: front desk vertical and the trade's review request, and returns the page draft to save. */
export async function applyEdition(store: Store, orgId: string, id: string, business: string, city: string, by: string, maxEditions: number): Promise<ApplyResult> {
  const ed = editionById(id);
  if (!ed) throw new OsError('Pick an industry edition');
  const applied = await appliedEditions(store, orgId);
  if (!applied.includes(id) && applied.length >= maxEditions) throw new OsError(maxEditions ? `Your plan includes ${maxEditions} edition${maxEditions === 1 ? '' : 's'}. Upgrade for more.` : 'Editions come with AI Employee and above. Start a free 14-day trial to use one.');
  const fd = await loadFrontDesk(store, orgId);
  await saveFrontDesk(store, orgId, { ...fd.settings, vertical: ed.vertical }, by);
  const ev: AuditEvent = { id: newId(), orgId, at: new Date().toISOString(), actor: by, action: 'os.edition', taskId: null, detail: { edition: ed.id, reviewAsk: ed.reviewAsk, summary: `${ed.name} edition applied` } };
  await store.audit(ev);
  const p = ed.page(business, city);
  return { edition: ed.id, frontDesk: true, pageDraft: { ...p, slug: slugify(`${business} ${city}`).slice(0, 40) || `${ed.id}-${orgId.slice(0, 6)}` } };
}
