# SIXXAB Local (sixxab.ai/local)

Twelve neighbourhood services that start in Pimple Saudagar, Wakad and Hinjewadi: ironing, daily home help (Homsaya), society water, society waste, home watch, career switch, front desk, society office, factory quotes, society energy, maker lab and parent care. **Demo**: the pages are out of search and take no requests.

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

Pages: `/local`, `/local/problems` (en, hi, mr; words, sources, stock photos and the AI lines in `content/local/problems.json`, no form; the home page shows the same eight), `/local/<service>`, `/local/<service>/<language>`. Each service's own portal: `/local/<service>/shop` (en, hi, mr). Ordering, following, providing and the owner's Control: `/local/app`. Launch checks, switches and the contact list: `/local/desk` (SIXXAB only; others are sent to the app).

## How a request reaches SIXXAB
1. A person fills in a page or the portal. `/api/local` refuses it unless the service is open **and** all six India launch checks are ticked.
2. Name and phone go to the shared erasable table (`core/sector-kit.ts`). The SIXXAB CRM gets a lead in the `SIXXAB Local` line.
3. The portal keeps the job with the contact row's id only. The log can never be changed, so it holds no name, phone or free text.
4. An order with a day runs on the autopilot (below). Outside work needs an approved partner.

## Catalogue, orders and payment
- The brand is Homsaya. Each service is "Homsaya X" with its own mark (`mark()` in `scripts/local-art.mjs`). The CRM line stays `SIXXAB Local`.
- Items and prices are in `core/local-catalog.ts`. The server prices every order from that file. An item with no price is quoted after a call.
- Nobody can pay before the amount is confirmed: at once for list prices, by SIXXAB for the rest.
- Payment opens Razorpay's own page, so no card detail reaches this site. It needs the Razorpay keys in Vercel, India open with "pay" ticked, and the service open. Live keys also need `PAYMENTS_LIVE=yes`.
- An order counts as paid only when Razorpay confirms our own link, for that order, in rupees, for the exact amount. A return to the site is not proof. Turn on the `payment_link.paid` webhook event so a closed browser still counts.
- A payment page shuts after 24 hours, when the order is stopped, or when that service is closed. Closing all of India does not cancel open pages, so close each service first. A new page is made only after the old one is shut.
- Test keys record "Test payment. No money moved". That stops counting once live keys are in.
- A paid order that is stopped shows "Refund being arranged". Refund it in Razorpay, then note the `rfnd_` number on Control. The site never sends a refund.
- Homsaya Help and Homsaya Care show their catalogue but take no order.

## The autopilot (`core/fulfil.ts`, `core/local-desk.ts#runAutopilot`)

Orders with a day (`job.on`) run by themselves. Orders from before it keep the hand-moved stages on `/local/desk`.

1. **Choose and book.** The web catalogue keeps the basket for the tab and opens `/local/app?buy=<service>`. The app asks for address, day and one of four time windows, at least 2 hours and at most 30 days ahead.
2. **Price.** List prices are confirmed at once. Anything with no list price waits for the owner (`price`), then for the customer's yes (`agree`).
3. **Provider.** The best approved provider is asked: same service, covers the area, free that day, not away, in good standing, not asked already. Stars count most, then how full the day is. They have one hour (8 am to 9 pm). No answer or a no goes to the next.
4. **Work.** Accept, on the way, start with the customer's 4-digit code (5 tries), finish, paid in cash or UPI (`cash`) or online, rated.
5. **Wrong turns.** "Nobody came" after the window replaces the provider and counts a no-show. Work that is not right goes to the provider for two days first. Money, safety and "talk to a person" go to the owner at once. Three no-shows in 30 days, or under 3 stars after 5 ratings, pauses a provider.

It uses fixed rules, no AI, and each act has an id made from the order and its turn, so it is saved once however many people load the app. It runs on every visit to a Homsaya page that loads `/api/local` (signed in or not), after every change, each morning, and with the post scheduler (`/api/cron-briefing?only=posts`). That scheduler is set for every ten minutes, but GitHub has run it only every 4 to 8 hours, so with no visitors an order can still wait. The owner's switch and share (0 to 30%, default 0) are on the Control tab. The share is only shown to the provider; the app moves no money.

**Control** lists only what needs a person (`attention`). SIXXAB still approves every provider once. `career`, `frontdesk`, `office` and `factory` are done by SIXXAB's own team, so those orders wait on Control.

**Who sees whom** (`core/local-people.ts`): names, phones and addresses stay in the erasable contact table. A provider sees them only after accepting, until two days after the work. The start code is shown only to the customer. The consent saved with each request says so.

**Support agent** (`core/local-support.ts`): answers about a person's own orders from facts and written rules, in their language. No tools, nothing stored, no contact details sent to the model, 30 questions a person a day and 1,000 in all. It can only point to one of our own buttons.

**Emails** (`core/local-mail.ts`): fixed texts about a person's own order, to the address they signed in with. Without `MAIL_FROM` on a verified Resend domain they reach only the Resend account owner.

## One app for the household (`core/household.ts`)
The app's first screen is arranged by who a service is for: home, kids, women, men, parents, society, city, business. It shows the twelve Homsaya services, then seventeen everyday needs. Each need names the kind of local business that will serve it (the eleven kinds in `core/smb-packs.ts`). A need is not for sale yet. A signed-in person can say "I want this" for their area. Each person counts once for a need: the row's id is a one-way code made from the account and the need, and the row names no account. SIXXAB sees counts by need and area and brings in businesses where the count is highest. These rows are read apart from orders and payments. Nothing is sold, so this works before the launch checks; it takes no name, phone or message.

Not built yet: booking a local business from the app, business profiles for customers, society groups, reviews.

## Erasing a person
On the owner's board, "People who asked" lists every request, from the pages and the portal. Erasing one clears the CRM lead, then every row linked to it. If the CRM fails, nothing else changes and you can try again. People who share a phone or email share a lead, so they are erased together.

## Rules
- Strangers share one limit (30 an hour, 200 a day). Signed-in people have 10 jobs or offers a day each, and 150 an hour between them. A burst of requests sent at the same moment can pass every one of these limits, so a firewall rate rule for `/api/local` is needed before the forms open.
- Homsaya Help (home help, id `homsaya`) is locked in `core/local.ts`. Introducing helpers to homes may need registration under the Maharashtra Private Placement Agencies (Regulation) Act, 2025. Remove the lock only with a lawyer's written advice. Its own words are in `content/local/homsaya.json`.
- Parent care never opens here. It needs a licensed partner and 24-hour cover, and health requests belong in SIXXAB Health.
- Maker lab takes requests from a parent or guardian only.
- The only messages sent on their own are the fixed emails about a person’s own order (`core/local-mail.ts`) and an alert to SIXXAB. Nothing promotional is ever sent on its own.
- A calculator shows the visitor's own cost or a rule, never a promised saving.
- Prices are proposals (31 December 2026). The solar subsidy page must be checked after 31 March 2027.

## Before launch
1. Run migrations 0003 and 0009 in the main Supabase project.
2. A lawyer agrees the terms, notice, refund and grievance words; the owner ticks the six checks on the board and opens India.
3. Native speakers read all twelve languages. The consent words exist in English, Hindi and Marathi only.
4. Check the trade mark for "Homsaya" in every class these services fall in. It is a working name.
5. Open one service on the portal's board.

Private preview: `node scripts/build-local.mjs --flat <folder>`, then serve the folder.
