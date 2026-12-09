// SIXXAB Fractional CxO Academy: the training that takes a senior leader from "new to fractional work" to running 3 to 5
// clients. 25 core modules over six phases named for the SIXXAB stages, four skill tracks (soft, hard, tech, AI), and a
// track for each fractional role: a full course mapped to the seat's responsibilities and the six phases where one is
// written (core/role-courses.ts), and a short three-module track for the others. Every module has three short lessons with step-by-step guides, an
// assignment the Head of Coaching reviews, and a quiz. Progress is an append-only audit event in the network home org.
//
// What runs by itself and what waits for a person:
// - A member marks lessons done and takes quizzes; the quiz is scored here.
// - Assignments wait for the Head of Coaching, who approves them or returns them with notes.
// - Certification and role badges stay a person's call (the existing member_status and practice badge actions); the
//   Academy only shows who is ready for which level.
// - Lesson videos: the 25 core modules start with the clone-hosted videos in academyVideos.ts; the Head of
//   Coaching can replace or remove any of them. Nothing here generates video or spends credits.
import { DEFAULT_VIDEOS } from './academyVideos.js';
import { NetworkError, loadNetwork, type Certification } from './network.js';
import { FRACTIONAL_ROLES, PRACTICE_PHASES, type FractionalRole } from './practice.js';
import { ROLE_COURSES, courseFor, courseOverview, type CourseModule } from './role-courses.js';
import { newId, nowIso, type Store } from './store.js';
import type { AuditEvent } from './types.js';

export const TRACKS = ['soft', 'hard', 'tech', 'ai', 'role'] as const;
export type Track = (typeof TRACKS)[number];
export const TRACK_LABEL: Record<Track, string> = { soft: 'Soft skills', hard: 'Hard skills', tech: 'Tech skills', ai: 'AI skills', role: 'Role track' };

export interface Lesson { id: string; title: string; minutes: number; steps: string[]; exercise: string; ideas?: string[] }
export interface QuizQuestion { q: string; options: string[]; answer: number }
export interface Module {
  id: string; n: number; phase: string; track: Track; role?: string; title: string; outcome: string;
  lessons: Lesson[]; assignment: string; quiz: QuizQuestion[];
  /** Role courses only: the seat responsibilities the module teaches, what the Head of Coaching checks, and the capstone. */
  responsibilities?: string[]; rubric?: string[]; capstone?: boolean;
}

export const QUIZ_PASS = 0.67;
export const ACADEMY_EVENTS = ['network.academy_lesson', 'network.academy_quiz', 'network.academy_assignment', 'network.academy_review', 'network.academy_video'];

type Raw = [title: string, minutes: number, steps: string[], exercise: string];
let counter = 0;
function mod(phase: string, track: Track, id: string, title: string, outcome: string, lessons: Raw[], assignment: string, quiz: QuizQuestion[], role?: string): Module {
  counter += 1;
  return {
    id, n: counter, phase, track, role, title, outcome, assignment, quiz,
    lessons: lessons.map(([t, minutes, steps, exercise], i) => ({ id: `${id}-l${i + 1}`, title: t, minutes, steps, exercise })),
  };
}
const q = (question: string, options: string[], answer: number): QuizQuestion => ({ q: question, options, answer });

// ---------- The 25 core modules ----------

export const CORE_MODULES: Module[] = [
  // Phase 1: Startup — understand fractional work
  mod('startup', 'hard', 'fractional-model', 'The fractional CxO model', 'Explain what a fractional executive does, for whom, and how it is paid.', [
    ['What fractional work is (and is not)', 10, ['Compare fractional, interim, consulting and full-time roles', 'List the five SIXXAB engagement models and their time', 'Note why SMEs buy fractional leaders: senior skill without a full-time salary'], 'Write two sentences on which model fits you best and why.'],
    ['The economics of a practice', 12, ['Read the SIXXAB guide fees for each model', 'Work out take-home after the SIXXAB share for each source of client', 'Run the 3 to 5 client goal math with your own planned fee'], 'Fill in your planned fee and goal on the Practice tab.'],
    ['How SIXXAB finds and matches clients', 9, ['See how CRM deals and consulting leads become seats', 'Learn how ranking works: badge, seat, certification, capacity', 'Read the non-solicit rule and what it protects'], 'List three industries where you would rank first and why.'],
  ], 'Write a one-page "my fractional practice" summary: seat, models, niche, goal.', [
    q('Which model is about one day a week?', ['Advisory', 'Fractional', 'Interim'], 1),
    q('When you bring the client yourself, SIXXAB keeps', ['25%', '20%', '15%'], 2),
    q('A fractional CxO aims to carry how many clients at once?', ['1 to 2', '3 to 5', '8 to 10'], 1),
  ]),
  mod('startup', 'soft', 'executive-story', 'Your executive story and niche', 'Tell a clear story of the problems you solve and for whom.', [
    ['Mine your career for proof', 12, ['List your five biggest results with numbers', 'Note the situation, what you did and the outcome for each', 'Group them by the kind of problem they solve'], 'Write your top three proof stories in three lines each.'],
    ['Pick a niche you can win', 10, ['Cross your proof stories with industries and company sizes', 'Choose one primary niche and one backup', 'Check that buyers in the niche can pay the guide fee'], 'Write your niche in one sentence: I help [who] to [result].'],
    ['The 60-second introduction', 8, ['Open with the problem your buyer feels', 'Give one proof story', 'Close with how a fractional engagement starts'], 'Record yourself giving the introduction and listen back.'],
  ], 'Submit your niche sentence, three proof stories and 60-second introduction script.', [
    q('A strong niche sentence names', ['Your job titles', 'Who you help and the result', 'Every industry you know'], 1),
    q('Proof stories work best with', ['Numbers and outcomes', 'Lists of tools', 'Company logos only'], 0),
    q('The introduction should open with', ['Your CV', 'The buyer\'s problem', 'Your fee'], 1),
  ]),
  mod('startup', 'tech', 'platform-workspace', 'The SIXXAB platform and your workspace', 'Use the cxo.sixxab.com portal, the CRM view and your agent with confidence.', [
    ['Tour of the portal', 8, ['Open Offers, Leads, Work, Practice and Academy', 'Set your profile, hours and availability', 'Turn on the notifications you want'], 'Update your profile and availability.'],
    ['Working with offers and leads', 10, ['Read an offer: seat, model, fee and months', 'Accept or decline with a note', 'See how an accepted offer becomes a practice client'], 'Write the note you would send when declining a poor-fit offer.'],
    ['Notes, drafts and audit trail', 8, ['Keep client notes on each practice client', 'Save agent outputs as drafts', 'Know that every action is logged'], 'Write your first practice note.'],
  ], 'Submit a screenshot description or short note confirming your profile, availability and first note are set.', [
    q('Where do accepted fractional clients appear?', ['Scores tab', 'Practice tab', 'Money tab only'], 1),
    q('Agent outputs are saved as', ['Drafts you edit', 'Emails sent to clients', 'Public posts'], 0),
    q('Is every action in the portal logged?', ['Yes', 'No', 'Only payments'], 0),
  ]),
  mod('startup', 'ai', 'ai-fluency', 'AI fluency for executives', 'Understand what today\'s AI can and cannot do for a leadership role.', [
    ['How large language models work, in plain words', 12, ['Learn what a model predicts and why it can be wrong', 'See the difference between chat, agents and automations', 'Know the limits: no live facts without tools, made-up details'], 'List three tasks in your seat AI can help with and one it must not do alone.'],
    ['Prompting like an executive', 10, ['Give context, the goal, the format and the constraints', 'Ask for options and trade-offs, not one answer', 'Check facts and numbers before using them'], 'Rewrite a vague prompt into a strong one for your seat.'],
    ['Safe use of client data', 9, ['Share only what a task needs', 'Never paste passwords, keys or personal data', 'Keep client notes inside the client record'], 'Write your personal AI data rules in five bullets.'],
  ], 'Submit your five AI data rules and one strong prompt you will reuse with clients.', [
    q('AI output with numbers should be', ['Used as is', 'Checked before use', 'Ignored'], 1),
    q('A strong prompt includes', ['Only the question', 'Context, goal, format and limits', 'As few words as possible'], 1),
    q('Client passwords in a prompt are', ['Fine if encrypted', 'Never acceptable', 'Fine for admins'], 1),
  ]),

  // Phase 2: Struggle — build the practice
  mod('struggle', 'hard', 'offer-pricing', 'Offer design and pricing', 'Package your seat into clear offers with prices you can defend.', [
    ['Design three offers', 12, ['Create an entry offer (diagnostic or sprint)', 'Create a core retainer (fractional)', 'Create a premium offer (embedded or interim)'], 'Draft your three offers with scope and time.'],
    ['Price on value, sanity-check on time', 10, ['Estimate the value of the problem to the client', 'Check the SIXXAB guide range for the model', 'Set a floor: your take-home per hour'], 'Price your three offers and show the floor check.'],
    ['Terms that protect both sides', 9, ['Minimum term and notice period', 'What is in and out of scope', 'How extra work is priced'], 'Write the scope and terms lines for your core retainer.'],
  ], 'Submit your three priced offers with scope, terms and the value logic.', [
    q('An entry offer is usually a', ['Diagnostic or sprint', '24-month retainer', 'Free call series'], 0),
    q('Price is best anchored on', ['Your old salary', 'The value of the client\'s problem', 'Competitors\' cheapest price'], 1),
    q('Scope lines help to', ['Avoid unpaid extra work', 'Make proposals longer', 'Skip terms'], 0),
  ]),
  mod('struggle', 'soft', 'personal-brand', 'Personal brand and LinkedIn', 'Become findable and credible to your niche.', [
    ['Your LinkedIn profile as a sales page', 12, ['Headline: who you help and the result', 'About: problem, proof, how to start', 'Featured: one case and one offer'], 'Rewrite your headline and About section.'],
    ['A simple content rhythm', 10, ['Pick two topics your buyers care about', 'Post one insight and one story a week', 'Reply to buyers\' posts with real insight'], 'Draft your first two posts (you publish them yourself).'],
    ['Warm network activation', 9, ['List 50 people who know your work', 'Send a short personal note about your new practice', 'Ask for introductions, not jobs'], 'Write the note you will send your warm network.'],
  ], 'Submit your new headline, About section, two draft posts and warm-network note.', [
    q('A LinkedIn headline should say', ['Open to work', 'Who you help and the result', 'Your last employer'], 1),
    q('A sustainable rhythm is', ['Ten posts a day', 'Two posts a week', 'One post a year'], 1),
    q('In warm outreach ask for', ['A job', 'Introductions', 'A discount'], 1),
  ]),
  mod('struggle', 'tech', 'practice-ops', 'Practice operations: CRM, calendar and contracts', 'Run your practice like a small, well-run business.', [
    ['Your pipeline in the CRM', 10, ['Log every conversation as a deal', 'Use stages: lead, qualified, proposal, won', 'Set a next step on every deal'], 'Add five real prospects with next steps.'],
    ['Calendar and capacity', 9, ['Block client days by model', 'Keep time for sales and learning', 'Never sell more than 5 clients'], 'Draw your ideal week with client blocks.'],
    ['Contracts and invoicing basics', 10, ['Use the SIXXAB proposal and signature flow', 'Understand milestones and retainers', 'Know that payouts wait for approval'], 'Walk through a sample proposal in the Work tab.'],
  ], 'Submit your ideal week and pipeline snapshot (number of deals by stage).', [
    q('Every deal should have', ['A next step', 'A discount', 'A logo'], 0),
    q('The most clients to carry at once is', ['3', '5', '10'], 1),
    q('Payouts are released', ['Automatically', 'After a person approves', 'By the client'], 1),
  ]),
  mod('struggle', 'ai', 'agent-setup', 'Set up your personal CxO agent', 'Configure your agent so it drafts work in your voice and for your seat.', [
    ['What your agent can do', 9, ['Diagnostic, strategy, 30/60/90 roadmap, board update, Q&A', 'Everything is a draft you edit', 'Nothing goes to a client by itself'], 'List the three outputs you will use most.'],
    ['Feeding it good context', 10, ['Write a short practice plan the agent reads', 'Keep client notes current: goals, numbers, people, risks', 'Remove anything a client asked to keep private'], 'Write the client-notes template you will use.'],
    ['Reviewing agent drafts', 9, ['Check facts, numbers and names', 'Cut generic advice, add your judgement', 'Keep a record of what you changed'], 'Generate a roadmap for a sample client and edit it.'],
  ], 'Submit an agent-drafted roadmap for a sample client with your edits explained.', [
    q('Agent outputs go to clients', ['Automatically', 'Only after you edit and send', 'Never'], 1),
    q('Client notes should include', ['Goals, numbers, people and risks', 'Passwords', 'Only the company name'], 0),
    q('Your edits to a draft should', ['Add your judgement and fix facts', 'Only fix typos', 'Be avoided'], 0),
  ]),

  // Phase 3: Scale — win clients
  mod('scale', 'soft', 'discovery-calls', 'Discovery and diagnostic calls', 'Run calls that uncover the real problem and the cost of not solving it.', [
    ['Prepare in 15 minutes', 8, ['Research the company and the buyer', 'Have the agent draft five hypotheses', 'Pick three questions you must answer'], 'Prepare a call sheet for a real prospect.'],
    ['The diagnostic conversation', 14, ['Ask about goals, then gaps, then impact', 'Quantify the cost of the problem', 'Confirm who decides and by when'], 'Role-play a call with the AI coach.'],
    ['Close the call with a next step', 8, ['Summarise what you heard', 'Propose a diagnostic or proposal date', 'Send a short recap the same day'], 'Write the recap email for your role-play.'],
  ], 'Submit a call sheet, role-play notes and recap for one real or practice discovery call.', [
    q('Ask about goals, gaps and', ['Impact', 'Your fee first', 'Their competitors only'], 0),
    q('A good call ends with', ['A next step and date', 'A hard sell', 'No follow-up'], 0),
    q('Quantifying the problem helps', ['Justify the fee', 'Lengthen the call', 'Avoid the decision maker'], 0),
  ]),
  mod('scale', 'hard', 'proposals', 'Proposals and statements of work', 'Write proposals that are easy to say yes to.', [
    ['Proposal structure', 10, ['Situation and goals in the client\'s words', 'Approach, deliverables and time', 'Three options with prices'], 'Outline a proposal for your call.'],
    ['Outcomes and KPIs', 10, ['Pick two to three KPIs the client cares about', 'Set baseline and target', 'Tie milestones to outcomes'], 'Write the KPI table for your proposal.'],
    ['Using the SIXXAB proposal flow', 9, ['Assessment to proposal to signature', 'Retainer and milestone billing', 'Who approves what'], 'Walk a sample proposal through the Work tab.'],
  ], 'Submit a full proposal with three options and a KPI table.', [
    q('Proposals convert better with', ['One take-it-or-leave-it price', 'Three options', 'No price'], 1),
    q('KPIs need', ['Baseline and target', 'Only a name', 'Daily reports'], 0),
    q('The situation section uses', ['The client\'s own words', 'Your CV', 'Industry jargon'], 0),
  ]),
  mod('scale', 'soft', 'objections-closing', 'Objections and closing', 'Handle price, timing and trust objections calmly.', [
    ['The common objections', 10, ['Price, timing, "we can hire full-time", "we tried consultants"', 'Listen, acknowledge, ask a question', 'Answer with proof, not pressure'], 'Write answers to the four common objections.'],
    ['Reduce the risk of saying yes', 9, ['Start with a sprint or diagnostic', 'Offer a 90-day review point', 'Show a similar client\'s result'], 'Design a low-risk first step for your core offer.'],
    ['Ask for the decision', 8, ['Summarise value and options', 'Ask which option fits', 'Agree start date and paperwork'], 'Role-play a close with the AI coach.'],
  ], 'Submit your objection answers and low-risk first step.', [
    q('When you hear an objection, first', ['Discount', 'Listen and ask a question', 'Argue'], 1),
    q('A 90-day review point reduces', ['Risk for the client', 'Your fee', 'Paperwork'], 0),
    q('The close asks', ['Which option fits', 'If they have questions forever', 'For a referral only'], 0),
  ]),
  mod('scale', 'ai', 'ai-diagnostics', 'AI-assisted diagnostics and research', 'Use your agent to do a week of research in an hour, and check it.', [
    ['Research a company fast', 10, ['Feed public facts and your call notes', 'Ask for strengths, gaps and risks', 'Mark every claim you still need to verify'], 'Run a diagnostic draft for a prospect.'],
    ['Benchmarks and options', 10, ['Ask for options with trade-offs', 'Compare to what you know works', 'Drop anything you cannot stand behind'], 'Turn the diagnostic into three options.'],
    ['From diagnostic to proposal', 9, ['Pick the option that fits the client', 'Have the agent draft the proposal sections', 'Edit into your voice'], 'Draft a proposal section with the agent and edit it.'],
  ], 'Submit an agent diagnostic with your verification notes.', [
    q('Agent research claims should be', ['Verified before use', 'Sent straight to clients', 'Hidden'], 0),
    q('Options should come with', ['Trade-offs', 'No costs', 'Guarantees'], 0),
    q('The final voice of a proposal is', ['The agent\'s', 'Yours', 'SIXXAB\'s marketing'], 1),
  ]),

  // Phase 4: Success — deliver value
  mod('success', 'hard', 'first-90-days', 'The first 90 days with a client', 'Run a first 90 days that builds trust and shows results.', [
    ['Days 1 to 30: listen and diagnose', 12, ['Meet every key person', 'Collect the numbers that matter', 'Agree the top three priorities'], 'Draft your 30-day plan for a client.'],
    ['Days 31 to 60: quick wins', 10, ['Deliver two visible wins', 'Set the operating cadence', 'Report progress against KPIs'], 'List two quick wins for your client.'],
    ['Days 61 to 90: the roadmap', 10, ['Agree the 12-month roadmap', 'Hand over owners and dates', 'Hold the 90-day review'], 'Draft the 90-day review agenda.'],
  ], 'Submit a 30/60/90-day plan for a real or practice client.', [
    q('The first 30 days are for', ['Listening and diagnosis', 'Big reorganisations', 'Hiring'], 0),
    q('Quick wins should be', ['Visible', 'Secret', 'Expensive'], 0),
    q('Day 90 ends with', ['A review and roadmap', 'An invoice only', 'A new client'], 0),
  ]),
  mod('success', 'soft', 'board-communication', 'Stakeholder and board communication', 'Keep owners, boards and teams aligned with short, honest updates.', [
    ['Map your stakeholders', 9, ['List decision makers, influencers and doers', 'Note what each wants', 'Set how often you update each'], 'Draw a stakeholder map for a client.'],
    ['The one-page update', 10, ['Progress, KPIs, risks, decisions needed', 'Bad news early, with a plan', 'No jargon'], 'Write a monthly update for a client.'],
    ['Running a board or owner meeting', 10, ['Send the pack two days ahead', 'Spend the time on decisions', 'Record actions and owners'], 'Draft a board agenda.'],
  ], 'Submit a stakeholder map and a one-page monthly update.', [
    q('Bad news should be shared', ['Early, with a plan', 'Never', 'At year end'], 0),
    q('Board time is best spent on', ['Decisions', 'Reading the pack aloud', 'Small talk'], 0),
    q('An update includes risks and', ['Decisions needed', 'Your holiday plans', 'Raw data dumps'], 0),
  ]),
  mod('success', 'tech', 'data-kpis', 'Data, KPIs and dashboards', 'Turn a client\'s data into a short dashboard they actually use.', [
    ['Choosing KPIs', 10, ['Start from the goals', 'Pick leading and lagging measures', 'Keep it under ten'], 'Pick KPIs for a client.'],
    ['Getting the data', 10, ['Find where each number lives', 'Automate what you can, document the rest', 'Check data quality'], 'Write the data source list for your KPIs.'],
    ['The dashboard and the review', 9, ['One page, trends not tables', 'Owner for each number', 'Review in the weekly meeting'], 'Sketch the one-page dashboard.'],
  ], 'Submit a KPI list with data sources and a dashboard sketch.', [
    q('A good dashboard has', ['Fewer than ten KPIs', 'Every number available', 'No owners'], 0),
    q('Leading measures', ['Predict results', 'Only report the past', 'Are optional'], 0),
    q('Each number needs', ['An owner', 'A colour', 'A meeting'], 0),
  ]),
  mod('success', 'ai', 'agents-in-delivery', 'Agents in delivery: roadmaps and reports', 'Use your agent to cut delivery admin and spend the time on judgement.', [
    ['Roadmaps with your agent', 9, ['Feed goals, constraints and KPIs', 'Ask for a 30/60/90 draft', 'Edit owners and dates'], 'Generate and edit a roadmap.'],
    ['Monthly updates with your agent', 9, ['Feed the month\'s numbers and notes', 'Ask for the one-page update', 'Add your judgement and send yourself'], 'Generate and edit a monthly update.'],
    ['Measuring time saved', 8, ['Track hours before and after', 'Reinvest saved time in client value', 'Share the method, not client data'], 'Estimate hours saved this month.'],
  ], 'Submit an agent-drafted update with your edits and hours saved.', [
    q('Who sends the monthly update?', ['The agent', 'You', 'SIXXAB'], 1),
    q('Saved time should go to', ['More client value', 'More clients beyond five', 'Nothing'], 0),
    q('Agent roadmaps need', ['Owners and dates checked', 'No edits', 'Client passwords'], 0),
  ]),

  // Phase 5: Significance — run 3 to 5 clients
  mod('significance', 'hard', 'portfolio', 'Running a portfolio of clients', 'Serve 3 to 5 clients well without burning out.', [
    ['Your operating rhythm', 10, ['Fixed client days', 'One admin block a week', 'Monthly portfolio review'], 'Draw your portfolio week.'],
    ['Priorities across clients', 9, ['Rank by impact and urgency', 'Say no to scope creep', 'Escalate clashes early'], 'List what you will say no to.'],
    ['Health of each account', 9, ['Score each client monthly', 'Act on red flags', 'Plan renewals 60 days out'], 'Score your current clients.'],
  ], 'Submit your portfolio rhythm and account health scores.', [
    q('Renewals are planned', ['60 days out', 'On the last day', 'Never'], 0),
    q('Scope creep is handled by', ['Saying no or pricing it', 'Working weekends', 'Ignoring it'], 0),
    q('The goal number of clients is', ['3 to 5', '10', '1'], 0),
  ]),
  mod('significance', 'soft', 'leading-teams', 'Leading teams you don\'t employ', 'Get results through people who report to someone else.', [
    ['Authority without a title', 10, ['Agree your mandate in writing', 'Build trust with quick help', 'Make the owner the hero'], 'Write your mandate statement.'],
    ['Coaching managers', 10, ['Ask before telling', 'Set clear expectations', 'Follow up on commitments'], 'Plan a coaching session with a client manager.'],
    ['Handling conflict', 9, ['Name the issue, not the person', 'Find the shared goal', 'Agree next steps'], 'Role-play a conflict with the AI coach.'],
  ], 'Submit your mandate statement and coaching plan.', [
    q('A written mandate helps', ['Clarify your authority', 'Avoid meetings', 'Raise fees'], 0),
    q('Good coaching starts with', ['Asking', 'Telling', 'Waiting'], 0),
    q('In conflict, focus on', ['The issue and shared goal', 'Who is to blame', 'Escalating fast'], 0),
  ]),
  mod('significance', 'tech', 'cyber-risk', 'Cyber, risk and compliance basics', 'Spot the security and compliance risks every executive owns.', [
    ['The top risks for SMEs', 10, ['Phishing, weak access, no backups', 'Supplier and data risks', 'Who owns each'], 'List the top five risks for a client.'],
    ['Simple controls that work', 9, ['MFA, backups, least access', 'Incident plan on one page', 'Annual review'], 'Draft a one-page incident plan.'],
    ['Compliance in plain words', 9, ['Privacy rules for customer data', 'Industry rules in your niche', 'When to bring in licensed counsel'], 'Note the rules that apply to your niche.'],
  ], 'Submit a risk list and one-page incident plan for a client.', [
    q('The most common SME attack is', ['Phishing', 'Satellite hacking', 'None'], 0),
    q('Legal questions go to', ['Licensed counsel', 'The AI agent', 'Nobody'], 0),
    q('A basic control is', ['Multi-factor sign-in', 'Shared passwords', 'No backups'], 0),
  ]),
  mod('significance', 'ai', 'ai-governance', 'AI governance and responsible AI', 'Help clients use AI safely and prove it.', [
    ['An AI policy on one page', 10, ['Allowed and banned uses', 'Data rules', 'Human review for decisions'], 'Draft an AI policy for a client.'],
    ['Picking safe use cases', 9, ['Value, risk and data sensitivity', 'Start with internal, low-risk work', 'Measure results'], 'Score five AI use cases for a client.'],
    ['Oversight and incidents', 9, ['Log what agents do', 'Review samples', 'Plan for mistakes'], 'Write the AI incident steps.'],
  ], 'Submit an AI policy and scored use-case list for a client.', [
    q('AI decisions that affect people need', ['Human review', 'No logs', 'Speed above all'], 0),
    q('Start AI with', ['Low-risk internal work', 'Customer-facing legal advice', 'Payroll changes'], 0),
    q('Agent actions should be', ['Logged', 'Hidden', 'Deleted daily'], 0),
  ]),

  // Phase 6: SIXXAB — lead and multiply
  mod('sixxab', 'hard', 'renewals-referrals', 'Renewals, expansion and referrals', 'Keep clients longer and get introduced to the next ones.', [
    ['The renewal conversation', 10, ['Show results against KPIs', 'Propose the next 6 months', 'Adjust the model if needed'], 'Draft a renewal proposal.'],
    ['Expansion', 9, ['Spot needs beyond your seat', 'Bring in another SIXXAB CxO', 'Keep the client\'s interest first'], 'List expansion ideas for a client.'],
    ['Asking for referrals', 8, ['Ask at a moment of success', 'Be specific about who you help', 'Make the intro easy'], 'Write your referral ask.'],
  ], 'Submit a renewal proposal and referral ask.', [
    q('Ask for referrals', ['At a moment of success', 'When fired', 'Never'], 0),
    q('Expansion beyond your seat can', ['Bring in another SIXXAB CxO', 'Be hidden from SIXXAB', 'Ignore the non-solicit'], 0),
    q('Renewals start from', ['Results against KPIs', 'A price rise', 'Silence'], 0),
  ]),
  mod('sixxab', 'soft', 'mentoring-pods', 'Mentoring and pod leadership', 'Mentor newer CxOs and lead a pod.', [
    ['Being a mentor', 9, ['Share how, not just what', 'Review their drafts', 'Celebrate their wins'], 'Plan a mentoring session.'],
    ['Leading a pod', 10, ['Divide seats by strength', 'Run a weekly pod stand-up', 'Hold one quality bar'], 'Draft a pod operating rhythm.'],
    ['Growing the network', 8, ['Recommend strong candidates', 'Teach a module', 'Share anonymised lessons'], 'List two people you would recommend.'],
  ], 'Submit a pod operating rhythm and mentoring plan.', [
    q('A pod keeps', ['One quality bar', 'Separate rules per member', 'No meetings'], 0),
    q('Lessons shared with the network are', ['Anonymised', 'Full client data', 'Secret'], 0),
    q('Mentors review', ['Drafts', 'Bank accounts', 'Nothing'], 0),
  ]),
  mod('sixxab', 'soft', 'thought-leadership', 'Thought leadership and speaking', 'Become the known name in your niche.', [
    ['Your point of view', 9, ['One belief your niche disagrees with', 'Back it with proof', 'Repeat it everywhere'], 'Write your point of view in one paragraph.'],
    ['Talks, panels and podcasts', 9, ['Pick three events your buyers attend', 'Pitch one talk idea', 'Turn each talk into posts'], 'Draft a talk pitch.'],
    ['Writing that sells', 9, ['Case-style articles', 'A simple newsletter', 'A clear call to action'], 'Outline your first article.'],
  ], 'Submit your point of view, a talk pitch and an article outline.', [
    q('A point of view should be', ['Backed by proof', 'Vague', 'Copied'], 0),
    q('Talks become', ['Posts and articles', 'Nothing more', 'Private notes'], 0),
    q('Articles end with', ['A clear call to action', 'No ending', 'A price list'], 0),
  ]),
  mod('sixxab', 'tech', 'tech-due-diligence', 'Tech due diligence and vendor selection', 'Lead technology choices and reviews for any client.', [
    ['Vendor selection', 10, ['Write requirements first', 'Score three vendors', 'Check references and exit terms'], 'Build a vendor scorecard.'],
    ['Tech due diligence', 10, ['Architecture, security, team, costs', 'Red flags that change a deal', 'A short written report'], 'List ten due diligence questions.'],
    ['Build, buy or automate', 9, ['Total cost over three years', 'Time to value', 'Who maintains it'], 'Compare build vs buy for a client need.'],
  ], 'Submit a vendor scorecard and due diligence question list.', [
    q('Write requirements', ['Before talking to vendors', 'After signing', 'Never'], 0),
    q('Compare options on', ['Three-year total cost', 'Logo only', 'Demo polish'], 0),
    q('Exit terms matter because', ['You may need to switch', 'They are legal fluff', 'Vendors never change'], 0),
  ]),
  mod('sixxab', 'ai', 'agent-team', 'Build your own AI agent team', 'Design a small team of agents that runs your practice admin.', [
    ['Map your repeatable work', 9, ['List weekly tasks', 'Mark what an agent could draft', 'Keep judgement and client contact for you'], 'List five tasks for agents.'],
    ['Design agent roles', 10, ['One job per agent', 'Clear inputs and outputs', 'A human check before anything leaves'], 'Write role cards for two agents.'],
    ['Run and improve', 8, ['Review outputs weekly', 'Fix prompts, not people', 'Measure hours saved'], 'Plan your weekly agent review.'],
  ], 'Submit role cards for your agent team and a review plan.', [
    q('Each agent should have', ['One clear job', 'Every job', 'No inputs'], 0),
    q('Before anything leaves your practice', ['A human checks it', 'An agent sends it', 'Nothing happens'], 0),
    q('Client contact stays with', ['You', 'The agents', 'SIXXAB marketing'], 0),
  ]),
];

// ---------- Role tracks: a full course where one is written, else three modules for the seat ----------

function courseModule(r: FractionalRole, c: CourseModule): Module {
  const m = mod(c.phase, 'role', c.id, c.title, c.outcome, c.lessons.map((l) => [l.title, l.minutes, l.steps, l.exercise] as Raw), c.assignment, c.quiz, r.id);
  m.lessons.forEach((l, i) => { l.ideas = c.lessons[i].ideas; });
  return { ...m, responsibilities: c.covers, rubric: c.rubric, capstone: Boolean(c.capstone) };
}

const shortTrack = (r: FractionalRole): Module[] => [
  mod('role', 'role', `role-${r.id}-playbook`, `${r.title}: the role playbook`, `Know what clients expect from a ${r.title} and where you add most value.`, [
    [`What a ${r.title} owns`, 10, [`Focus: ${r.focus}`, 'Who you work with in the client', 'What a good month looks like'], `Write the one-paragraph job description for a ${r.title} at an SME.`],
    ['When clients call', 9, r.triggers.map((t) => `Trigger: ${t}`), 'Pick the trigger you have solved best and write the proof story.'],
    ['The measures of success', 8, r.kpis.map((k) => `KPI: ${k}`), 'Set baseline and target for each KPI at a sample client.'],
  ], `Submit your ${r.title} playbook: job description, proof story and KPI targets.`, [
    q(`Which is a typical reason to hire a ${r.title}?`, [r.triggers[0], 'To replace the whole board', 'To avoid any planning'], 0),
    q('Success is shown by', ['Agreed KPIs', 'Hours logged', 'Slide count'], 0),
  ], r.id),
  mod('role', 'role', `role-${r.id}-plan`, `${r.title}: your 30/60/90-day plan`, 'Have a ready plan for the first 90 days in this seat.', [
    ['The first 30 days', 10, ['Interviews and data to collect', `The first deliverable: ${r.deliverables[0]}`, 'Agree priorities'], 'Draft days 1 to 30.'],
    ['Days 31 to 60', 9, [`Deliver: ${r.deliverables[1]}`, 'Set the cadence', 'Show a quick win'], 'Draft days 31 to 60.'],
    ['Days 61 to 90', 9, [`Deliver: ${r.deliverables[2]}`, 'Agree the 12-month roadmap', 'Review and renew'], 'Draft days 61 to 90.'],
  ], `Submit your full 30/60/90-day plan for a ${r.title} seat.`, [
    q('The first 30 days start with', ['Interviews and data', 'Firing people', 'A new logo'], 0),
    q('Day 90 ends with', ['A roadmap and review', 'Nothing', 'A holiday'], 0),
  ], r.id),
  mod('role', 'role', `role-${r.id}-case`, `${r.title}: case study`, 'Apply the playbook to a realistic client situation.', [
    ['Read the case', 10, ['A 40-person company with a clear problem in your seat', 'Its numbers and people', 'What the owner wants in 6 months'], 'Write the three questions you would ask first.'],
    ['Your diagnosis', 10, ['Root causes, not symptoms', 'Top three priorities', 'Risks'], 'Write your diagnosis in one page.'],
    ['Your recommendation', 9, ['Options with trade-offs', 'Your pick and why', 'The engagement model you would propose'], 'Write your recommendation and the proposal summary.'],
  ], `Submit your ${r.title} case diagnosis and recommendation.`, [
    q('A diagnosis looks for', ['Root causes', 'Symptoms only', 'Blame'], 0),
    q('A recommendation includes', ['Options and your pick', 'Only one idea', 'No reasons'], 0),
  ], r.id),
];

export const ROLE_MODULES: Module[] = FRACTIONAL_ROLES.flatMap((r) => {
  const c = courseFor(r.id);
  return c ? c.modules.map((x) => courseModule(r, x)) : shortTrack(r);
});

export const ALL_MODULES: Module[] = [...CORE_MODULES, ...ROLE_MODULES];
export const moduleById = (id: string) => ALL_MODULES.find((m) => m.id === id) ?? null;
const lessonModule = new Map(ALL_MODULES.flatMap((m) => m.lessons.map((l) => [l.id, m] as const)));

/** The video outline for a lesson: what the Head of Coaching records or gives an AI presenter. */
export function videoOutline(l: Lesson): string[] {
  return [`Hook: why "${l.title}" matters to your clients`, ...(l.ideas ?? []).map((s) => `Teach: ${s}`), ...l.steps.map((s, i) => `Step ${i + 1}: ${s}`), 'Worked example from a real engagement (anonymised)', `Your exercise: ${l.exercise}`];
}

// ---------- Progress ----------

export type AssignmentState = 'none' | 'submitted' | 'approved' | 'returned';
export interface ModuleProgress { lessonsDone: string[]; quizScore: number | null; quizPassed: boolean; assignment: AssignmentState; assignmentText: string; note: string; submittedAt: string | null; startedAt: string | null; lastAt: string | null; completedAt: string | null }
export interface AcademyState {
  progress: Record<string, Record<string, ModuleProgress>>;
  videos: Record<string, string>;
  queue: { memberId: string; moduleId: string; text: string; at: string }[];
}

const blank = (): ModuleProgress => ({ lessonsDone: [], quizScore: null, quizPassed: false, assignment: 'none', assignmentText: '', note: '', submittedAt: null, startedAt: null, lastAt: null, completedAt: null });

export function computeAcademy(events: AuditEvent[]): AcademyState {
  const s: AcademyState = { progress: {}, videos: { ...DEFAULT_VIDEOS }, queue: [] };
  let at = '';
  const get = (memberId: string, moduleId: string) => {
    const mine = (s.progress[memberId] ??= {});
    const p = (mine[moduleId] ??= blank());
    p.startedAt ??= at;
    p.lastAt = at;
    return p;
  };
  for (const e of events) {
    const d = e.detail as Record<string, any>;
    at = e.at;
    if (e.action === 'network.academy_video') {
      if (d.url) s.videos[d.lessonId] = d.url; else delete s.videos[d.lessonId];
      continue;
    }
    if (!d.memberId) continue;
    if (e.action === 'network.academy_lesson') {
      const m = lessonModule.get(d.lessonId);
      if (m) { const p = get(d.memberId, m.id); if (!p.lessonsDone.includes(d.lessonId)) p.lessonsDone.push(d.lessonId); }
    } else if (e.action === 'network.academy_quiz') {
      const p = get(d.memberId, d.moduleId);
      p.quizScore = Math.max(p.quizScore ?? 0, Number(d.score) || 0);
      p.quizPassed = p.quizPassed || Boolean(d.passed);
    } else if (e.action === 'network.academy_assignment') {
      const p = get(d.memberId, d.moduleId);
      p.assignment = 'submitted'; p.assignmentText = String(d.text ?? ''); p.submittedAt = e.at; p.note = '';
    } else if (e.action === 'network.academy_review') {
      const p = get(d.memberId, d.moduleId);
      p.assignment = d.approve ? 'approved' : 'returned'; p.note = String(d.note ?? '');
    }
  }
  for (const mods of Object.values(s.progress)) {
    for (const [moduleId, p] of Object.entries(mods)) {
      const m = moduleById(moduleId);
      p.completedAt = m && moduleDone(m, p) ? p.lastAt : null;
    }
  }
  for (const [memberId, mods] of Object.entries(s.progress)) {
    for (const [moduleId, p] of Object.entries(mods)) if (p.assignment === 'submitted') s.queue.push({ memberId, moduleId, text: p.assignmentText, at: p.submittedAt ?? '' });
  }
  s.queue.sort((a, b) => (a.at < b.at ? -1 : 1));
  return s;
}

export async function loadAcademy(store: Store, orgId: string): Promise<AcademyState> {
  return computeAcademy(await store.listAuditByActions(orgId, ACADEMY_EVENTS));
}

export const moduleDone = (m: Module, p: ModuleProgress | undefined) =>
  Boolean(p && p.quizPassed && p.assignment === 'approved' && m.lessons.every((l) => p.lessonsDone.includes(l.id)));

/**
 * A core module opens once the one before it has its quiz passed. Role tracks open after phase 2 (the Foundation work);
 * inside a full role course the modules then open in order, each after the quiz of the one before it.
 */
export function unlocked(m: Module, mine: Record<string, ModuleProgress>): boolean {
  if (m.track === 'role') {
    if (!CORE_MODULES.filter((x) => x.phase === 'startup' || x.phase === 'struggle').every((x) => mine[x.id]?.quizPassed)) return false;
    if (!m.role || !courseFor(m.role)) return true;
    const own = ROLE_MODULES.filter((x) => x.role === m.role);
    const i = own.findIndex((x) => x.id === m.id);
    return i <= 0 || Boolean(mine[own[i - 1].id]?.quizPassed);
  }
  const i = CORE_MODULES.findIndex((x) => x.id === m.id);
  return i <= 0 || Boolean(mine[CORE_MODULES[i - 1].id]?.quizPassed);
}

const READY_AFTER: { level: Certification; phases: string[] }[] = [
  { level: 'foundation', phases: ['startup', 'struggle'] },
  { level: 'practitioner', phases: ['startup', 'struggle', 'scale', 'success'] },
  { level: 'lead', phases: ['startup', 'struggle', 'scale', 'success', 'significance', 'sixxab'] },
];

export interface MemberAcademy {
  phase: string; phaseLabel: string; done: number; total: number; readyFor: Certification | null;
  phases: { id: string; n: number; label: string; goal: string; gate: Certification | null; done: number; total: number }[];
  modules: (Omit<Module, 'quiz'> & { quiz: { q: string; options: string[] }[]; unlocked: boolean; done: boolean; progress: ModuleProgress; videos: Record<string, string>; outlines: Record<string, string[]> })[];
  roleTracks: { role: string; done: number; total: number }[];
  /** Set for an admin who is not a member (the Head of Coaching): every module open, progress tracked like a member's. */
  preview?: boolean;
}

/** The Head of Coaching's view: the member Academy with every module open, so any course can be taken in any order. */
export function previewAcademy(academy: AcademyState, userId: string): MemberAcademy {
  const a = memberAcademy(academy, userId);
  return { ...a, preview: true, modules: a.modules.map((m) => ({ ...m, unlocked: true })) };
}

export function memberAcademy(academy: AcademyState, memberId: string): MemberAcademy {
  const mine = academy.progress[memberId] ?? {};
  const phases = PRACTICE_PHASES.map((ph) => {
    const mods = CORE_MODULES.filter((m) => m.phase === ph.id);
    return { ...ph, done: mods.filter((m) => moduleDone(m, mine[m.id])).length, total: mods.length };
  });
  const current = phases.find((p) => p.done < p.total) ?? phases[phases.length - 1];
  let readyFor: Certification | null = null;
  for (const r of READY_AFTER) if (r.phases.every((id) => phases.find((p) => p.id === id)!.done === phases.find((p) => p.id === id)!.total)) readyFor = r.level;
  const modules = ALL_MODULES.map((m) => ({
    ...m, quiz: m.quiz.map(({ q: question, options }) => ({ q: question, options })), unlocked: unlocked(m, mine), done: moduleDone(m, mine[m.id]),
    progress: mine[m.id] ?? blank(),
    videos: Object.fromEntries(m.lessons.filter((l) => academy.videos[l.id]).map((l) => [l.id, academy.videos[l.id]])),
    outlines: Object.fromEntries(m.lessons.map((l) => [l.id, videoOutline(l)])),
  }));
  return {
    phase: current.id, phaseLabel: current.label, done: CORE_MODULES.filter((m) => moduleDone(m, mine[m.id])).length, total: CORE_MODULES.length, readyFor, phases, modules,
    roleTracks: FRACTIONAL_ROLES.map((r) => {
      const mods = ROLE_MODULES.filter((m) => m.role === r.id);
      return { role: r.id, done: mods.filter((m) => moduleDone(m, mine[m.id])).length, total: mods.length };
    }),
  };
}

// ---------- Writes ----------

async function record(store: Store, orgId: string, by: string, action: string, detail: Record<string, unknown>) {
  await store.audit({ id: newId(), orgId, at: nowIso(), actor: by, action, taskId: null, detail });
}

/** Members take the Academy; an admin (the Head of Coaching) may take it too, with every module open and progress tracked. */
async function requireLearner(store: Store, orgId: string, memberId: string, admin: boolean): Promise<boolean> {
  const net = await loadNetwork(store, orgId);
  const m = net.members.find((x) => x.id === memberId);
  if (m && m.status !== 'declined') return false;
  if (admin && !m) return true;
  throw new NetworkError('Apply to the CxO Network to use the Academy');
}

export async function completeLesson(store: Store, orgId: string, memberId: string, lessonId: string, admin = false): Promise<void> {
  const m = lessonModule.get(lessonId);
  if (!m) throw new NetworkError('Lesson not found');
  const open = await requireLearner(store, orgId, memberId, admin);
  const academy = await loadAcademy(store, orgId);
  if (!open && !unlocked(m, academy.progress[memberId] ?? {})) throw new NetworkError('Finish the quiz of the module before this one first');
  await record(store, orgId, memberId, 'network.academy_lesson', { memberId, lessonId, summary: `Lesson done: ${m.lessons.find((l) => l.id === lessonId)!.title}` });
}

export function scoreQuiz(m: Module, answers: unknown): { score: number; passed: boolean; correct: boolean[] } {
  const a = Array.isArray(answers) ? answers : [];
  const correct = m.quiz.map((qq, i) => Number(a[i]) === qq.answer);
  const score = Math.round((correct.filter(Boolean).length / Math.max(1, m.quiz.length)) * 100) / 100;
  return { score, passed: score >= QUIZ_PASS, correct };
}

export async function takeQuiz(store: Store, orgId: string, memberId: string, moduleId: string, answers: unknown, admin = false): Promise<{ score: number; passed: boolean; correct: boolean[] }> {
  const m = moduleById(moduleId);
  if (!m) throw new NetworkError('Module not found');
  const open = await requireLearner(store, orgId, memberId, admin);
  const academy = await loadAcademy(store, orgId);
  const p = academy.progress[memberId]?.[moduleId];
  if (!open && !unlocked(m, academy.progress[memberId] ?? {})) throw new NetworkError('This module is not open yet');
  if (!m.lessons.every((l) => p?.lessonsDone.includes(l.id))) throw new NetworkError('Finish the three lessons before the quiz');
  const r = scoreQuiz(m, answers);
  await record(store, orgId, memberId, 'network.academy_quiz', { memberId, moduleId, score: r.score, passed: r.passed, summary: `Quiz ${r.passed ? 'passed' : 'tried'}: ${m.title} (${Math.round(r.score * 100)}%)` });
  return r;
}

export async function submitAssignment(store: Store, orgId: string, memberId: string, moduleId: string, body: unknown, admin = false): Promise<void> {
  const m = moduleById(moduleId);
  if (!m) throw new NetworkError('Module not found');
  const open = await requireLearner(store, orgId, memberId, admin);
  const t = typeof body === 'string' ? body.trim().slice(0, 12_000) : '';
  if (t.length < 40) throw new NetworkError('Write a little more: the assignment needs at least a short paragraph');
  const academy = await loadAcademy(store, orgId);
  if (!open && !unlocked(m, academy.progress[memberId] ?? {})) throw new NetworkError('This module is not open yet');
  if (academy.progress[memberId]?.[moduleId]?.assignment === 'approved') throw new NetworkError('This assignment is already approved');
  await record(store, orgId, memberId, 'network.academy_assignment', { memberId, moduleId, text: t, summary: `Assignment submitted: ${m.title}` });
}

/** The Head of Coaching approves an assignment or returns it with notes. */
export async function reviewAssignment(store: Store, orgId: string, memberId: string, moduleId: string, approve: boolean, note: unknown, by: string): Promise<void> {
  const m = moduleById(moduleId);
  if (!m) throw new NetworkError('Module not found');
  const academy = await loadAcademy(store, orgId);
  if (academy.progress[memberId]?.[moduleId]?.assignment !== 'submitted') throw new NetworkError('There is no assignment waiting for review here');
  const n = typeof note === 'string' ? note.trim().slice(0, 2000) : '';
  if (!approve && !n) throw new NetworkError('Add a note so the member knows what to change');
  await record(store, orgId, by, 'network.academy_review', { memberId, moduleId, approve: Boolean(approve), note: n, summary: `Assignment ${approve ? 'approved' : 'returned'}: ${m.title}` });
}

export async function setVideo(store: Store, orgId: string, lessonId: string, url: unknown, by: string): Promise<void> {
  if (!lessonModule.has(lessonId)) throw new NetworkError('Lesson not found');
  const u = typeof url === 'string' ? url.trim() : '';
  if (u && !/^https:\/\/[^\s<>"']{4,500}$/.test(u)) throw new NetworkError('Paste a full https link to the video');
  await record(store, orgId, by, 'network.academy_video', { lessonId, url: u, summary: u ? 'Lesson video linked' : 'Lesson video removed' });
}

// ---------- Tracker: every learner's status on every module ----------

export const MODULE_STATUSES = ['not_started', 'in_progress', 'quiz_passed', 'waiting_review', 'returned', 'done'] as const;
export type ModuleStatus = (typeof MODULE_STATUSES)[number];
export const STATUS_LABEL: Record<ModuleStatus, string> = {
  not_started: 'Not started', in_progress: 'In progress', quiz_passed: 'Quiz passed, assignment next', waiting_review: 'Waiting for review', returned: 'Assignment returned', done: 'Completed',
};

export function moduleStatus(m: Module, p: ModuleProgress | undefined): ModuleStatus {
  if (!p || !p.startedAt) return 'not_started';
  if (moduleDone(m, p)) return 'done';
  if (p.assignment === 'submitted') return 'waiting_review';
  if (p.assignment === 'returned') return 'returned';
  if (p.quizPassed) return 'quiz_passed';
  return 'in_progress';
}

export interface TrackerRow {
  moduleId: string; title: string; track: Track; role: string | null; phase: string; status: ModuleStatus;
  lessonsDone: number; lessons: number; exercises: number; quizScore: number | null; startedAt: string | null; lastAt: string | null; completedAt: string | null;
}
export interface LearnerTracker {
  userId: string; name: string; kind: 'member' | 'head_of_coaching'; lastAt: string | null;
  core: { done: number; total: number }; roles: { role: string; done: number; total: number }[];
  counts: Record<ModuleStatus, number>;
  /** Only the modules the learner has started; every other module is "Not started". */
  modules: TrackerRow[];
}

/** One learner's tracker. answers are their saved exercise answers (lesson id or "assignment:<module>" keys). */
export function learnerTracker(academy: AcademyState, userId: string, name: string, kind: LearnerTracker['kind'], answers: Record<string, string> = {}): LearnerTracker {
  const mine = academy.progress[userId] ?? {};
  const counts = Object.fromEntries(MODULE_STATUSES.map((x) => [x, 0])) as Record<ModuleStatus, number>;
  const rows: TrackerRow[] = [];
  let lastAt: string | null = null;
  for (const m of ALL_MODULES) {
    const p = mine[m.id];
    const exercises = m.lessons.filter((l) => answers[l.id]).length;
    let status = moduleStatus(m, p);
    if (status === 'not_started' && (exercises || answers[`assignment:${m.id}`])) status = 'in_progress';
    counts[status]++;
    if (status === 'not_started') continue;
    const last = p?.lastAt ?? null;
    if (last && (!lastAt || last > lastAt)) lastAt = last;
    rows.push({ moduleId: m.id, title: m.title, track: m.track, role: m.role ?? null, phase: m.phase, status, lessonsDone: p?.lessonsDone.length ?? 0, lessons: m.lessons.length, exercises, quizScore: p?.quizScore ?? null, startedAt: p?.startedAt ?? null, lastAt: p?.lastAt ?? null, completedAt: p?.completedAt ?? null });
  }
  rows.sort((a, b) => ((b.lastAt ?? '') > (a.lastAt ?? '') ? 1 : -1));
  return {
    userId, name, kind, lastAt, counts, modules: rows,
    core: { done: CORE_MODULES.filter((m) => moduleDone(m, mine[m.id])).length, total: CORE_MODULES.length },
    roles: FRACTIONAL_ROLES.map((r) => { const mods = ROLE_MODULES.filter((m) => m.role === r.id); return { role: r.id, done: mods.filter((m) => moduleDone(m, mine[m.id])).length, total: mods.length }; })
      .filter((r) => ROLE_MODULES.some((m) => m.role === r.role && mine[m.id])),
  };
}

// ---------- Admin view ----------

export interface AdminAcademy {
  queue: (AcademyState['queue'][number] & { name: string; module: string })[];
  /** Every learner (members and the Head of Coaching) with their status on each module they have started. */
  tracker: LearnerTracker[];
  members: { memberId: string; name: string; certification: Certification; phase: string; done: number; total: number; readyFor: Certification | null }[];
  lessons: { id: string; module: string; title: string; video: string }[];
  totals: { modules: number; coreModules: number; lessons: number; withVideo: number };
}

export function adminAcademy(academy: AcademyState, members: { id: string; name: string; certification: Certification; status: string }[], answers: Record<string, Record<string, string>> = {}, learnerNames: Record<string, string> = {}): AdminAcademy {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? learnerNames[id] ?? 'Head of Coaching';
  const learners = new Set([...members.filter((m) => m.status === 'active' || m.status === 'applied').map((m) => m.id), ...Object.keys(academy.progress), ...Object.keys(answers)]);
  const tracker = [...learners].map((id) => learnerTracker(academy, id, name(id), members.some((m) => m.id === id) ? 'member' : 'head_of_coaching', answers[id] ?? {}))
    .sort((a, b) => ((b.lastAt ?? '') > (a.lastAt ?? '') ? 1 : -1));
  const lessons = ALL_MODULES.flatMap((m) => m.lessons.map((l) => ({ id: l.id, module: m.title, title: l.title, video: academy.videos[l.id] ?? '' })));
  return {
    queue: academy.queue.map((x) => ({ ...x, name: name(x.memberId), module: moduleById(x.moduleId)?.title ?? x.moduleId })), tracker,
    members: members.filter((m) => m.status === 'active' || m.status === 'applied').map((m) => {
      const v = memberAcademy(academy, m.id);
      return { memberId: m.id, name: m.name, certification: m.certification, phase: v.phaseLabel, done: v.done, total: v.total, readyFor: v.readyFor };
    }),
    lessons,
    totals: { modules: ALL_MODULES.length, coreModules: CORE_MODULES.length, lessons: lessons.length, withVideo: lessons.filter((l) => l.video).length },
  };
}

export const ACADEMY_VOCAB = { tracks: TRACKS.map((id) => ({ id, label: TRACK_LABEL[id] })), quizPass: QUIZ_PASS, courses: ROLE_COURSES.map(courseOverview) };
