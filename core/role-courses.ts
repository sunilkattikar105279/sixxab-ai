// Full courses for the fractional CxO role tracks. Each course is mapped to the real responsibilities of the seat and to the
// six SIXXAB phases a member goes through (Startup, Struggle, Scale, Success, Significance, SIXXAB): understand the seat,
// package it, win clients in it, deliver every part of the job, run several clients, then prove it all in a capstone.
//
// Every module has three lessons (key ideas to teach, steps, an exercise), an assignment the Head of Coaching reviews
// against a rubric, and a quiz. The capstone's quiz is the course's final exam. A role badge stays a person's call.
// Roles without a full course yet keep the short three-module track built in academy.ts.

export interface CourseQuestion { q: string; options: string[]; answer: number }
export interface CourseLesson { title: string; minutes: number; ideas: string[]; steps: string[]; exercise: string }
export interface CourseModule {
  id: string; phase: string; title: string; outcome: string;
  /** Responsibility ids this module teaches. */
  covers: string[];
  lessons: CourseLesson[]; assignment: string; rubric: string[]; quiz: CourseQuestion[]; capstone?: boolean;
}
export interface Responsibility { id: string; area: string; what: string }
export interface RoleCourse {
  role: string; title: string; summary: string; forWho: string; outcomes: string[];
  responsibilities: Responsibility[]; modules: CourseModule[]; badge: string;
}

const L = (title: string, minutes: number, ideas: string[], steps: string[], exercise: string): CourseLesson => ({ title, minutes, ideas, steps, exercise });

/** Write the right answer first; the options are turned by a fixed amount per question so it is not always first. */
function Q(q: string, options: [string, string, string]): CourseQuestion {
  let h = 0;
  for (const c of q) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const k = h % options.length;
  return { q, options: [...options.slice(options.length - k), ...options.slice(0, options.length - k)], answer: k };
}

const BADGE = (title: string) => `Finish all eleven modules, pass each quiz and the final exam, and have every assignment and the capstone approved. The Head of Coaching then reviews your work and decides the ${title} badge.`;

// ---------------------------------------------------------------- CTO

const CTO: RoleCourse = {
  role: 'cto',
  title: 'Fractional CTO: from first call to trusted technology leader',
  summary: 'Learn to own technology for a 10 to 200 person company part-time: set the strategy, make the architecture and build-or-buy calls, fix delivery, build the team, keep it secure and affordable, bring in AI safely, and speak for technology to the board.',
  forWho: 'Senior engineering leaders, architects and heads of technology moving into fractional work.',
  outcomes: [
    'Explain what a fractional CTO owns at an SME, when one is hired and how success is measured.',
    'Package and price CTO offers: health check, fractional retainer, technical due diligence and interim CTO.',
    'Run a technology health check and turn it into a scorecard and a proposal.',
    'Lead the first 90 days and leave a roadmap the CEO and the team agree on.',
    'Make architecture and build-or-buy calls and record them so others can follow.',
    'Make delivery faster and more reliable with measured, lightweight practices.',
    'Shape, hire and lead the tech team, and manage agencies and contractors.',
    'Put a security, reliability and technology cost baseline in place.',
    'Bring data and AI into the product and operations with clear value and guardrails.',
    'Report to the board, prepare for due diligence, and run 3 to 5 CTO clients with a clean handover.',
  ],
  responsibilities: [
    { id: 'strategy', area: 'Technology strategy and roadmap', what: 'Tie technology choices to business goals and own the roadmap.' },
    { id: 'architecture', area: 'Architecture and platforms', what: 'Design that scales with the business; build, buy or partner decisions.' },
    { id: 'delivery', area: 'Engineering delivery', what: 'How software is built, tested and released: process, DevOps and quality.' },
    { id: 'people', area: 'Team, hiring and vendors', what: 'Team shape, hiring, technical leads, agencies and contractors.' },
    { id: 'security', area: 'Security and reliability', what: 'Security baseline, uptime, incidents, and readiness for audits.' },
    { id: 'cost', area: 'Technology cost', what: 'Cloud, tools, licences and contracts; spend tied to value.' },
    { id: 'data-ai', area: 'Data and AI', what: 'Data foundations, AI in the product and operations, guardrails.' },
    { id: 'leadership', area: 'Executive and board voice', what: 'Explain technology to the CEO, board and investors; due diligence.' },
  ],
  badge: BADGE('Fractional CTO'),
  modules: [
    {
      id: 'role-cto-playbook', phase: 'startup', title: 'Fractional CTO: the role playbook', covers: ['strategy', 'leadership'],
      outcome: 'Know what a fractional CTO owns at an SME, why clients hire one and how success is measured.',
      lessons: [
        L('What a fractional CTO owns', 10, [
          'At a 10 to 200 person company the CTO owns the technology that makes or delivers the product. Office IT, laptops and business systems sit with the CIO seat.',
          'The job has eight areas: strategy, architecture, delivery, people, security, cost, data and AI, and the executive voice. This course has a module for each.',
          'Fractional means two to four days a month up to two days a week: you set direction, make the hard calls and build the team, while engineers or an agency do the building.',
        ], ['Read the eight responsibility areas in the course map', 'Mark the three you are strongest in and the one that needs most work', 'Note where the CTO seat stops and the CIO, CPO and CISO seats begin'],
        'Write a one-paragraph job description for a fractional CTO at a 40-person software company.'),
        L('Why clients call a fractional CTO', 10, [
          'Most calls start with one of five triggers: a non-technical founder building a product, tech debt slowing releases, an agency that is late or expensive, a raise or sale that needs technical due diligence, or a full-time CTO who has just left.',
          'The trigger tells you the first deliverable: a roadmap, a health check, an agency reset, a diligence pack or a hiring plan.',
          'The buyer is usually the CEO or founder, sometimes an investor. They buy confidence and speed, not technology.',
        ], ['List the five common triggers', 'Match each trigger to its first deliverable', 'Write the question that reveals the trigger on a first call'],
        'Pick the trigger you have solved best and write the proof story in five lines: situation, what you did, result with a number.'),
        L('How a CTO\'s success is measured', 9, [
          'Agree three to five measures in the first month, each with a baseline and a target, or the client will judge you on feel.',
          'Useful CTO measures: release frequency, lead time from idea to production, uptime, change failure rate, engineering cost per feature or per customer, and roadmap items delivered.',
          'Report them monthly on one page. The trend matters more than any single number.',
        ], ['Pick three to five measures that fit the trigger', 'Find where each baseline will come from', 'Set a 90-day and a 12-month target'],
        'Fill in a KPI table (measure, baseline, 90-day target, source) for a sample client.'),
      ],
      assignment: 'Submit your CTO playbook: a job description, two proof stories mapped to triggers, and a KPI table with baselines, targets and sources for one sample client.',
      rubric: ['The job description stays in the CTO seat and covers the eight areas', 'Proof stories have a situation, an action and a measured result', 'Every KPI has a baseline, a target and a data source', 'A CEO could read it in two minutes'],
      quiz: [
        Q('Who usually buys a fractional CTO at an SME?', ['The CEO or founder', 'The engineering team', 'The office manager']),
        Q('Office laptops and business systems belong mainly to which seat?', ['CIO', 'CTO', 'CMO']),
        Q('A KPI is only useful when it has', ['A baseline and a target', 'A colourful chart', 'Daily updates']),
        Q('An agency that is late and over budget usually leads to which first deliverable?', ['An agency reset and delivery review', 'A rebrand', 'A new office']),
      ],
    },
    {
      id: 'role-cto-offers', phase: 'struggle', title: 'Fractional CTO: offers, pricing and toolkit', covers: ['strategy', 'leadership'],
      outcome: 'Package your CTO work into clear offers with defensible prices and a ready toolkit of templates.',
      lessons: [
        L('Four CTO offers that sell', 11, [
          'Technology health check: a fixed-fee review over two to three weeks that ends with a scorecard and a roadmap. It is the easiest yes and leads to the retainer.',
          'Fractional CTO retainer: one to two days a week for six months or more, owning the roadmap, the team and the vendors.',
          'Technical due diligence: a fixed-fee review for an investor or buyer, with a hard deadline and a written report.',
          'Interim CTO: close to full-time for three to six months while a permanent CTO is hired.',
        ], ['Write a one-line scope for each offer', 'Set the time and length of each', 'Decide which offer leads to which'],
        'Draft your offer ladder: health check, retainer, due diligence and interim, with scope and length.'),
        L('Pricing your CTO offers', 10, [
          'Price the health check as a fixed fee so the client can say yes fast, and credit part of it against the retainer if they continue.',
          'Price the retainer on the value of the outcome (a release date, a raise, a lower cloud bill), then check it against the SIXXAB guide range and your floor per day.',
          'Due diligence is urgent and time-boxed: price it higher per day than the retainer.',
        ], ['Estimate the value of the client\'s outcome', 'Check the SIXXAB guide range for the model', 'Set your floor per day and test each price against it'],
        'Price your four offers and show the value and floor check for each.'),
        L('Your CTO toolkit', 9, [
          'Reuse beats reinvention. Keep templates for the health-check scorecard, the technology roadmap, an architecture decision record, a hiring scorecard, a vendor review and a board technology update.',
          'Your personal CxO agent can draft each of these from client notes. You edit them and add your judgement.',
          'A good toolkit makes the first two weeks with a new client feel fast and calm.',
        ], ['List the six templates', 'Draft one template with your agent', 'Save it in your practice notes'],
        'Build your health-check scorecard template: areas, questions and a 1 to 5 score.'),
      ],
      assignment: 'Submit your four CTO offers with scope, length, price and value logic, plus your health-check scorecard template.',
      rubric: ['Each offer has a clear scope, length and price', 'Prices are anchored on value and pass the floor check', 'The offers lead into each other', 'The scorecard covers all eight CTO areas'],
      quiz: [
        Q('Which CTO offer is usually the easiest first yes?', ['Technology health check', 'Interim CTO', 'A 24-month retainer']),
        Q('Technical due diligence is usually priced', ['Higher per day, because it is urgent and time-boxed', 'Lower than a retainer day', 'Free, to win the client']),
        Q('An architecture decision record captures', ['A decision, its options and why it was made', 'The team holiday plan', 'Marketing copy']),
        Q('Part of the health-check fee can be', ['Credited against a retainer', 'Always refunded', 'Charged twice']),
      ],
    },
    {
      id: 'role-cto-diagnostic', phase: 'scale', title: 'Fractional CTO: the technology health check', covers: ['architecture', 'delivery', 'people', 'security', 'cost'],
      outcome: 'Win the engagement with a two-week technology health check that ends in a scorecard and a proposal.',
      lessons: [
        L('Discovery: the right first call', 10, [
          'Ask about business goals first, then what technology is stopping them, then the cost of that delay in money or time.',
          'Ask for access early: read-only access to the code repository and cloud console, the ticketing tool, and 30 minutes with each tech lead or the agency.',
          'Close the call with a fixed-fee health check and a start date.',
        ], ['Prepare five hypotheses with your agent', 'Ask goals, gaps and impact questions', 'Agree access and the health-check start date'],
        'Role-play a discovery call with the AI coach and write the recap email.'),
        L('Running the review', 12, [
          'Score each area from 1 to 5 with evidence: architecture, code and delivery, team and vendors, security and reliability, cost, and data and AI.',
          'Measure delivery with four numbers where you can: how often they release, how long a change takes to reach production, how often releases break, and how fast they recover.',
          'Interview people one to one. The biggest issues are often in how decisions are made, not in the code.',
        ], ['Collect data and interview the team', 'Score each area with evidence', 'Find the top three root causes'],
        'Score a sample company on your scorecard with one line of evidence per area.'),
        L('From findings to a proposal', 9, [
          'Present findings as risks to the business and options to fix them, not as a list of what the engineers did wrong.',
          'Give three options: fix the top risks only, a fractional retainer to run the roadmap, or interim leadership while hiring.',
          'Share it with the CEO first and then with the team, so nobody is surprised.',
        ], ['Write the one-page summary', 'Turn each root cause into an option with cost and time', 'Propose the next engagement'],
        'Write a one-page health-check summary with three options.'),
      ],
      assignment: 'Submit a full health-check pack for a real or sample client: call recap, scorecard with evidence, top three root causes and a one-page proposal with three options.',
      rubric: ['Scores are backed by evidence, not opinion', 'Root causes, not symptoms', 'Findings are framed as business risk', 'Options have cost, time and a clear recommendation'],
      quiz: [
        Q('In discovery, ask first about', ['Business goals', 'The tech stack', 'Salaries']),
        Q('Which is one of the four delivery measures?', ['How long a change takes to reach production', 'Lines of code written', 'Number of meetings']),
        Q('Access to code and cloud during a review should be', ['Read-only', 'Full admin', 'Shared passwords']),
        Q('Who should see the findings first?', ['The CEO or sponsor', 'The whole company', 'The agency']),
      ],
    },
    {
      id: 'role-cto-plan', phase: 'success', title: 'Fractional CTO: your first 90 days', covers: ['strategy', 'leadership', 'people'],
      outcome: 'Lead the first 90 days and leave the client with a technology roadmap everyone agrees on.',
      lessons: [
        L('Days 1 to 30: listen and stabilise', 10, [
          'Meet every engineer, the product owner, customer-facing staff and any agency. Ask what slows them down.',
          'Fix urgent risks first: untested backups, shared admin access, a single point of failure, a contract about to expire.',
          'Deliver the first artefact: the health-check scorecard or a current-state architecture map.',
        ], ['Plan your interviews', 'List and fix urgent risks', 'Agree the top three priorities with the CEO'],
        'Draft days 1 to 30: interviews, risks to check and the first deliverable.'),
        L('Days 31 to 60: set direction and cadence', 10, [
          'Set the operating rhythm: a weekly delivery review, a monthly CEO update and a quarterly roadmap review.',
          'Publish the technology roadmap: what changes, in what order and why, tied to business goals.',
          'Show a quick win the business notices, like a faster release or the end of a recurring outage.',
        ], ['Set the cadence', 'Publish the roadmap draft', 'Pick and deliver one quick win'],
        'Draft days 31 to 60, including your quick win and the meeting cadence.'),
        L('Days 61 to 90: build and renew', 9, [
          'Agree the 12-month roadmap and the technology budget with the CEO.',
          'Put the team plan in place: hires, agency changes, and who owns what.',
          'Hold a 90-day review on your KPIs and agree the next term.',
        ], ['Agree the 12-month roadmap and budget', 'Lock in the team plan', 'Run the 90-day review'],
        'Draft days 61 to 90 and the agenda for the 90-day review.'),
      ],
      assignment: 'Submit your full 30/60/90-day CTO plan for a sample client, with deliverables, cadence, quick win and KPIs.',
      rubric: ['Starts with listening and urgent risks', 'A clear cadence and a quick win by day 60', 'The roadmap is tied to business goals', 'Ends with a measured 90-day review'],
      quiz: [
        Q('The first 30 days start with', ['Interviews and urgent risks', 'Rewriting the product', 'Firing the agency']),
        Q('A good quick win is', ['Something the business notices', 'A new framework', 'A long report']),
        Q('The 90-day review is measured against', ['The agreed KPIs', 'Hours logged', 'Slides shown']),
        Q('A monthly CEO update is part of', ['The operating cadence', 'The hiring plan', 'The brand guide']),
      ],
    },
    {
      id: 'role-cto-architecture', phase: 'success', title: 'Fractional CTO: architecture, platforms and build-or-buy', covers: ['architecture', 'cost'],
      outcome: 'Make sound architecture and build, buy or partner calls, and record them so others can follow.',
      lessons: [
        L('Architecture for a growing company', 11, [
          'Good SME architecture is simple. For most teams under 30 engineers, a well-structured monolith on a managed cloud platform beats early microservices.',
          'Design for the next ten times of load and team size, not a thousand times.',
          'Draw the current state and the target state on one page each. The gap between them is your roadmap.',
        ], ['Map the current architecture', 'Mark the bottlenecks and single points of failure', 'Draw the target state for the next 18 months'],
        'Draw the current and target architecture for a sample product, one page each.'),
        L('Build, buy or partner', 10, [
          'Build what makes the company different. Buy, or use open source, for everything else: payments, sign-in, email, CRM.',
          'Compare total cost over about three years: licences, build time, running cost, and the people to maintain it.',
          'Check lock-in and exit: can you get your data out, and what would switching cost?',
        ], ['List the options', 'Compare three-year cost and risk', 'Decide, and note what would change your mind'],
        'Write a build-or-buy comparison for one capability, such as search or billing.'),
        L('Decisions others can follow', 8, [
          'Write an architecture decision record for every decision that is expensive to reverse: the context, the options, the decision and its consequences.',
          'Keep the records next to the code, so new engineers and the next CTO can see why.',
          'Review big decisions with the team before you make them. They own the result.',
        ], ['Learn the decision record format', 'Write one record', 'Share it with the team for comment'],
        'Write an architecture decision record for your build-or-buy decision.'),
      ],
      assignment: 'Submit a current and target architecture, one build-or-buy comparison with three-year cost, and one architecture decision record.',
      rubric: ['The target state fits the team size and the next ten times of growth', 'Three-year cost includes people and running cost', 'Lock-in and exit risk are named', 'The decision record has context, options, decision and consequences'],
      quiz: [
        Q('For a 15-engineer team, a good default is usually', ['A well-structured monolith on a managed platform', 'Dozens of microservices', 'Servers in the office']),
        Q('A company should build what', ['Makes it different', 'Every vendor already sells', 'Is cheapest to start']),
        Q('Build-or-buy cost should be compared over', ['About three years, including people', 'One month', 'The licence price only']),
        Q('Decision records matter most for decisions that are', ['Expensive to reverse', 'Trivial', 'Secret']),
      ],
    },
    {
      id: 'role-cto-delivery', phase: 'success', title: 'Fractional CTO: delivery, DevOps and quality', covers: ['delivery'],
      outcome: 'Make delivery faster and more reliable with measured, lightweight practices.',
      lessons: [
        L('Measure delivery', 10, [
          'Track four delivery measures: deployment frequency, lead time for changes, change failure rate and time to restore service. Together they show speed and stability.',
          'Pull them from the code repository, the build pipeline and the incident log, not from opinions.',
          'Use them to find the bottleneck, never to rank engineers.',
        ], ['Find the data source for each measure', 'Take a baseline', 'Name the biggest bottleneck'],
        'Take a baseline of the four delivery measures for a sample or real team.'),
        L('The delivery basics', 11, [
          'Small changes released often are safer than big releases.',
          'The basics: version control with code review, automated tests on every change, one-click deploys, and feature flags to release safely.',
          'Plan in short cycles of one to two weeks with a clear definition of done.',
        ], ['Check each basic: review, tests, deploys, flags', 'Pick the one gap that slows the team most', 'Plan a two-week fix'],
        'Write the delivery improvement plan for the next six weeks.'),
        L('Quality and technical debt', 9, [
          'Technical debt is a business decision: borrow speed now, pay it back later. Make the interest visible.',
          'Keep a debt register with the cost of each item in slower releases or incidents.',
          'Agree a steady share of capacity, often 15 to 20 percent, to pay the debt down.',
        ], ['Start a debt register', 'Estimate the cost of the top five items', 'Agree the capacity share with the CEO'],
        'Write the top five debt items with their business cost.'),
      ],
      assignment: 'Submit a delivery baseline (the four measures), a six-week improvement plan and a technical debt register with business costs.',
      rubric: ['Measures come from data, with sources named', 'The plan targets the real bottleneck', 'Debt is described in business terms', 'Nothing in the plan ranks individual engineers'],
      quiz: [
        Q('Which pair shows both speed and stability?', ['Deployment frequency and change failure rate', 'Lines of code and hours worked', 'Tickets opened and meetings held']),
        Q('Delivery measures should be used to', ['Find bottlenecks', 'Rank engineers', 'Set bonuses']),
        Q('Safer releases come from', ['Small changes released often', 'Big releases twice a year', 'Skipping tests']),
        Q('Technical debt should be explained to the CEO as', ['A business cost', 'An engineering secret', 'Something to ignore']),
      ],
    },
    {
      id: 'role-cto-team', phase: 'success', title: 'Fractional CTO: team, hiring and agencies', covers: ['people', 'cost'],
      outcome: 'Shape, hire and lead the tech team, and manage agencies and contractors well.',
      lessons: [
        L('Team shape', 10, [
          'Organise around products or customer journeys, with small teams of three to eight people that own their work end to end.',
          'Name a technical lead for each team and coach them, so the company does not depend on you.',
          'Decide what stays in-house (core product knowledge) and what can be outsourced.',
        ], ['Map who does what today', 'Design the target team shape', 'Name owners and leads'],
        'Draw the current and target tech organisation for a sample client.'),
        L('Hiring engineers', 10, [
          'Write a scorecard before the job ad: outcomes for the first year, the skills needed, and how you will test each.',
          'Use a short practical task close to real work and a structured interview, with the same questions for every candidate.',
          'Sell the role honestly: the problems, the stage of the company and how the person will grow.',
        ], ['Write the scorecard', 'Design the interview loop', 'Plan the new hire\'s first 30 days'],
        'Write a hiring scorecard and interview loop for a senior engineer.'),
        L('Agencies and contractors', 9, [
          'Agencies work when the client owns the product decisions, the code repository and the cloud accounts.',
          'Contract for outcomes and milestones, with code in the client\'s repository from day one and a clear exit clause.',
          'Review agency work like your own team\'s: delivery measures, code review and a monthly performance check.',
        ], ['Check who owns the code and accounts', 'Review the contract terms', 'Set up the monthly agency review'],
        'Write a one-page agency review with three changes you would make.'),
      ],
      assignment: 'Submit a target tech organisation, a hiring scorecard with interview loop, and an agency or contractor review with recommendations.',
      rubric: ['Teams are small and own outcomes', 'The scorecard has outcomes and how each is tested', 'The client owns code, accounts and decisions', 'A clear plan so the company does not depend on you'],
      quiz: [
        Q('When an agency builds the product, who should own the code repository and cloud accounts?', ['The client', 'The agency', 'The lead freelancer']),
        Q('Write the hiring scorecard', ['Before the job ad', 'After the offer', 'Never']),
        Q('Good product teams are usually', ['Three to eight people owning work end to end', 'Thirty people in one team', 'One person per feature']),
        Q('A fractional CTO coaches technical leads so that', ['The company does not depend on the CTO', 'Meetings get longer', 'Nobody else makes decisions']),
      ],
    },
    {
      id: 'role-cto-risk', phase: 'success', title: 'Fractional CTO: security, reliability and technology cost', covers: ['security', 'cost'],
      outcome: 'Put a security and reliability baseline in place and bring technology spend under control.',
      lessons: [
        L('Security baseline', 10, [
          'Start with the basics that stop most incidents: multi-factor sign-in everywhere, least-privilege access, patching, backups you have tested, and secrets kept out of code.',
          'Answer customer security questionnaires from one maintained set of answers.',
          'Bring in a CISO for formal programmes such as SOC 2 or ISO 27001. The CTO gets engineering ready for them.',
        ], ['Check the five basics', 'List the gaps by risk', 'Agree owners and dates'],
        'Write a security baseline checklist with status and owner for a sample company.'),
        L('Reliability and incidents', 10, [
          'Set the uptime goal the business needs, not 100 percent. Each extra nine costs more.',
          'Have monitoring and alerts on what customers feel, a written incident process and a fair on-call rota.',
          'After every serious incident, hold a blameless review and fix the cause.',
        ], ['Agree uptime goals', 'Check monitoring and the incident process', 'Write a blameless review template'],
        'Write the incident process on one page.'),
        L('Technology cost and FinOps', 9, [
          'List every technology cost: cloud, tools, licences and contractors. Many SMEs find unused licences and idle servers.',
          'Tag cloud resources by product or team so cost is visible, then right-size, and use commitments for steady load.',
          'Report engineering cost per customer or per feature, so spend is tied to value.',
        ], ['Build the technology cost list', 'Find the top three savings', 'Set up a monthly cost review'],
        'Estimate the savings on a sample cloud and tools bill and write the plan.'),
      ],
      assignment: 'Submit a security baseline with owners, a one-page incident process, and a technology cost review with the top three savings.',
      rubric: ['The basics are covered: multi-factor sign-in, access, patching, tested backups, secrets', 'The uptime goal is tied to business need', 'Incident reviews are blameless and fix causes', 'Savings are specific and estimated'],
      quiz: [
        Q('Which stops many common incidents?', ['Multi-factor sign-in everywhere', 'A new logo', 'More meetings']),
        Q('A sensible uptime goal is', ['What the business needs, since each extra nine costs more', '100 percent, always', 'Not needed']),
        Q('After a serious incident, run', ['A blameless review that fixes the cause', 'A search for someone to blame', 'Nothing']),
        Q('Tagging cloud resources by team helps to', ['Make cost visible', 'Hide costs', 'Speed up the internet']),
      ],
    },
    {
      id: 'role-cto-ai', phase: 'success', title: 'Fractional CTO: data and AI in the product and the business', covers: ['data-ai', 'strategy', 'security'],
      outcome: 'Bring data and AI into the product and operations with clear value and guardrails.',
      lessons: [
        L('Data foundations', 10, [
          'AI is only as good as the data under it: know where the key data lives, who owns it and how clean it is.',
          'Start with one reliable source of truth for customers, product usage and revenue.',
          'Work with the CDO or data lead if there is one. The CTO makes the platform and the pipelines dependable.',
        ], ['Map the key data sources', 'Score data quality', 'Pick the first data fix'],
        'Map the data a sample company has on customers, usage and revenue.'),
        L('Picking AI use cases', 11, [
          'Score use cases on value, feasibility and risk. Start with internal ones (support drafts, coding assistants, document search) before customer-facing ones.',
          'Prefer hosted models through an API over training your own.',
          'Define success up front, such as hours saved, faster responses or more conversions, measured against a baseline.',
        ], ['List ten use cases', 'Score value, feasibility and risk', 'Pick two pilots with success measures'],
        'Write an AI use-case shortlist with scores and two pilots.'),
        L('Guardrails and getting to production', 9, [
          'Keep a person reviewing anything customers see until quality is proven.',
          'Set rules for data: what may be sent to an AI provider, how it is logged and who can see the outputs.',
          'Most pilots stall between demo and production. Plan monitoring, cost limits and a fallback before launch.',
        ], ['Write AI usage rules', 'Plan monitoring and cost limits', 'Plan the human review step'],
        'Write one-page AI guardrails for a sample client.'),
      ],
      assignment: 'Submit a data map, an AI use-case shortlist with two scored pilots and their success measures, and one-page AI guardrails.',
      rubric: ['Use cases are scored on value, feasibility and risk', 'Success is measured against a baseline', 'Data rules and human review are clear', 'The plan covers getting from pilot to production'],
      quiz: [
        Q('A good first AI use case is often', ['Internal, like support drafts', 'Fully automatic customer refunds', 'Training a model from scratch']),
        Q('Until quality is proven, AI outputs that customers see should be', ['Reviewed by a person', 'Sent automatically', 'Kept out of the logs']),
        Q('AI pilot success should be measured', ['Against a baseline', 'By how impressive the demo looks', 'It does not need measuring']),
        Q('Many AI pilots stall between', ['Demo and production', 'Idea and demo', 'Budget and approval']),
      ],
    },
    {
      id: 'role-cto-board', phase: 'significance', title: 'Fractional CTO: board, investors and running several clients', covers: ['leadership', 'strategy'],
      outcome: 'Speak for technology at board level, prepare for due diligence, and run 3 to 5 CTO clients without dropping any.',
      lessons: [
        L('The board technology update', 10, [
          'Boards want four answers: are we on track, what are the risks, what does it cost, and what do you need from us.',
          'Keep it to one page: KPI trend, roadmap progress, top risks with owners, spend against budget, and decisions needed.',
          'No jargon: explain each technical point as business impact.',
        ], ['Use the one-page structure', 'Turn technical points into business impact', 'Name the decision you need'],
        'Write a one-page board technology update for a sample client.'),
        L('Technical due diligence', 10, [
          'Investors and buyers check architecture, scalability, code quality, security, IP ownership, open-source licences, team risk and technology cost.',
          'Prepare a data room early: architecture diagrams, decision records, security policies, KPI history and contracts.',
          'When you run diligence for an investor, be factual and independent, and flag red flags plainly.',
        ], ['Learn the diligence checklist', 'Build the data room list', 'Note the red flags buyers look for'],
        'Write a due diligence readiness checklist with status for a sample client.'),
        L('Running 3 to 5 CTO clients', 9, [
          'Give each client fixed days and a fixed cadence, and keep client notes current so you can switch context fast.',
          'Use your agent to draft updates and plans. Keep your own time for decisions, people and the board.',
          'Plan your exit from day one: build leads and documentation, and help hire a full-time CTO when the company is ready.',
        ], ['Plan your week across clients', 'Set up a notes template for each client', 'Write a handover plan'],
        'Draw your week across four clients and write a handover checklist.'),
      ],
      assignment: 'Submit a one-page board technology update, a due diligence readiness checklist, and your multi-client calendar with a handover plan.',
      rubric: ['The board update covers progress, risk, cost and decisions', 'The diligence list covers IP, licences, security and team risk', 'The calendar is realistic for 3 to 5 clients', 'The handover leaves the company stronger without you'],
      quiz: [
        Q('A board technology update should end with', ['The decisions you need', 'A code sample', 'A list of tools']),
        Q('Technical due diligence usually checks', ['IP ownership and open-source licences', 'The office furniture', 'Only the logo']),
        Q('When running diligence for an investor, be', ['Factual and independent', 'A salesperson for the company', 'Quiet about red flags']),
        Q('From day one, a fractional CTO plans', ['The exit and handover', 'To stay forever', 'To avoid documentation']),
      ],
    },
    {
      id: 'role-cto-case', phase: 'sixxab', title: 'Fractional CTO: capstone engagement and final exam', covers: ['strategy', 'architecture', 'delivery', 'people', 'security', 'cost', 'data-ai', 'leadership'], capstone: true,
      outcome: 'Show you can run a full fractional CTO engagement, from first call to the day-90 board update.',
      lessons: [
        L('The case: NorthPeak Logistics', 10, [
          'NorthPeak Logistics (a made-up company) has 60 people and a route-planning app built by an agency. Releases are monthly and often break, the cloud bill doubled in a year, and there is no engineer in-house above mid-level.',
          'The CEO wants to raise a Series A in nine months and needs faster, reliable releases, lower cost and a technology story investors trust.',
          'You have been offered a health check that may become a fractional retainer.',
        ], ['Read the case and its numbers', 'List what you need to learn first', 'Write your first-call questions'],
        'Write the ten questions you would ask in the first week.'),
        L('Your diagnosis and plan', 12, [
          'Use your health-check scorecard across all eight CTO areas.',
          'Look for root causes such as agency ownership of code and accounts, missing tests, no cost visibility and no technical leader.',
          'Turn them into a 90-day plan and a 12-month roadmap with KPIs.',
        ], ['Score the eight areas', 'Name the root causes', 'Write the 90-day plan and the roadmap'],
        'Write your scorecard and 90-day plan.'),
        L('Your board story', 9, [
          'Show how the plan makes the company ready for Series A due diligence.',
          'Write the board update you would present on day 90.',
          'Propose the next engagement and price it.',
        ], ['Write the day-90 board update', 'List the diligence readiness items', 'Propose and price the next term'],
        'Write the day-90 board update.'),
      ],
      assignment: 'Submit the capstone pack: first-week questions, an eight-area scorecard, root causes, a 90-day plan, a 12-month roadmap with KPIs, the day-90 board update, and a priced proposal for the next term.',
      rubric: ['Covers all eight CTO responsibility areas', 'Root causes link to the plan and the KPIs', 'The board update is clear to non-technical readers', 'The proposal is priced on value and passes the floor check', 'Shows judgement: what to do first and what to leave'],
      quiz: [
        Q('NorthPeak\'s agency owns the code repository. Your first move is to', ['Move the code and accounts into the client\'s ownership', 'Rewrite the app', 'Hire ten engineers']),
        Q('Releases often break. Which measure tracks that?', ['Change failure rate', 'Deployment frequency', 'The uptime goal']),
        Q('The cloud bill doubled. A good first step is to', ['Tag resources and find idle spend', 'Move to servers in the office', 'Ignore it until after the raise']),
        Q('With no senior engineer in-house, the hiring plan should start with', ['A strong technical lead', 'Five junior engineers', 'A designer']),
        Q('For the Series A, investors will check', ['IP ownership, security and scalability', 'Only revenue', 'The office address']),
        Q('The best first offer to NorthPeak is', ['A fixed-fee health check', 'A 24-month interim contract', 'Free work']),
      ],
    },
  ],
};

// ---------------------------------------------------------------- CMO

const CMO: RoleCourse = {
  role: 'cmo',
  title: 'Fractional CMO: from first call to a predictable growth engine',
  summary: 'Learn to own marketing for a 10 to 200 person company part-time: sharpen positioning, build a channel mix that fills the pipeline, run content and launches with AI and human review, measure what works, manage the budget, team and agencies, align with sales, and tell the growth story to the board.',
  forWho: 'Senior marketing, growth and brand leaders moving into fractional work.',
  outcomes: [
    'Explain what a fractional CMO owns at an SME, when one is hired and how success is measured.',
    'Package and price CMO offers: marketing audit, 90-day demand sprint, fractional retainer and launch.',
    'Run a marketing audit and turn it into a scorecard and a proposal.',
    'Lead the first 90 days with a demand plan the CEO and sales agree on.',
    'Sharpen positioning and messaging that wins a defined customer.',
    'Build a channel mix and run tests that grow qualified pipeline.',
    'Run a content and launch engine that uses AI with human review.',
    'Measure marketing with a funnel dashboard, acquisition cost and payback, and manage the budget.',
    'Lead the marketing team and agencies, and share one funnel with sales and customer success.',
    'Tell the growth story to the board and run 3 to 5 CMO clients with a clean handover.',
  ],
  responsibilities: [
    { id: 'positioning', area: 'Positioning and brand', what: 'Who we serve, why we win, and how we look and sound.' },
    { id: 'demand', area: 'Demand generation', what: 'The channel mix and campaigns that fill the pipeline.' },
    { id: 'content', area: 'Content, launches and AI', what: 'The content engine, product marketing, launches, and AI with human review.' },
    { id: 'measurement', area: 'Marketing data and attribution', what: 'Funnel metrics, tracking, attribution and dashboards.' },
    { id: 'budget', area: 'Budget and return', what: 'Where the money goes and what it returns: acquisition cost, payback, ROI.' },
    { id: 'people', area: 'Team and agencies', what: 'The in-house team, freelancers and agencies.' },
    { id: 'revenue', area: 'Sales and customer alignment', what: 'One funnel with sales and customer success, from lead to renewal.' },
    { id: 'leadership', area: 'Executive and board voice', what: 'The growth story for the CEO, the board and investors.' },
  ],
  badge: BADGE('Fractional CMO'),
  modules: [
    {
      id: 'role-cmo-playbook', phase: 'startup', title: 'Fractional CMO: the role playbook', covers: ['positioning', 'leadership'],
      outcome: 'Know what a fractional CMO owns at an SME, why clients hire one and how success is measured.',
      lessons: [
        L('What a fractional CMO owns', 10, [
          'At a 10 to 200 person company the CMO owns how the company is found, chosen and remembered: positioning, demand, content, data, budget, team and the growth story.',
          'The job has eight areas, and this course has a module for each. Sales process and quotas sit with the CRO, and the product roadmap with the CPO.',
          'Fractional means setting strategy, making the calls and leading the people and agencies who run the campaigns, not posting every post yourself.',
        ], ['Read the eight responsibility areas in the course map', 'Mark the three you are strongest in and the one that needs most work', 'Note where the CMO seat stops and the CRO and CPO seats begin'],
        'Write a one-paragraph job description for a fractional CMO at a 40-person B2B company.'),
        L('Why clients call a fractional CMO', 10, [
          'Common triggers: leads are unpredictable, ad money is spent without knowing what works, a rebrand or launch is coming, the founder can no longer do marketing alone, or a marketing team has no senior leader.',
          'The trigger tells you the first deliverable: a marketing audit, a 90-day demand plan, positioning work, a launch plan or a team review.',
          'The buyer is usually the CEO or founder. They buy predictable pipeline, not campaigns.',
        ], ['List the five common triggers', 'Match each trigger to its first deliverable', 'Write the question that reveals the trigger on a first call'],
        'Pick the trigger you have solved best and write the proof story in five lines: situation, what you did, result with a number.'),
        L('How a CMO\'s success is measured', 9, [
          'Measure marketing by the pipeline it creates, not by likes or traffic alone.',
          'Useful CMO measures: qualified leads, pipeline and revenue from marketing, cost to acquire a customer, payback period, conversion at each funnel stage, and share of voice in the niche.',
          'Agree three to five measures in month one, each with a baseline and a target, and report them monthly on one page.',
        ], ['Pick three to five measures that fit the trigger', 'Find where each baseline will come from', 'Set a 90-day and a 12-month target'],
        'Fill in a KPI table (measure, baseline, 90-day target, source) for a sample client.'),
      ],
      assignment: 'Submit your CMO playbook: a job description, two proof stories mapped to triggers, and a KPI table with baselines, targets and sources for one sample client.',
      rubric: ['The job description stays in the CMO seat and covers the eight areas', 'Proof stories have a situation, an action and a measured result', 'KPIs are tied to pipeline, with baselines, targets and sources', 'A CEO could read it in two minutes'],
      quiz: [
        Q('A CMO\'s work is best measured by', ['The pipeline and revenue it creates', 'Likes and followers alone', 'The number of posts']),
        Q('Quotas and the sales process belong mainly to which seat?', ['CRO', 'CMO', 'CTO']),
        Q('Ad money spent without knowing what works usually leads to which first deliverable?', ['A marketing audit', 'A new office', 'A product rewrite']),
        Q('A fractional CMO mainly', ['Sets strategy and leads the people and agencies', 'Posts every social post personally', 'Writes the code for the website']),
      ],
    },
    {
      id: 'role-cmo-offers', phase: 'struggle', title: 'Fractional CMO: offers, pricing and toolkit', covers: ['leadership', 'budget'],
      outcome: 'Package your CMO work into clear offers with defensible prices and a ready toolkit of templates.',
      lessons: [
        L('Four CMO offers that sell', 11, [
          'Marketing audit: a fixed-fee review over two to three weeks of positioning, channels, funnel, data and budget, ending in a scorecard and a 90-day plan. It is the easiest yes.',
          '90-day demand sprint: you set the plan and run tests with the client\'s team or agency to prove which channels work.',
          'Fractional CMO retainer: one to two days a week for six months or more, owning strategy, budget, team and reporting.',
          'Launch or rebrand project: fixed scope and date, from positioning to launch day and the review after it.',
        ], ['Write a one-line scope for each offer', 'Set the time and length of each', 'Decide which offer leads to which'],
        'Draft your offer ladder: audit, sprint, retainer and launch, with scope and length.'),
        L('Pricing your CMO offers', 10, [
          'Price the audit as a fixed fee and credit part of it against the next engagement.',
          'Price the sprint and the retainer on the value of more qualified pipeline, then check against the SIXXAB guide range and your floor per day.',
          'Keep your fee separate from the ad budget, and never take a hidden cut of media spend.',
        ], ['Estimate the value of the extra pipeline', 'Check the SIXXAB guide range for the model', 'Set your floor per day and test each price against it'],
        'Price your four offers and show the value and floor check for each.'),
        L('Your CMO toolkit', 9, [
          'Keep templates for the audit scorecard, a positioning canvas, the 90-day demand plan, a campaign brief, a funnel dashboard and a board growth update.',
          'Your personal CxO agent can draft each from client notes, and the SIXXAB marketing agents can produce first drafts of content. You edit and decide.',
          'A good toolkit lets you show a client a plan in week one.',
        ], ['List the six templates', 'Draft one template with your agent', 'Save it in your practice notes'],
        'Build your marketing audit scorecard template: areas, questions and a 1 to 5 score.'),
      ],
      assignment: 'Submit your four CMO offers with scope, length, price and value logic, plus your marketing audit scorecard template.',
      rubric: ['Each offer has a clear scope, length and price', 'Prices are anchored on value and pass the floor check', 'Fee and media budget are kept separate', 'The scorecard covers all eight CMO areas'],
      quiz: [
        Q('Which CMO offer is usually the easiest first yes?', ['A fixed-fee marketing audit', 'A 24-month retainer', 'A full rebrand']),
        Q('Your CMO fee and the client\'s ad budget should be', ['Kept separate and transparent', 'Mixed together', 'Hidden from the CEO']),
        Q('A 90-day demand sprint is mainly for', ['Proving which channels work', 'Designing a new logo', 'Hiring a sales team']),
        Q('Agent-drafted content should be', ['Edited and approved by you', 'Published as is', 'Kept secret from the client']),
      ],
    },
    {
      id: 'role-cmo-diagnostic', phase: 'scale', title: 'Fractional CMO: the marketing audit', covers: ['positioning', 'demand', 'measurement', 'budget'],
      outcome: 'Win the engagement with a two-week marketing audit that ends in a scorecard and a proposal.',
      lessons: [
        L('Discovery: the right first call', 10, [
          'Ask about revenue goals first, then where customers really come from today, then what an unpredictable pipeline costs the company.',
          'Ask for read-only access to the ad accounts, web analytics, CRM reports and email tool, plus the last 12 months of marketing spend.',
          'Close the call with a fixed-fee audit and a start date.',
        ], ['Prepare five hypotheses with your agent', 'Ask goals, gaps and impact questions', 'Agree access and the audit start date'],
        'Role-play a discovery call with the AI coach and write the recap email.'),
        L('Running the audit', 12, [
          'Score each area from 1 to 5 with evidence: positioning and message, channels, website and conversion, content, data and tracking, budget and return, team and agencies, and sales alignment.',
          'Rebuild the funnel from real numbers: visitors, leads, qualified leads, opportunities and customers, with the conversion rate between each stage.',
          'Talk to five recent customers and two lost deals. Their words often show the positioning gap.',
        ], ['Rebuild the funnel from data', 'Interview customers and lost deals', 'Score each area with evidence'],
        'Rebuild a sample funnel and find the weakest conversion step.'),
        L('From findings to a proposal', 9, [
          'Show findings as pipeline lost and money wasted, with the evidence behind each.',
          'Give three options: fix the top leaks with the current team, a 90-day demand sprint, or a fractional CMO retainer.',
          'Share it with the CEO first and then with the marketing team and agencies.',
        ], ['Write the one-page summary', 'Turn each finding into an option with cost and time', 'Propose the next engagement'],
        'Write a one-page audit summary with three options.'),
      ],
      assignment: 'Submit a full audit pack for a real or sample client: call recap, the rebuilt funnel, the scorecard with evidence, customer insights and a one-page proposal with three options.',
      rubric: ['The funnel is rebuilt from real numbers', 'Scores are backed by evidence, including customer voice', 'Findings are framed as pipeline and money', 'Options have cost, time and a clear recommendation'],
      quiz: [
        Q('In discovery, ask first about', ['Revenue goals', 'Favourite colours', 'Which social network is trending']),
        Q('The weakest point in a funnel is found by', ['Conversion rates between stages', 'Total page views', 'The number of campaigns']),
        Q('Customer and lost-deal interviews often reveal', ['The positioning gap', 'The office rent', 'Server costs']),
        Q('Audit findings are strongest when framed as', ['Pipeline lost and money wasted', 'Opinions on design', 'A list of tools']),
      ],
    },
    {
      id: 'role-cmo-plan', phase: 'success', title: 'Fractional CMO: your first 90 days', covers: ['leadership', 'demand', 'revenue'],
      outcome: 'Lead the first 90 days with a demand plan the CEO and sales agree on, and show early results.',
      lessons: [
        L('Days 1 to 30: listen and fix the leaks', 10, [
          'Meet the CEO, sales, customer success, the marketing team and agencies. Ask what a good lead looks like to each.',
          'Fix the leaks first: broken tracking, slow lead follow-up, a confusing website message, ads spending on the wrong people.',
          'Agree one shared definition of a qualified lead with sales.',
        ], ['Plan your interviews', 'List and fix the top leaks', 'Agree the qualified-lead definition with sales'],
        'Draft days 1 to 30: interviews, leaks to fix and the lead definition.'),
        L('Days 31 to 60: plan and test', 10, [
          'Publish the 90-day demand plan: target customer, message, two or three channels to test, budget and KPIs.',
          'Set the cadence: a weekly marketing standup, a weekly pipeline review with sales and a monthly CEO update.',
          'Launch the first tests with a clear hypothesis and a stop rule for each.',
        ], ['Publish the demand plan', 'Set the cadence', 'Launch the first tests'],
        'Draft days 31 to 60, including your first three tests and their stop rules.'),
        L('Days 61 to 90: double down and renew', 9, [
          'Move budget to what works and stop what does not, using the funnel numbers.',
          'Agree the 12-month marketing plan and budget with the CEO.',
          'Hold a 90-day review on the agreed KPIs and propose the next term.',
        ], ['Review test results and move budget', 'Agree the 12-month plan and budget', 'Run the 90-day review'],
        'Draft days 61 to 90 and the agenda for the 90-day review.'),
      ],
      assignment: 'Submit your full 30/60/90-day CMO plan for a sample client, with the lead definition, tests, cadence, budget and KPIs.',
      rubric: ['Starts by listening and fixing leaks', 'A shared lead definition with sales', 'Tests have a hypothesis and a stop rule', 'Ends with a measured 90-day review and a 12-month plan'],
      quiz: [
        Q('Early in the engagement, agree with sales on', ['One definition of a qualified lead', 'The office layout', 'Each other\'s salaries']),
        Q('Every marketing test should have', ['A hypothesis and a stop rule', 'An unlimited budget', 'No measurement']),
        Q('Between days 61 and 90, budget should move', ['To what the funnel shows is working', 'Evenly to every channel', 'Back to last year\'s plan']),
        Q('The first fixes are usually', ['Leaks like broken tracking and slow follow-up', 'A new logo', 'A bigger office']),
      ],
    },
    {
      id: 'role-cmo-positioning', phase: 'success', title: 'Fractional CMO: positioning, messaging and brand', covers: ['positioning'],
      outcome: 'Define who the company wins with and why, and turn it into messaging and a brand the team uses every day.',
      lessons: [
        L('Positioning that wins', 11, [
          'Positioning answers four questions: who is the best-fit customer, what problem do they have, what else would they choose, and why are we the better choice for them.',
          'Find it in the data: your best customers by revenue, retention and speed to close, and the words they use.',
          'A narrow position is easier to win and easier to remember. Grow out from a niche you lead.',
        ], ['List your best customers and what they share', 'Map the alternatives they consider', 'Write the reason you win for them'],
        'Fill in a positioning canvas for a sample company.'),
        L('Messaging people remember', 10, [
          'Lead with the customer\'s problem and the outcome, then the proof, then how it works.',
          'Write one core message and three supporting points, each with proof, and use them on the website, in ads, in sales decks and on social.',
          'Test messages with real buyers and in ads before you roll them out everywhere.',
        ], ['Write the core message', 'Add three points with proof', 'Plan a quick message test'],
        'Write a message house: core message, three pillars, proof for each.'),
        L('Brand on a budget', 9, [
          'Brand is the promise people expect you to keep. Consistency builds it faster than big spending.',
          'A simple brand guide covers voice, colours, type, logo use and a few example layouts.',
          'Rebrand only when the position has changed or the brand is holding sales back, and plan the rollout carefully.',
        ], ['Audit current brand consistency', 'Write the voice in three words with examples', 'Decide refresh, rebrand or keep'],
        'Write a one-page brand guide for a sample company.'),
      ],
      assignment: 'Submit a positioning canvas, a message house with proof, and a one-page brand guide, with the customer evidence behind them.',
      rubric: ['Best-fit customer is backed by data', 'Alternatives and the reason to win are clear', 'Messages lead with problem and outcome and carry proof', 'The brand guide is simple enough for the team to use daily'],
      quiz: [
        Q('Positioning starts with', ['Who the best-fit customer is', 'The logo colour', 'The office location']),
        Q('A strong message leads with', ['The customer\'s problem and outcome', 'The company\'s history', 'A list of features']),
        Q('Brand is built fastest by', ['Consistency', 'A big one-off campaign', 'Changing the logo often']),
        Q('Messages should be tested', ['With real buyers and in ads before rolling out', 'Never', 'Only after a full rebrand']),
      ],
    },
    {
      id: 'role-cmo-demand', phase: 'success', title: 'Fractional CMO: demand generation and channel mix', covers: ['demand', 'budget'],
      outcome: 'Build a channel mix and a testing rhythm that grow qualified pipeline at a cost the business can afford.',
      lessons: [
        L('Choosing channels', 11, [
          'Pick channels where your best-fit buyers already spend time and buy: search, paid social, LinkedIn, partners, events, outbound, communities or referrals.',
          'Most SMEs win with two or three channels done well, not ten done badly.',
          'Balance demand capture (people already looking, such as search) with demand creation (people not yet looking, such as content and social).',
        ], ['List the channels your best customers came from', 'Score channels on fit, cost and speed', 'Pick two or three to focus on'],
        'Write a channel scorecard and your pick of two or three channels.'),
        L('Campaigns and offers', 10, [
          'A campaign is one audience, one problem, one offer and one call to action across a few channels.',
          'Offers that convert for SMEs: a useful tool or checklist, a free assessment, a short demo, a case study or a webinar.',
          'Respond to every lead within minutes when you can. Speed to lead often beats more spend.',
        ], ['Write one campaign brief', 'Pick the offer and call to action', 'Set the lead follow-up rule with sales'],
        'Write a campaign brief for one audience and offer.'),
        L('Testing and scaling', 9, [
          'Run tests in short cycles with one change at a time and a set budget and stop rule.',
          'Judge channels by cost per qualified lead and pipeline created, not clicks.',
          'Scale a winner step by step, watching acquisition cost as you go, and keep a small budget for new tests.',
        ], ['Plan four tests for the next eight weeks', 'Set budgets and stop rules', 'Set up the weekly test review'],
        'Write an eight-week test plan with budgets and stop rules.'),
      ],
      assignment: 'Submit a channel scorecard, one campaign brief and an eight-week test plan with budgets, stop rules and the measures you will use.',
      rubric: ['Channels are chosen from evidence on best-fit buyers', 'Focus on two or three channels', 'Campaign has one audience, problem, offer and call to action', 'Tests are judged on qualified leads and pipeline'],
      quiz: [
        Q('Most SMEs do best with', ['Two or three channels done well', 'Ten channels at once', 'Only one post a year']),
        Q('Search ads mostly capture', ['Demand from people already looking', 'Demand from people not yet looking', 'No demand at all']),
        Q('Channels should be judged on', ['Cost per qualified lead and pipeline', 'Clicks alone', 'How fun they are']),
        Q('Fast follow-up on new leads', ['Often beats spending more', 'Does not matter', 'Annoys every buyer']),
      ],
    },
    {
      id: 'role-cmo-content', phase: 'success', title: 'Fractional CMO: content, launches and AI-powered marketing', covers: ['content', 'positioning'],
      outcome: 'Run a content and launch engine that uses AI to go faster, with a person approving everything that goes out.',
      lessons: [
        L('A content engine', 10, [
          'Start from the buyer\'s questions at each stage, from problem to choosing a supplier, and answer them better than anyone.',
          'Make one strong piece a week (an article, video or case study) and cut it into posts, emails and sales material.',
          'Customer stories and the founder\'s point of view usually beat generic content.',
        ], ['List the buyer\'s top questions by stage', 'Plan one cornerstone piece a week', 'Plan how each piece is reused'],
        'Write a four-week content calendar with reuse plans.'),
        L('Product marketing and launches', 10, [
          'Product marketing turns features into reasons to buy for each audience, and arms sales with decks, battle cards and case studies.',
          'A launch has a date, a clear audience, one message and a plan for before, on and after launch day.',
          'Measure a launch by adoption and pipeline, then hold a review.',
        ], ['Write the launch message', 'Plan before, on and after launch day', 'Set launch success measures'],
        'Write a one-page launch plan for a sample feature or offer.'),
        L('AI in marketing, with guardrails', 9, [
          'AI can draft copy, cut long content into short pieces, make ad variations and summarise customer calls, so a small team can do much more.',
          'Keep a person approving anything published, check facts and claims, and follow advertising rules and platform policies.',
          'Do not paste customer personal data into tools without permission, and keep the brand voice guide in every prompt.',
        ], ['Pick three AI uses for the team', 'Write the approval step', 'Write the AI rules for content'],
        'Write one-page AI marketing rules for a sample team.'),
      ],
      assignment: 'Submit a four-week content calendar with reuse plans, a one-page launch plan, and one-page AI marketing rules with the approval step.',
      rubric: ['Content answers real buyer questions by stage', 'Each cornerstone piece is reused across channels', 'The launch plan covers before, on and after with measures', 'A person approves everything published, and data rules are clear'],
      quiz: [
        Q('Content ideas should come from', ['The buyer\'s questions at each stage', 'Whatever is trending today', 'The longest blog posts competitors wrote']),
        Q('Before AI-drafted content is published', ['A person checks and approves it', 'It goes out automatically', 'It is hidden from the brand guide']),
        Q('A launch should be measured by', ['Adoption and pipeline', 'The number of slides', 'Party attendance']),
        Q('Product marketing arms sales with', ['Decks, battle cards and case studies', 'Server access', 'Payroll data']),
      ],
    },
    {
      id: 'role-cmo-measure', phase: 'success', title: 'Fractional CMO: marketing data, attribution and budget', covers: ['measurement', 'budget'],
      outcome: 'Measure marketing with a funnel dashboard and manage the budget on acquisition cost and payback.',
      lessons: [
        L('Tracking and the funnel dashboard', 10, [
          'Get the basics right: web analytics, conversion tracking on forms and calls, campaign tags on links, and every lead in the CRM with its source.',
          'One dashboard: leads, qualified leads, opportunities, customers and revenue by channel, with conversion rates and the trend.',
          'Agree with sales on the stage definitions so the numbers match.',
        ], ['Check the tracking basics', 'Build the funnel dashboard', 'Agree stage definitions with sales'],
        'Design a one-page funnel dashboard for a sample company.'),
        L('Attribution without the drama', 10, [
          'No attribution model is perfect. Use a simple one consistently and look at trends.',
          'Add a "How did you hear about us?" question to forms and sales calls. Self-reported sources catch what tools miss.',
          'For big decisions, run holdout or on-off tests rather than trusting a single report.',
        ], ['Pick a simple attribution model', 'Add the self-reported source question', 'Plan one holdout test'],
        'Write your attribution approach on half a page.'),
        L('Budget, acquisition cost and payback', 9, [
          'Customer acquisition cost is total sales and marketing spend divided by new customers. Payback is how many months of gross margin it takes to earn that back.',
          'Set the budget from the revenue goal working back through the funnel, then check payback is acceptable to the CEO and the CFO.',
          'Review spend monthly and move it to the channels with the best cost per qualified lead and pipeline.',
        ], ['Work out acquisition cost and payback', 'Build the budget from the revenue goal', 'Set the monthly budget review'],
        'Build a reverse-funnel budget for a sample revenue goal.'),
      ],
      assignment: 'Submit a funnel dashboard design, your attribution approach, and a reverse-funnel budget with acquisition cost and payback.',
      rubric: ['Tracking basics are covered and every lead has a source', 'The dashboard matches sales stage definitions', 'Attribution is simple, consistent and checked with tests', 'The budget works back from the revenue goal with payback shown'],
      quiz: [
        Q('Customer acquisition cost is', ['Sales and marketing spend divided by new customers', 'The price of one ad', 'Revenue divided by employees']),
        Q('Self-reported "How did you hear about us?" answers help', ['Catch sources that tracking tools miss', 'Replace all tracking', 'Slow down sales']),
        Q('A marketing budget is best built', ['Back from the revenue goal through the funnel', 'As a random share of last year', 'From what competitors say they spend']),
        Q('Funnel numbers match sales numbers when', ['Both teams agree the stage definitions', 'Each team uses its own words', 'Nobody tracks sources']),
      ],
    },
    {
      id: 'role-cmo-team', phase: 'success', title: 'Fractional CMO: team, agencies and sales alignment', covers: ['people', 'revenue', 'budget'],
      outcome: 'Shape and lead the marketing team and agencies, and run one shared funnel with sales and customer success.',
      lessons: [
        L('Team shape and hiring', 10, [
          'A small marketing team usually needs a generalist marketing manager first, then specialists for the channels that work.',
          'Hire with a scorecard: first-year outcomes, skills and a practical task such as a campaign brief.',
          'Coach a marketing lead so the company does not depend on you.',
        ], ['Map who does what today', 'Design the target team', 'Write a scorecard for the first hire'],
        'Write the target marketing team and a scorecard for the next hire.'),
        L('Agencies and freelancers', 10, [
          'Use agencies for specialist skills or scale, and keep strategy, positioning and data ownership in-house.',
          'The client owns the ad accounts, analytics, website and creative files. Agencies get access, not ownership.',
          'Brief agencies well and review them monthly on agreed measures, not on activity reports.',
        ], ['Check who owns accounts and files', 'Review agency scopes and measures', 'Set up the monthly agency review'],
        'Write a one-page agency review with three changes you would make.'),
        L('One funnel with sales and success', 9, [
          'Agree a service level with sales: what marketing hands over, how fast sales follows up, and what happens to leads that are not ready.',
          'Hold a weekly pipeline meeting with sales on the same dashboard.',
          'Work with customer success on onboarding, referrals, reviews and case studies. Retention and expansion are growth too.',
        ], ['Write the marketing and sales service level', 'Set up the weekly pipeline meeting', 'Plan one referral or case study programme'],
        'Write the marketing and sales service level for a sample company.'),
      ],
      assignment: 'Submit a target marketing team with a hiring scorecard, an agency review, and a marketing and sales service level agreement.',
      rubric: ['The team plan fits the stage and the channels that work', 'The client owns accounts, data and files', 'Agencies are reviewed on agreed measures', 'Clear hand-off, follow-up speed and recycling rules with sales'],
      quiz: [
        Q('Who should own the ad accounts and analytics?', ['The client', 'The agency', 'The freelancer who set them up']),
        Q('A small marketing team usually hires first', ['A generalist marketing manager', 'Five specialists', 'A brand ambassador']),
        Q('A service level with sales defines', ['Hand-off, follow-up speed and what happens to unready leads', 'Office hours', 'Holiday cover']),
        Q('Customer success helps growth through', ['Referrals, reviews, case studies and retention', 'Server upgrades', 'Tax filings']),
      ],
    },
    {
      id: 'role-cmo-board', phase: 'significance', title: 'Fractional CMO: the growth story and running several clients', covers: ['leadership', 'revenue', 'budget'],
      outcome: 'Tell the growth story at board level, and run 3 to 5 CMO clients without dropping any.',
      lessons: [
        L('The board growth update', 10, [
          'Boards want to know: is the pipeline on track, what is it costing, what is working, what are the risks, and what do you need.',
          'One page: pipeline against target, acquisition cost and payback trend, channel results, top risks and decisions needed.',
          'Speak in revenue and payback, not impressions.',
        ], ['Use the one-page structure', 'Turn marketing numbers into revenue terms', 'Name the decision you need'],
        'Write a one-page board growth update for a sample client.'),
        L('Marketing for a raise or a sale', 10, [
          'Investors look for a repeatable way to win customers: steady acquisition cost, sound payback, clear positioning and a growing pipeline.',
          'Prepare the evidence: 12 months of funnel data by channel, cohorts, customer stories and the plan for the money raised.',
          'Never overstate results. Investors check the numbers.',
        ], ['List what investors will ask about marketing', 'Prepare the funnel and cohort evidence', 'Write the use-of-funds marketing plan'],
        'Write the marketing section of a sample investor pack.'),
        L('Running 3 to 5 CMO clients', 9, [
          'Give each client fixed days and a fixed cadence, and keep client notes current so you can switch context fast.',
          'Use your agent and the SIXXAB marketing agents for first drafts and reports. Keep your time for strategy, people and decisions.',
          'Plan your exit from day one: build a marketing lead, write things down, and help hire a full-time CMO when the company is ready.',
        ], ['Plan your week across clients', 'Set up a notes template for each client', 'Write a handover plan'],
        'Draw your week across four clients and write a handover checklist.'),
      ],
      assignment: 'Submit a one-page board growth update, the marketing section of an investor pack, and your multi-client calendar with a handover plan.',
      rubric: ['The board update covers pipeline, cost, results, risks and decisions', 'Investor evidence is factual and complete', 'The calendar is realistic for 3 to 5 clients', 'The handover leaves the company stronger without you'],
      quiz: [
        Q('A board growth update speaks mainly in', ['Pipeline, revenue and payback', 'Impressions and likes', 'Fonts and colours']),
        Q('Investors look for marketing that is', ['Repeatable, with steady acquisition cost', 'Viral once', 'Mostly brand awareness']),
        Q('Marketing results in an investor pack should be', ['Factual and checkable', 'Rounded up generously', 'Left out']),
        Q('From day one, a fractional CMO plans', ['The exit and handover', 'To stay forever', 'To keep all knowledge in their head']),
      ],
    },
    {
      id: 'role-cmo-case', phase: 'sixxab', title: 'Fractional CMO: capstone engagement and final exam', covers: ['positioning', 'demand', 'content', 'measurement', 'budget', 'people', 'revenue', 'leadership'], capstone: true,
      outcome: 'Show you can run a full fractional CMO engagement, from first call to the day-90 board update.',
      lessons: [
        L('The case: BrightDesk Software', 10, [
          'BrightDesk Software (a made-up company) has 45 people and sells booking software to clinics. Leads swing month to month, half the ad budget goes to broad paid social, and sales says most marketing leads are poor.',
          'There is one marketing coordinator and an ad agency on a retainer. Nobody can say which channel brings paying customers.',
          'The CEO wants predictable pipeline and is planning a launch for dental clinics in four months. You have been offered an audit that may become a retainer.',
        ], ['Read the case and its numbers', 'List what you need to learn first', 'Write your first-call questions'],
        'Write the ten questions you would ask in the first week.'),
        L('Your diagnosis and plan', 12, [
          'Use your audit scorecard across all eight CMO areas and rebuild the funnel.',
          'Look for root causes such as no qualified-lead definition, weak positioning for clinics, untracked sources and an agency judged on clicks.',
          'Turn them into a 90-day plan, a dental launch plan and a 12-month budget with KPIs.',
        ], ['Score the eight areas and rebuild the funnel', 'Name the root causes', 'Write the 90-day plan, launch plan and budget'],
        'Write your scorecard and 90-day plan.'),
        L('Your board story', 9, [
          'Show how pipeline, acquisition cost and payback improve over the 90 days and the year.',
          'Write the board growth update you would present on day 90.',
          'Propose the next engagement and price it.',
        ], ['Write the day-90 board update', 'Show the pipeline and payback plan', 'Propose and price the next term'],
        'Write the day-90 board update.'),
      ],
      assignment: 'Submit the capstone pack: first-week questions, an eight-area scorecard with the rebuilt funnel, root causes, a 90-day plan, the dental launch plan, a 12-month budget with KPIs, the day-90 board update, and a priced proposal for the next term.',
      rubric: ['Covers all eight CMO responsibility areas', 'Root causes link to the plan, the budget and the KPIs', 'Positioning for clinics is backed by customer evidence', 'The proposal is priced on value and passes the floor check', 'Shows judgement: what to do first and what to stop'],
      quiz: [
        Q('Sales says BrightDesk\'s marketing leads are poor. Your first move is to', ['Agree a qualified-lead definition with sales', 'Double the ad budget', 'Change the logo']),
        Q('Nobody knows which channel brings paying customers. A good first fix is', ['Source tracking in the CRM plus a self-reported source question', 'Stopping all marketing', 'Asking the agency for more clicks']),
        Q('Half the budget is on broad paid social. You should', ['Test it against focused channels and move spend to what creates pipeline', 'Keep it because it has the most reach', 'Move it all to billboards']),
        Q('The agency should be judged on', ['Agreed pipeline measures', 'Clicks and impressions', 'The length of its reports']),
        Q('The dental clinic launch needs', ['One audience, one message and a before, on and after plan', 'Every message at once', 'No measurement']),
        Q('The best first offer to BrightDesk is', ['A fixed-fee marketing audit', 'A 24-month retainer', 'Free work']),
      ],
    },
  ],
};

export const ROLE_COURSES: RoleCourse[] = [CTO, CMO];
export const courseFor = (role: string) => ROLE_COURSES.find((c) => c.role === role) ?? null;

/** What the portal shows above a role track: the course map, outcomes and how each responsibility is taught. */
export interface CourseOverview {
  role: string; title: string; summary: string; forWho: string; outcomes: string[]; badge: string;
  modules: number; lessons: number; minutes: number;
  responsibilities: (Responsibility & { modules: string[] })[];
  phases: { phase: string; modules: string[] }[];
}

export function courseOverview(c: RoleCourse): CourseOverview {
  const phases: { phase: string; modules: string[] }[] = [];
  for (const m of c.modules) {
    const p = phases.find((x) => x.phase === m.phase);
    if (p) p.modules.push(m.id); else phases.push({ phase: m.phase, modules: [m.id] });
  }
  return {
    role: c.role, title: c.title, summary: c.summary, forWho: c.forWho, outcomes: c.outcomes, badge: c.badge,
    modules: c.modules.length,
    lessons: c.modules.reduce((n, m) => n + m.lessons.length, 0),
    minutes: c.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.minutes, 0), 0),
    responsibilities: c.responsibilities.map((r) => ({ ...r, modules: c.modules.filter((m) => m.covers.includes(r.id)).map((m) => m.id) })),
    phases,
  };
}
