# SIXXAB Estates (sixxab.ai/estates)

Homes, builders, partners and deals for Maharashtra. No new database tables, secrets or paid services: records are audit events in the CxO Network home org, and each request also becomes a CRM lead.

| Part | File |
| --- | --- |
| Rules and gates | `core/estates.ts` |
| API | `server/routes/estates.ts` (`/api/estates`) |
| Market analysis and land sums | `core/estates-market.ts`; published facts with sources in `content/estates/facts.json` |
| Agent team and work queue | `core/estates-agents.ts` |
| Lead reader, scoring, drafts, checks, rent sums | `core/estates-assist.ts` (rules only, runs in the browser) |
| Lead import, contact log, rentals, staff | `core/estates-ops.ts` |
| Developers and investing companies from public sources, each with its link | `content/estates/companies.json` |
| Free features on the front page | `content/estates/featured.json`, posters in `content/estates/art/` (original drawings; swap for a builder's photo only with its written permission) |
| Browser app | `src/entries/estates.js` |
| Projects, legal drafts, launch switch | `content/estates/` |
| Build and city pages | `scripts/build-estates.mjs` (`npm run build:estates`, also part of `npm run build`) |
| Tests | `tests/estates.test.ts`, `tests/estates-market.test.ts`, `tests/estates-platform.test.ts`, `node --import tsx tests/estates-e2e.ts` |

## Other states
Each state is a file in `content/estates/more/` plus a line in `site.json` (`more`), kept apart from Maharashtra because its licence and facts differ. Karnataka comes from github.com/Vonter/karnataka-rera-projects (Open Database License 1.0): credit it, link the licence, and keep our shortened files downloadable. Refresh: `python3 scripts/import-karnataka.py <rera-projects.csv.zip> <today>`, then update `read`. These rows have no sales, prices or missed reports, and the app says so. No visits, deals or ads there until we hold that state's agent registration. Do not load a list whose owner gives no licence.

## Cities
`content/estates/cities.json` holds the tiers: 1 and 2 are the central government's X and Y classes for house rent allowance (O.M. 2/5/2017-E.II(B), 7 July 2017), 3 is our pick, 4 is global: requests only, from people abroad buying in India or people in India buying abroad. We hold no foreign licence, so an introduction there goes only to a locally licensed agent. Have the lawyer check foreign privacy rules before advertising there. `city-builders.json` holds builder companies named in a public list, each with its link: companies only, no contact details. A search for a known city without projects says so and takes the request.

## Construction
`#build` plans cost and takes requests (role `build`). Sums and stage shares: `core/estates-build.ts`; rates with sources: `content/estates/build-rates.json` (30 Indian cities from InfraLens, 13 world cities from Turner & Townsend, whose figure averages all building types). A city without a published rate shows none: never fill one in by guess, and never mix survey years. Firms ask to join under My dashboard, Construction firm, and show only after review. Jobs (`estates.job`) live under the Construction tab: no stage or payment is recorded before a signed contract. SIXXAB is not the builder and holds no licence abroad.

## Dream home
`#dream` is the six-step journey, using the money.sixxab.com stage names. Words, coach questions and social links: `content/estates/dream.json`. Sums: `core/estates-dream.ts`. `/estates/dream-home` is the same six steps as plain HTML with a share picture: every share button points there. Numbers typed into the plan are never stored; step ticks stay in the browser. The order (debt, six months saved, deposit, a payment within a quarter of pay) is common money teaching: do not use another teacher's name, brand or step names on the page. Offers arrive as ordinary requests that start with "Free".

## Record and guides
"Check a project" reads each register fact as a buying step: `core/estates-record.ts`. "What can you ask for?" compares work done with time used and share sold, then writes a first message: `core/estates-deal.ts`. The buyer types the work done, because our list does not hold it. Neither says a project is safe or forecasts a discount, and a project 30 points behind gets a warning.

`scripts/estates-guides.mjs` writes `/estates/read-the-record`, `/estates/pune-premium-report` and `/estates/indians-abroad`. Figures come from the project list at build time. They name no project or builder, so search engines may list them. An area needs 5 priced projects. The list starts in August 2025, so say "new projects" when quoting its delay figures. Check the rules on the abroad page every three months.

Six tool pages (`/estates/when-to-pay-the-builder`, `rent-or-buy`, `finish-home-loan-early`, `rent-agreement-cost`, `house-construction-cost`, `check-a-property-advert`) come from `core/estates-tool-pages.ts`. Their examples use the tools' own sums. `/estates?tool=pay|rent|early|lease|ad#tools` opens Tools at that card.

## Launch
1. Merge. The pages work but stay out of search.
2. Sign in with an address in `ADMIN_EMAILS`, open My dashboard, then Launch checks. Rent and resale open after the lawyer and privacy checks. Builder projects also need our MahaRERA agent number.
3. Set `"public": true` in `content/estates/site.json`, build and deploy: search engines may then list the city pages.
4. Optional: add `estates.sixxab.ai` to the Vercel project. The redirect is ready.

`site.json` also holds `open`, the pages search engines may list before the site is public (none may name a project), and `features`, which shows the free Pune features. Keep `features` off until the lawyer has checked them: MahaRERA treats free adverts as adverts.

## Agencies
An agency asks for a desk under My dashboard, Agency desk. A SIXXAB admin switches it on with a plan and an end date under Agencies. Its records live in its own workspace and CRM. `/estates?agency=<slug>` is its public page. Billing is manual. The owner adds staff by email under Agency desk (seats: solo 2, pilot 5, team 10, managed 25, owner included). Staff open the same desk but cannot change its settings or staff.

## Known limits
- Market figures cover active projects registered from August 2025 to December 2026, not older stock or private resales. Refresh `facts.json` monthly: each fact is dated by its source.
- The agents only draft. A drafted message opens in the person's own WhatsApp; automatic WhatsApp or calls need a provider account and are not connected.
- "Run with AI" posts to `/api/agents` and uses AI credit. Everything else runs on rules at no cost.
- The company list is register promoters, plus `companies.json`, plus what each desk adds (`estates.company`). It holds companies only: private investors join through the investor form with consent. Never load a list of private people.
- Leads are pasted or uploaded, not pulled from portals. Rent is recorded, not collected.
- Payment stage limits after the first 10% follow the model agreement for sale: have the lawyer confirm them.
- The project list is a snapshot from 24 December 2026. The register's website blocks automated visits, so refresh it from an official export, not a crawler. Update `asOf` in `site.json` with it.
- Withdrawing hides a person's details in Estates, but `audit_log` is append-only and the CRM lead stays. Full erasure needs a separate contacts table before India's data rules take full effect on 13 May 2027.
- Vercel's free Hobby plan is for non-commercial use.

## Languages
The header offers English, Hindi and Marathi. `src/entries/estates-lang.js` swaps the words after each page is drawn, so page code stays in English. The words are in `content/estates/i18n/hi.json` and `mr.json`: the English text without its last full stop, with `#` for each number and `*` for a name. Write `#1`, `#2` when a sentence needs the numbers in another order. Text with no entry stays in English. When you change English text, change its entry too; `tests/estates-i18n.test.ts` checks that both lists match. Names and words that people or registers supplied must go through `raw()` in `estates.js` (or carry `translate="no"`), so they are never translated. The terms and privacy pages stay in English until a lawyer approves a translation. The consent sentence is shown in the chosen language, but the record keeps the English text.
