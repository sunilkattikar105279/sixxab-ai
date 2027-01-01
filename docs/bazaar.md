# SIXXAB Bazaar (sixxab.ai/bazaar)

A retail and wholesale trade platform: a directory, buying requests with quotes compared on true cost, a stock and credit desk, checked shop campaigns and a wholesaler desk. India first. **Not open**: a landing page and a catalogue of six monthly plans are published in English, Hindi and Marathi. Nobody can order or pay yet.

| Part | File |
| --- | --- |
| Trade models, fee test, landed cost, reorder, matching, advert checker, agents, work queue | `core/bazaar.ts` |
| Search wording | `core/bazaar-search.ts` |
| Desks: who sees and does what | `core/bazaar-desk.ts`, store in `core/bazaar-store.ts` |
| Words for reminders and campaigns, fixed or by Claude | `core/bazaar-writer.ts` |
| Books, jobs, drafts and approvals | `core/bazaar-approvals.ts`, input checks in `core/bazaar-input.ts` |
| Endpoint | `server/routes/bazaar.ts` (`/api/bazaar`) |
| Database and its rules | `supabase/migrations/0004_sixxab_bazaar_desks.sql`, `0006_sixxab_bazaar_approvals.sql`, `0008_sixxab_bazaar_ai.sql` |
| Desk page (sign-in) | `src/entries/bazaar-desk.js`, `src/entries/bazaar-work.js`, at `/bazaar/desk` |
| Browser app (sample records, no server) | `src/entries/bazaar.js`, `content/bazaar/preview.html`, `content/bazaar/sample.js` |
| Listings | `content/bazaar/{brands,markets,meta}.json` |
| Switches | `content/bazaar/site.json` |
| Build | `scripts/build-bazaar.mjs` (`npm run build:bazaar`, also part of `npm run build`) |
| Tests | `tests/bazaar.test.ts`, `tests/bazaar-desk.test.ts`, `tests/bazaar-approvals.test.ts`, `tests/bazaar-writer.test.ts`; database rules: `tests/bazaar-db.test.sql`, `tests/bazaar-approvals-db.test.sql` |

See it: `node scripts/build-bazaar.mjs --preview`, `node scripts/dev-server.mjs 4173`, open `/bazaar`. Run `npm run build:bazaar` again before you commit.

## Landing page, catalogue and payment
- `/bazaar` and `/bazaar/shop` are built by `scripts/sector-site.mjs`. Words: `content/bazaar/landing.json`. Plans and prices: `core/sector-catalog.ts`. Orders: `core/sector-shop.ts` and `/api/shop?s=bazaar`. Payment: `core/pay-page.ts`, shared with Homsaya.
- The prices come from the earlier draft in `src/entries/bazaar.js` and are proposals. An accountant must say whether GST is included.
- A customer orders, SIXXAB confirms the amount on the board, the customer pays on Razorpay's page, SIXXAB sets up the desk. Plans do not renew by themselves.
- To open: finish the six launch checks at `/bazaar/desk`, add the Razorpay keys in Vercel, then switch orders on in the board at `/bazaar/shop`. That order matters: opening India also lets real desks in.
- These payments are for SIXXAB's own service. Money for goods still never passes through SIXXAB.

To add another project: one entry in `core/sector-catalog.ts`, its roles in `core/sector-kit.ts`, a `landing.json`, and a call to `buildSectorSite`.

## The desks (/bazaar/desk)
A shop posts a request. Sellers in the same trade quote once. The shop compares true cost and chooses. The seller confirms or declines. The shop marks it received. SIXXAB takes no payment and no share.

- **Sellers** never see a rival, a rival's price or how many quoted. They see the town, and the shop's name only once chosen.
- **SIXXAB admins** add desks and people, check a seller's papers and tick launch checks. They can open sample desks only, never a real one, though they do see desk names, staff emails and what was ordered.
- **Limits:** 50 open requests per shop and 100 a day. A request can no longer be quoted or chosen once its date has passed. Phone numbers and emails are refused in the product line.
- **The log** is written by the database together with each change, and names anyone added to or removed from a desk.
- **Real desks** are refused by the database until all six launch checks are done and Bazaar is opened.

### Books and approvals
Each desk keeps its own books: stock (shops only), money owed and campaigns. Fixed rules find the work in them and prepare a draft when someone asks. Stock orders are arithmetic, so AI never writes them. A named person of the desk reads, changes, approves or rejects.

- **Approving a stock order** posts the buying request in the same step. The shop still chooses the seller.
- **On order** counts an approved order until it is cancelled, or received and then counted into the stock figure.
- **Approving a reminder or campaign** saves the exact words to copy. Nothing is sent, published or paid from here.
- **Changing a record** withdraws its waiting draft. Changing a campaign's offer or budget needs a new approval; recording what it has spent does not.
- **The database** allows one decision per draft, by someone on that desk (on a sample desk, also an admin), never lets a prepared draft be rewritten, and refuses words with a [BLANK] left. The advert checker runs on the server only.
- **Customers' names** sit only in the books and drafts, never in the log. Erasing a record, or closing the desk, erases them. A copied message is out of our hands.
- **Limits:** 300 records a desk, 200 drafts a day.

### Three languages, and AI for campaigns
Reminders and campaigns come in English, Hindi or Marathi, in our fixed wording. Claude (`ANTHROPIC_API_KEY`, worker model) can add two friendly lines to a campaign. The approval step is the same.

- **AI never writes a payment reminder.** We tried it, and word filters could not reliably stop a line that threatens someone or cancels the debt.
- **What Claude cannot change:** the offer, dates, terms and address always come from fixed sentences.
- **What Claude sees:** the campaign's name and product, without numbers. Never a customer, a debt or the offer. A name typed into a campaign name would be sent, so keep people out of it.
- **What we check:** a line with a number, a day, a link, the wrong script or a claim is thrown away and the fixed wording used alone. These are word lists and can miss things, so the person approving is the real check.
- **Limits, held in the database:** 60 AI drafts a desk a month, and `BAZAAR_AI_MONTHLY_USD` for all desks together (default 10, 0 switches it off, never above 100). The most a call can cost is set aside first; if its real cost never comes back, that stays charged. A model without a known price (`core/cost.ts`) is not used.
- **What is kept:** who asked, kind, language, size and cost. Not the words sent or received.
- **Before real use:** ask a native reader to check the fixed Hindi and Marathi wording, and name the AI provider in the privacy notice.

Switch it on (owner, about 5 minutes), in the main sixxab.ai Supabase project, SQL Editor:
1. If not done yet, run all of `supabase/migrations/0003_sixxab_sector_kit.sql` once.
2. Run all of `supabase/migrations/0004_sixxab_bazaar_desks.sql` once.
3. Run all of `supabase/migrations/0006_sixxab_bazaar_approvals.sql` once. Until then the desks work without books and approvals.
4. Run all of `supabase/migrations/0008_sixxab_bazaar_ai.sql` once. Until then reminders and campaigns use fixed English wording.
5. Open sixxab.ai/bazaar/desk, sign in with an admin email (`ADMIN_EMAILS`) and press "Add five sample desks to try".

Sign-in trusts the email address, so check that "Confirm email" is on in Supabase.

Database tests against Postgres 16, in a scratch database with roles `anon`, `authenticated` and `service_role`: run 0003, 0004, 0006, 0008, then `tests/bazaar-db.test.sql` and `tests/bazaar-approvals-db.test.sql` with `psql -v ON_ERROR_STOP=1`; then `BAZAAR_TEST_DB=1 node --import tsx --test --test-concurrency=1 tests/bazaar-desk.test.ts tests/bazaar-approvals.test.ts tests/bazaar-writer.test.ts`.

## Rules that shape it
- Fixed monthly fees first. Wholesale margins are thin, so the 5 to 10% used in Estates usually costs the seller too much. The fee test uses SIXXAB's own rule of thumb: at most a fifth of the seller's margin.
- SIXXAB introduces buyers and sellers. It holds no stock and collects no payment until an accountant and a lawyer agree.
- An Indian company with foreign investment, for example from a US company, may not sell its own stock online to Indian consumers.
- Matching goes by category, distance and checked papers. Payment never changes the order.
- The advert checker finds common words, not every problem.
- Legal and tax notes are summaries of public guidance. Nobody has had them checked yet.

## Before launch
1. Switch on the desks (above) and try them with sample records.
2. Business names and staff emails: decide how a closed desk's name is erased. Closing a desk deletes its emails; the name stays on past orders, and staff emails stay in the log and on each step they took. A sole trader's name is personal data.
3. Money owed is about private customers. Before real use, a lawyer should confirm what a shop must tell them, and how long to keep it.
4. A way for the shop and the chosen seller to exchange phone numbers after an order is confirmed. Today they see only each other's business name.
5. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`; the dashboard then needs its role from sign-in, because the strip holds the role and records switches.
6. Finish the launch checks in the admin dashboard, then set `public`. The build refuses `public` until `liveRecords` is set and the app no longer loads `sample.js`.

## Listings
No phone numbers or contact names. Rebuild with `scripts/import-bazaar.py`.

| Data | Source | Licence | Notes |
| --- | --- | --- | --- |
| Shop and brand listings | osmlab/name-suggestion-index | BSD 3-Clause, copy in `content/bazaar` | Mostly chains. Few are Indian. Banned or restricted trades are left out |
| Wholesale markets | Agmarknet, Government of India, through iancovert/Agmarknet | That copy states no licence: confirm terms, or replace it, before launch | Grain and pulse markets that reported from 2008 to June 2017. Some spellings repeat |
