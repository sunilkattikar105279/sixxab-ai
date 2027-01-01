# The SIXXAB platform standard

Every sector platform built on the SIXXAB Estates model (Estates, Tech, Health, Agri, Finserv, Bazaar, Campus, and the
ones to come: Energy, Labs, Freight, Skills, Kitchens, Junction) follows one process of fourteen steps. The list of
sectors, each step's status and the note on anything not done live in `core/sectors.ts`. `tests/sectors.test.ts` fails
the build when a sector skips a step that must be done now.

| # | Step | What it means |
| --- | --- | --- |
| 1 | Master and prospects | A CRM business line (`core/business-line.ts`, niche prefix "SIXXAB Name:") and a prospect list |
| 2 | Site and switches | `/name` with `public` and `liveRecords` in `content/name/site.json`; out of search, with the shared "not open yet" page (`scripts/sector-closed.mjs`) until launch |
| 3 | Rules pack | A pack per state or country: open, licence first, lawyer first or never; plus an advert checker |
| 4 | Server and sign-in | A signed-in `/api/name` with desks per role; rules on the server and in Postgres triggers |
| 5 | Erasable contacts | Names and phones in a table that can be erased, never in `audit_log` |
| 6 | Agent team | Agents in `core/agents.ts` so they can run; drafts only |
| 7 | Dashboards | A dashboard per role and an admin page with the six launch checks |
| 8 | Growth hooks | Home card (`src/app/Home.tsx`), live dashboard counts (`core/pulse.ts`), one-click ads and outreach presets (`core/oneclick.ts`, `core/oneclick-outreach.ts`), enquiries as CRM leads (`recordEnquiry` with the line's `niche`), a landing tile once open |
| 9 | Languages | English, Hindi and Marathi |
| 10 | Design | The brand rules (Astryx, Hallmark, Hairline, Unslop; 21st.dev once its key is in) and the ad poster frame |
| 11 | Data | Public sources with their licences, no personal names or phone numbers |
| 12 | Docs, tests and launch | `docs/name.md` and `tests/name.test.ts`, then lawyer and privacy checks, a pilot, and the public switch |
| 13 | 6S stages | What the platform gives its paying businesses at each 6S stage (Startup $0, Struggle $10K, Scale $50K, Success $100K, Significance $1M, SIXXAB $10M a month): `sixS` in `core/sectors.ts`, shown by the 6S button on each Home card and on the platform page (Estates: For builders) |
| 14 | Brand, catalogue and payment | Its own mark and name; a catalogue priced on the server; orders a person confirms before anyone pays; a hosted payment page; refunds noted on the board. Homsaya is the pattern (`core/local-catalog.ts`, `core/local-pay.ts`, `core/pay-page.ts`, `src/entries/shop-kit.js`) |

What each project may and may not charge for is in its step 14 note in `core/sectors.ts`.

## Adding a new sector
1. Add it to `SECTORS` in `core/sectors.ts` with an honest status and a note for every step not done.
2. Run `npm test`: `tests/sectors.test.ts` lists what is missing (line, presets, doc, rules file, app, content, tests, closed page).
3. Add each missing piece, then run the test again.
