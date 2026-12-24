# SIXXAB Estates (sixxab.ai/estates)

Homes, builders, partners and deals for Maharashtra. No new database tables, secrets or paid services: records are audit events in the CxO Network home org, and each request also becomes a CRM lead.

| Part | File |
| --- | --- |
| Rules and gates | `core/estates.ts` |
| API | `server/routes/estates.ts` (`/api/estates`) |
| Market analysis and land sums | `core/estates-market.ts`; published facts with sources in `content/estates/facts.json` |
| Agent team and work queue | `core/estates-agents.ts` |
| Browser app | `src/entries/estates.js` |
| Projects, legal drafts, launch switch | `content/estates/` |
| Build and city pages | `scripts/build-estates.mjs` (`npm run build:estates`, also part of `npm run build`) |
| Tests | `tests/estates.test.ts`, `tests/estates-market.test.ts`, `node --import tsx tests/estates-e2e.ts` |

## Launch
1. Merge. The pages work but stay out of search.
2. Sign in with an address in `ADMIN_EMAILS`, open My dashboard, then Launch checks. Rent and resale open after the lawyer and privacy checks. Builder projects also need our MahaRERA agent number.
3. Set `"public": true` in `content/estates/site.json`, build and deploy: search engines may then list the city pages.
4. Optional: add `estates.sixxab.ai` to the Vercel project. The redirect is ready.

## Agencies
An agency asks for a desk under My dashboard, Agency desk. A SIXXAB admin switches it on with a plan and an end date under Agencies. Its records live in its own workspace and CRM. `/estates?agency=<slug>` is its public page. Billing is manual. Every signed-in member of that workspace is an admin of its desk.

## Known limits
- Market figures cover active projects registered from August 2025 to December 2026, not older stock or private resales. Refresh `facts.json` monthly: each fact is dated by its source.
- The agents only draft. Sending WhatsApp or calls needs a provider account and is not connected.
- The project list is a snapshot from 24 December 2026. The register's website blocks automated visits, so refresh it from an official export, not a crawler. Update `asOf` in `site.json` with it.
- Withdrawing hides a person's details in Estates, but `audit_log` is append-only and the CRM lead stays. Full erasure needs a separate contacts table before India's data rules take full effect on 13 May 2027.
- Vercel's free Hobby plan is for non-commercial use.
