# SIXXAB Finserv (sixxab.ai/finserv)

A banking and insurance platform: branch search, loan comparison by yearly cost, desks for advisers and small banks, vendor quotes and checked adverts. India first. **Closed**: the public sees only a "not open yet" page.

| Part | File |
| --- | --- |
| Country packs, fee rules, loan sums, advert checker, agents, work queue | `core/finserv.ts` |
| Browser app (sample records, no server) | `src/entries/finserv.js`, `content/finserv/preview.html`, `content/finserv/sample.js` |
| Banks and totals | `content/finserv/banks.json`, `stats.json` |
| Switches | `content/finserv/site.json` |
| Build | `scripts/build-finserv.mjs` (`npm run build:finserv`, also part of `npm run build`) |
| Tests | `tests/finserv.test.ts` |

See it: `node scripts/build-finserv.mjs --preview`, `node scripts/dev-server.mjs 4173`, open `/finserv`. Run `npm run build:finserv` again before you commit.

## Rules that shape it
- The bank or NBFC pays the platform, never the borrower, and loan money never passes through us (RBI Digital Lending Directions, 2025).
- No insurance quotes, sales, commission or paid leads without IRDAI registration, or a registered partner.
- The 5 to 10% applies only to vendors selling to banks.
- Offers are ordered by yearly cost. What a lender pays us is not an input to `rank`.
- No identity papers and no AI decisions about a person.
- "lic" means a licence or signed agreement first. "ask" means closed until a local lawyer agrees. The UK pack has no source yet.

These come from research, not legal advice. A lawyer has not checked them.

## The adviser desk (sixxab.ai/finserv/desk)
Sign-in only, not linked from anywhere, not indexed. Advisers answer requests, tick off papers, record which bank a person agreed to, and send renewal reminders. SIXXAB admins (`ADMIN_EMAILS`) add desks and tick launch checks. **Sample people only.**

| Part | File |
| --- | --- |
| Tables and their rules | `supabase/finserv/0001_finserv.sql`, `0002_close_desk_safely.sql` |
| What each person may see and do | `core/finserv-desk.ts` |
| Database client | `core/finserv-store.ts` |
| Endpoint | `server/routes/finserv.ts` (`/api/finserv`) |
| Page | `src/entries/finserv-desk.js` |
| Tests | `tests/finserv-desk.test.ts`, `tests/finserv-db.test.sql` |

The shared `/api/sector` (`docs/sector-kit.md`) is for public enquiries. This desk is where an adviser works through them. The two are not joined yet.

### Switch it on (about 5 minutes)
1. supabase.com, the main sixxab.ai project, SQL Editor: paste all of `supabase/finserv/0001_finserv.sql` and run it once. It only adds `finserv_` tables and functions.
2. Open sixxab.ai/finserv/desk, sign in with an admin email, press "Add two sample desks to try".

### What Postgres itself refuses
A real person or adviser while India is closed; opening before all six checks; loan or account work without a lender agreement; insurance work without an IRDAI registration; a reply or reminder without a named approver, or different from the saved words; passing a request on without a named bank and a record that the person agreed; changing the log; closing a desk that still holds people's details.

### Erasing
Erasing blanks the name, phone, message, need, bank and checklist in one step. The log keeps ids and staff emails only. SIXXAB admins cannot open a real desk, even if listed on it.

### Not built, needed before any real person is saved
- A separate Supabase project in Mumbai (`FINSERV_SUPABASE_URL`, `FINSERV_SUPABASE_SERVICE_ROLE_KEY`). While the desk shares the main project, the server refuses to open India.
- Adding a real person: verify the phone number by code, and show the lawyer's approved notice in English, Hindi and Marathi in place of `draft-1`.
- A set time after which details are erased without being asked.
- Sending: approved messages are not sent. A person does that.
- Log lines written by the database in the same step (now the server writes them just after).
- Saving the person and their request in one database step, so a stopped server cannot leave details without a request.
- A limit on how many requests one visitor or adviser can add.
- In the new Mumbai project, run `0001_finserv.sql` and then `0002_close_desk_safely.sql`. The sample desk works without the second one.

Reviewed against the security checklist on 26 December 2026: sign-in, desk separation, typed input, page output, log and erasing. This was a read-through with tests, not an outside audit.

Run the desk tests on a real Postgres: load the SQL file in a scratch database with roles `anon`, `authenticated` and `service_role`, then `FINSERV_TEST_DB=1 node --import tsx --test tests/finserv-desk.test.ts`. Run `psql -v ON_ERROR_STOP=1 -f tests/finserv-db.test.sql` on another fresh one.

## Before the public site opens
1. Everything above.
2. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`.
3. Finish the six launch checks, then set `public`. The build refuses `public` while records are samples or branch lists are missing.

## Sources
| Data | Source | Licence |
| --- | --- | --- |
| Bank names, kinds, current branch codes | github.com/razorpay/ifsc, September 2026 | MIT |
| Branch names and towns, **not in this repository** | github.com/snarayanank2/indian_banks, a 2016 copy of RBI's list | None stated |
| Insurers | Wikipedia list of insurance companies in India, tidied | CC BY-SA |
| Largest NBFCs | RBI upper layer list, 2026-27 | Names only |

To rebuild the branch lists for a local preview, clone the first two into one folder, then from `content/finserv` run `python3 ../../scripts/import-finserv.py <folder> --save`. Replace the 2016 copy with RBI's own current file before launch.
