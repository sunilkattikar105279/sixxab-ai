# SIXXAB Tech (sixxab.ai/tech)

A marketplace for IT services and software. Customers describe a problem and compare proposals; IT companies answer briefs, lend engineers and publish checked case studies. India and the US first. **Early look**: `/tech` is public for writing a brief, seeing a price and searching companies, but kept out of search. Nobody can send a brief or join until a country's six launch checks are saved.

| Part | File |
| --- | --- |
| Country packs, estimate, score, claim checker, agent cards, queue, sums | `core/tech.ts` (shared by browser and server) |
| Records and gates | `core/tech-store.ts` (audit events in the network home org, no new tables) |
| API | `server/routes/tech.ts` (`/api/tech`) |
| Browser app | `src/entries/tech.js`, `content/tech/page.html`; sample records in `content/tech/sample.js` |
| Company list | `content/tech/companies.json`, made by `scripts/import-tech.py` |
| Build | `scripts/build-tech.mjs` (`npm run build:tech`, also part of `npm run build`) |
| Tests | `tests/tech.test.ts`; browser walk: `node --import tsx tests/tech-e2e.ts` |

`/tech/desk` is the working app. It is kept out of search and anyone with the address can load it, but the server refuses every request until a country is open. Sample-record preview: `node scripts/build-tech.mjs --preview`; run it again without the flag before you commit.

## Gates the server holds
- A country opens only when all six launch checks are saved by an admin. Income marked "ask" also needs its own clearance. "no" can never be opened.
- A company is approved only after an admin confirms its registration and reference.
- Only invited, approved companies see a brief. They never see a rival's proposal, or the customer's name before they are chosen.
- The fee is 5 to 10%, fixed once companies are invited, and only invoiced after the customer says the milestone is paid. Government work has no fee.
- Engineers are listed without a name and only with consent. Text that companies share is refused if it holds a password, phone number or email address.
- Nothing here sends a message or moves money.

## To launch
1. Sign in at `/tech/desk` with an admin email, open Countries and tick the checks as they are really done.
2. Run a pilot with five IT companies through `/tech/desk`.
3. Let search engines in (`page('live', true)` in `scripts/build-tech.mjs`), set the stage to `open` in `core/sectors.ts`, build and merge.

## Not done yet
- The gates are in server code, not in Postgres triggers.
- The agent cards are not in `core/agents.ts`, so no AI runs on the live desk.
- Invited companies are not told by email. Tell them yourself, or add an approved n8n action.
- Terms and privacy pages for SIXXAB Tech. A lawyer and an accountant have not checked the fee rules.
- Admins and other users cannot erase a record: `audit_log` is append-only. A company's sign-in email stays in it.

## Company list
2,352 names, no contact details. Services are guessed from public tags. A listed company has not joined or been checked.

| Source | Rows | Notes |
| --- | --- | --- |
| [yc-oss/api](https://github.com/yc-oss/api) | 2,019 | Business software from the Y Combinator directory. The copy states no licence, so only names, places, websites and our own tags are used |
| [cncf/landscape](https://github.com/cncf/landscape) | 198 | Service and training partners, CC BY 4.0. Country read from the web address |
| Our own starter list | 135 | Well-known companies in India, written from general knowledge and not checked against a register |
