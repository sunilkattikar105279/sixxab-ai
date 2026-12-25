# SIXXAB Health (sixxab.ai/health)

A healthcare marketplace: patient search, a hospital desk, supplies quotes, checked clinic posts and country partners. India first. **Closed**: the public sees only a "not open yet" page.

| Part | File |
| --- | --- |
| Country packs, fee rules, advert checker, agents, work queue, sums | `core/health.ts` |
| Browser app (sample records, no server) | `src/entries/health.js`, `content/health/preview.html`, `content/health/sample.js` |
| Listings | `content/health/{in,us,ca,af}.json` |
| Switches | `content/health/site.json` |
| Build | `scripts/build-health.mjs` (`npm run build:health`, also part of `npm run build`) |
| Tests | `tests/health.test.ts` |

See it: `node scripts/build-health.mjs --preview`, `node scripts/dev-server.mjs 4173`, open `/health`. Run `npm run build:health` again before you commit.

## Rules that shape it
- No commission, lead fee or ranking for patients. India's NMC guidelines of 6 October 2026 (8.1 vii and viii, 9.4) bar it. The 5 to 10% applies only to supplies sold to hospitals.
- No health records, no symptoms, no diagnosis by AI.
- A post that fails the checker cannot be approved. The checker finds common words, not every problem.
- "ask" in a country pack means closed until a local lawyer agrees. Nobody has checked law in African countries yet.

## The pilot desks (sixxab.ai/health/desk)
Sign-in only, not linked from anywhere, not indexed. Clinics approve replies, ask for quotes and check posts. Suppliers quote. SIXXAB admins (`ADMIN_EMAILS`) add desks and tick launch checks. **Sample records only.**

| Part | File |
| --- | --- |
| Database and its rules | `supabase/health/0001_health.sql` |
| What each person may see and do | `core/health-desk.ts` |
| Database client | `core/health-store.ts` |
| Endpoint | `server/routes/care.ts` (`/api/care`; `/api/health` is the uptime check) |
| Page | `src/entries/health-desk.js` |
| Tests | `tests/health-care.test.ts`, `tests/health-db.test.sql` |

### Switch it on (about 5 minutes)
The sample pilot uses the main `sixxab-ai` Supabase project. No new keys.
1. supabase.com, project `sixxab-ai`, SQL Editor: paste all of `supabase/health/0001_health.sql` and run it once. It adds nine `health_` tables and changes nothing else. If any line fails, nothing is added.
2. Same project, Authentication, Email: check "Confirm email" is on. Sign-in trusts the email address, for admins too.
3. Open sixxab.ai/health/desk, sign in with an admin email, press "Add four sample desks to try".

To take it out again: `drop table` the nine `health_` tables with `cascade`, then the `health_` functions.

### Moving to a separate database, before real people
While it shares the main project the server refuses to open any country, because every sixxab.ai function holds a key to those tables. To move: create a Supabase project in **Mumbai (ap-south-1)**, run the same file there, add `HEALTH_SUPABASE_URL` and `HEALTH_SUPABASE_SERVICE_ROLE_KEY` in Vercel (both or neither) and redeploy. Samples are not worth copying.

### What Postgres itself refuses
A real person or business while the country is closed; opening a country before all six checks; a reply, order or post without a named approver, or a reply that differs from the saved one; a post with checker problems; a fee outside 5 to 10%, or one the caller worked out; a supplier closed since quoting; changing the log; closing a desk that still holds people's details.

### Erasing
Erasing blanks the name, phone, reply, service, language and exact time in one step. The log keeps ids and staff emails only. Closing a desk erases its people. SIXXAB admins cannot open a real desk, even if listed on it.

### Not built, needed before any real person is saved
- A public enquiry form: verify the phone number by code, limit by visitor, show the emergency number at once.
- The lawyer's approved notice in English, Hindi and Marathi, in place of `draft-1`.
- A set time after which details are erased without being asked, and a scheduled job to do it.
- Log lines for changes written by the database in the same step (now the server writes them just after).
- Sending: approved replies and posts are not sent or published. A person does that.
- Run `security-reviewer` and `healthcare-reviewer` again on those pieces.

Run the desk tests against a real Postgres: load the migration in a scratch database with roles `anon`, `authenticated` and `service_role`, then `HEALTH_TEST_DB=1 node --import tsx --test tests/health-care.test.ts` and `psql -v ON_ERROR_STOP=1 -f tests/health-db.test.sql`.

## Before the public site opens
1. Everything above.
2. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`.
3. Finish the six launch checks for the country, then set `public`. The build refuses `public` while records are samples.

## Listings
Shortened and tidied; no phone numbers or contact names kept. Refresh from the owner's own file, then run `scripts/import-health.py`.

| File | Source | Licence | Notes |
| --- | --- | --- | --- |
| `in.csv` | National Hospital Directory, data.gov.in | Government Open Data License, India | Published 2017. Read from a copy on GitHub |
| `us.csv` | CMS Hospital General Information | US government work | 2026 copy on GitHub |
| `ca.csv` | Statistics Canada, Open Database of Healthcare Facilities | Open Government Licence, Canada | Includes nursing homes |
| `af.csv` | Maina and others 2019, doi 10.1038/s41597-019-0142-2 | CC0 on figshare, CC BY elsewhere: credit it | Hospitals only, public and non-profit |

Service tags are guessed from the name or register.
