# SIXXAB Local (sixxab.ai/local)

Twelve neighbourhood services that start in Pimple Saudagar, Wakad and Hinjewadi: ironing, daily home help (Haatbhar), society water, society waste, home watch, career switch, front desk, society office, factory quotes, society energy, maker lab and parent care. **Demo**: the pages are out of search and take no requests.

| Part | File |
| --- | --- |
| Services, prices, sums, areas, advert checker | `core/local.ts` |
| Portal records and gates | `core/local-desk.ts` (audit events in the network home org) |
| API | `server/routes/local.ts` (`/api/local`) |
| Page words, 12 languages | `content/local/lang/*.json` (full: en, hi, mr; short: the other nine) |
| Drawings, page builder, styles | `scripts/local-art.mjs`, `scripts/build-local.mjs`, `content/local/style.css` |
| Page script, portal, portal words | `src/entries/local.js`, `src/entries/local-desk.js`, `src/entries/local-desk-words.js` |
| Region | `supabase/migrations/0009_sixxab_local_region.sql` |
| Tests | `tests/local.test.ts`, `tests/local-route.test.ts` |

Pages: `/local`, `/local/problems` (en, hi, mr; words and sources in `content/local/problems.json`, no form), `/local/<service>`, `/local/<service>/<language>`. Portal: `/local/desk`.

## How a request reaches SIXXAB
1. A person fills in a page or the portal. `/api/local` refuses it unless the service is open **and** all six India launch checks are ticked.
2. Name and phone go to the shared erasable table (`core/sector-kit.ts`). The SIXXAB CRM gets a lead in the `SIXXAB Local` line.
3. The portal keeps the job with the contact row's id only. The log can never be changed, so it holds no name, phone or free text.
4. SIXXAB moves the job: asked, visit, quote, running, finished. Outside work needs an approved partner.

## Erasing a person
On the owner's board, "People who asked" lists every request, from the pages and the portal. Erasing one clears the CRM lead, then every row linked to it. If the CRM fails, nothing else changes and you can try again. People who share a phone or email share a lead, so they are erased together.

## Rules
- Strangers share one limit (30 an hour, 200 a day). Signed-in people have 10 jobs or offers a day each, and 150 an hour between them. A burst of requests sent at the same moment can pass every one of these limits, so a firewall rate rule for `/api/local` is needed before the forms open.
- Haatbhar (home help) is locked in `core/local.ts`. Introducing helpers to homes may need registration under the Maharashtra Private Placement Agencies (Regulation) Act, 2025. Remove the lock only with a lawyer's written advice. Its own words are in `content/local/haatbhar.json`.
- Parent care never opens here. It needs a licensed partner and 24-hour cover, and health requests belong in SIXXAB Health.
- Maker lab takes requests from a parent or guardian only.
- No money moves here and no message is sent on its own.
- A calculator shows the visitor's own cost or a rule, never a promised saving.
- Prices are proposals (31 December 2026). The solar subsidy page must be checked after 31 March 2027.

## Before launch
1. Run migrations 0003 and 0009 in the main Supabase project.
2. A lawyer agrees the terms, notice, refund and grievance words; the owner ticks the six checks on the board and opens India.
3. Native speakers read all twelve languages. The consent words exist in English, Hindi and Marathi only.
4. Check the trade marks for "Kadak Press" and "Haatbhar", both working names.
5. Open one service on the portal's board.

Private preview: `node scripts/build-local.mjs --flat <folder>`, then serve the folder.
