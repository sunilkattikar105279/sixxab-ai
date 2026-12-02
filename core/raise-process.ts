// The end-to-end raise process, as two flows: how a founder runs a raise on SIXXAB (the flow SIXXAB follows too) and
// how SIXXAB supports a partner's raise. Content only; the fundraising page and the workspace both read it. The
// founder flow maps onto the Raise workspace steps in core/raise-steps.ts so the page and the product say the same thing.

export type Lane = 'Founder' | 'Partner' | 'SIXXAB agents' | 'SIXXAB CxO' | 'Lawyer' | 'Investors';

export interface ProcessStep {
  id: string;
  title: string;
  lanes: Lane[];
  does: string[];
  output: string;
  /** Raise workspace steps (core/raise-steps.ts ids) that carry this stage. */
  workspace?: string[];
}

export const FOUNDER_FLOW: ProcessStep[] = [
  {
    id: 'ready', title: 'Get ready', lanes: ['Founder', 'SIXXAB agents', 'Lawyer'], workspace: ['model', 'entity', 'terms'],
    does: [
      'Clean company and cap table: US investors usually expect a Delaware C-corp; an Indian company follows a different route.',
      'IP assigned to the company, founder shares vesting, option pool decided.',
      'An 18-month financial model: burn, runway, and what the money buys.',
      'Decide how much to raise, on which instrument (priced round or SAFE), and how (private 506(b) or public 506(c) in the US).',
    ],
    output: 'Readiness checklist done and a round plan the founder signs off',
  },
  {
    id: 'materials', title: 'Build the materials', lanes: ['Founder', 'SIXXAB agents'], workspace: ['deck', 'dataroom'],
    does: [
      'A 10 to 12 slide deck: problem, solution, traction, market, model, team, the ask and use of funds.',
      'A one-page brief that a contact can forward.',
      'A data room: corporate, financial, product, customers and team documents in one folder.',
    ],
    output: 'Deck, one-pager, financial model and data room',
  },
  {
    id: 'targets', title: 'Build and qualify the target list', lanes: ['Founder', 'SIXXAB agents'], workspace: ['list'],
    does: [
      'Start with people the founder already knows, then add funds from the SIXXAB fund list.',
      'Qualify each one: stage, sector, check size, region, whether they lead rounds, competing portfolio companies, and whether they are investing now.',
      'Rank them into first, second and third waves, and record each in the investor pipeline.',
    ],
    output: 'A ranked investor pipeline with a reason for each name',
  },
  {
    id: 'outreach', title: 'Warm intros and outreach', lanes: ['Founder', 'SIXXAB agents', 'Investors'], workspace: ['outreach'],
    does: [
      'Ask for introductions from founders the investor backed, co-investors and advisors.',
      'Agents draft a short, forwardable intro email per investor; the founder approves every one before it goes.',
      'In a private US round (Rule 506(b)), contact only people you know or were introduced to, and don’t advertise the raise.',
    ],
    output: 'First meetings booked',
  },
  {
    id: 'meetings', title: 'Meetings', lanes: ['Founder', 'SIXXAB agents', 'Investors'], workspace: ['meetings'],
    does: [
      'First call, partner meeting, follow-ups. Agents prepare a brief for each meeting.',
      'Send what was asked for within a day, and update the pipeline after every meeting.',
      'Keep meetings close together so interest builds at the same time.',
    ],
    output: 'Interested investors moving into diligence',
  },
  {
    id: 'term-sheet', title: 'Term sheet', lanes: ['Founder', 'SIXXAB agents', 'Lawyer', 'Investors'], workspace: ['terms'],
    does: [
      'Compare offers on valuation, amount, instrument, board seats, pro-rata rights, liquidation preference and option pool.',
      'The CFO agent models dilution for each offer; the founder’s lawyer advises and negotiates.',
      'Sign the term sheet with a lead investor. It is usually non-binding apart from confidentiality and exclusivity.',
    ],
    output: 'A signed term sheet with a lead investor',
  },
  {
    id: 'diligence', title: 'Diligence', lanes: ['Founder', 'SIXXAB agents', 'Lawyer', 'Investors'], workspace: ['dataroom', 'meetings'],
    does: [
      'Answer questions from the data room, set up customer and reference calls, and support the legal review.',
      'Keep follow-on investors moving so the round fills.',
    ],
    output: 'Diligence complete and the round filled',
  },
  {
    id: 'close', title: 'Close', lanes: ['Founder', 'Lawyer', 'Investors'], workspace: ['close'],
    does: [
      'Final documents, signatures, and wire instructions confirmed by phone before any money moves.',
      'Money received, shares issued, cap table updated.',
      'Filings confirmed by the lawyer, such as US Form D within 15 days of the first sale and state notices.',
    ],
    output: 'Money in the bank and a clean cap table',
  },
  {
    id: 'after', title: 'After the close', lanes: ['Founder', 'SIXXAB agents', 'Investors'], workspace: ['updates'],
    does: [
      'Thank everyone, including the funds that passed.',
      'Send a monthly investor update: highlights, numbers, lowlights and three specific asks.',
    ],
    output: 'Investors who help now and come back for the next round',
  },
];

export const PARTNER_FLOW: ProcessStep[] = [
  {
    id: 'p-workspace', title: 'Open Fundraising in your business', lanes: ['Partner'],
    does: ['Certified partners with an approved business on sixxab.ai open the Fundraising tab in that business. The same agents and the same steps are there.'],
    output: 'Your raise set up in your own workspace',
  },
  {
    id: 'p-review', title: 'Readiness review', lanes: ['Partner', 'SIXXAB CxO'],
    does: ['A SIXXAB CxO with finance experience reviews your company, cap table, numbers and story, then gives a clear “go” or “not yet” with a fix list.'],
    output: 'A go, or a short list of what to fix first',
  },
  {
    id: 'p-materials', title: 'Materials built with agents, reviewed by SIXXAB', lanes: ['Partner', 'SIXXAB agents', 'SIXXAB CxO'],
    does: ['Your agents draft the deck, model and data room in your workspace. A SIXXAB CxO reviews them and marks the gaps before any investor sees them.'],
    output: 'Investor-ready deck, model and data room',
  },
  {
    id: 'p-targets', title: 'Target list', lanes: ['Partner', 'SIXXAB agents', 'SIXXAB CxO'],
    does: ['Start from your own network and the SIXXAB fund list. SIXXAB helps you qualify each fund and flags the ones to check first.'],
    output: 'A qualified, ranked list in your pipeline',
  },
  {
    id: 'p-practice', title: 'Pitch practice', lanes: ['Partner', 'SIXXAB CxO'],
    does: ['A mock pitch with a SIXXAB pod, with the questions investors really ask. Your deck and answers improve before the first real meeting.'],
    output: 'A tested pitch and a list of hard questions answered',
  },
  {
    id: 'p-intros', title: 'Introductions', lanes: ['Partner', 'SIXXAB CxO', 'Investors'],
    does: ['You lead your own outreach. A SIXXAB person introduces you only to investors they personally know, and only after the investor agrees to the introduction.'],
    output: 'Warm meetings with investors who said yes to meeting you',
  },
  {
    id: 'p-terms', title: 'Term sheet review', lanes: ['Partner', 'SIXXAB CxO', 'Lawyer'],
    does: ['A SIXXAB CxO walks you through the terms and the dilution. Your own lawyer advises and negotiates for you.'],
    output: 'A term sheet you understand before you sign',
  },
  {
    id: 'p-close', title: 'Diligence and close', lanes: ['Partner', 'SIXXAB agents', 'Lawyer', 'Investors'],
    does: ['SIXXAB helps keep the data room complete and answers organised. You sign; your lawyer runs the closing and the filings.'],
    output: 'Round closed, money in your company’s bank',
  },
  {
    id: 'p-after', title: 'After the close', lanes: ['Partner', 'SIXXAB agents', 'SIXXAB CxO'],
    does: ['Monthly investor updates from your workspace, and SIXXAB stays on as an advisor if you want it to.'],
    output: 'Investors kept close for the next round',
  },
];

/** How SIXXAB works with partners on a raise. Shown with the partner flow. */
export const PARTNER_PRINCIPLES: string[] = [
  'You stay in charge: you decide, sign, and own every investor relationship.',
  'Every investor email waits for your approval before it goes.',
  'Introductions only where a SIXXAB person truly knows the investor, and only with the investor’s yes.',
  'SIXXAB is not a broker-dealer or funding portal: it doesn’t sell securities, hold investor money or take a fee tied to the amount you raise.',
];

export const LANE_KEY: Record<Lane, string> = {
  Founder: 'founder', Partner: 'partner', 'SIXXAB agents': 'agents', 'SIXXAB CxO': 'cxo', Lawyer: 'lawyer', Investors: 'investors',
};
