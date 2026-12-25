# SIXXAB Finserv (sixxab.ai/finserv)

A banking and insurance platform: branch search, loan comparison by yearly cost, desks for advisers and small banks, vendor quotes and checked adverts. India first. **Closed**: only a "not open yet" page is published.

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

## Before launch
1. Build `/api/finserv` with sign-in and desks, and enforce the gates in `core/finserv.ts` on the server and in Postgres triggers.
2. Keep names and phones in a table that can be erased, in an India-region project, and never in `audit_log`.
3. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`.
4. Finish the six launch checks for the country, then set `public`. The build refuses `public` while records are samples or branch lists are missing.

## Sources
| Data | Source | Licence |
| --- | --- | --- |
| Bank names, kinds, current branch codes | github.com/razorpay/ifsc, September 2026 | MIT |
| Branch names and towns, **not in this repository** | github.com/snarayanank2/indian_banks, a 2016 copy of RBI's list | None stated |
| Insurers | Wikipedia list of insurance companies in India, tidied | CC BY-SA |
| Largest NBFCs | RBI upper layer list, 2026-27 | Names only |

To rebuild the branch lists for a local preview, clone the first two into one folder, then from `content/finserv` run `python3 ../../scripts/import-finserv.py <folder> --save`. Replace the 2016 copy with RBI's own current file before launch.
