# SIXXAB Health (sixxab.ai/health)

A healthcare marketplace: patient search, a hospital desk, supplies quotes, checked clinic posts and country partners. India first. **Closed**: only a "not open yet" page is published.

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

## Before launch
1. Build `/api/care` (`/api/health` is the uptime check) with sign-in, desks, and the gates in `core/health.ts` enforced on the server and in Postgres triggers.
2. Keep names and phones in a table that can be erased, in an India-region project. Do not put them in `audit_log`, which is append-only. India's data rules take full effect in May 2027.
3. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`.
4. Finish the six launch checks for the country, then set `public`. The build refuses `public` while records are samples.

## Listings
Shortened and tidied; no phone numbers or contact names kept. Refresh from the owner's own file, then run `scripts/import-health.py`.

| File | Source | Licence | Notes |
| --- | --- | --- | --- |
| `in.csv` | National Hospital Directory, data.gov.in | Government Open Data License, India | Published 2017. Read from a copy on GitHub |
| `us.csv` | CMS Hospital General Information | US government work | 2026 copy on GitHub |
| `ca.csv` | Statistics Canada, Open Database of Healthcare Facilities | Open Government Licence, Canada | Includes nursing homes |
| `af.csv` | Maina and others 2019, doi 10.1038/s41597-019-0142-2 | CC0 on figshare, CC BY elsewhere: credit it | Hospitals only, public and non-profit |

Service tags are guessed from the name or register.
