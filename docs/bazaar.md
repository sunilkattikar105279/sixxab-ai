# SIXXAB Bazaar (sixxab.ai/bazaar)

A retail and wholesale trade platform: a directory, buying requests with quotes compared on true cost, a stock and credit desk, checked shop campaigns and a wholesaler desk. India first. **Closed**: only a "not open yet" page is published.

| Part | File |
| --- | --- |
| Trade models, fee test, landed cost, reorder, matching, advert checker, agents, work queue | `core/bazaar.ts` |
| Search wording | `core/bazaar-search.ts` |
| Browser app (sample records, no server) | `src/entries/bazaar.js`, `content/bazaar/preview.html`, `content/bazaar/sample.js` |
| Listings | `content/bazaar/{brands,markets,meta}.json` |
| Switches | `content/bazaar/site.json` |
| Build | `scripts/build-bazaar.mjs` (`npm run build:bazaar`, also part of `npm run build`) |
| Tests | `tests/bazaar.test.ts` |

See it: `node scripts/build-bazaar.mjs --preview`, `node scripts/dev-server.mjs 4173`, open `/bazaar`. Run `npm run build:bazaar` again before you commit.

## Rules that shape it
- Fixed monthly fees first. Wholesale margins are thin, so the 5 to 10% used in Estates usually costs the seller too much. The fee test uses SIXXAB's own rule of thumb: at most a fifth of the seller's margin.
- SIXXAB introduces buyers and sellers. It holds no stock and collects no payment until an accountant and a lawyer agree.
- An Indian company with foreign investment, for example from a US company, may not sell its own stock online to Indian consumers.
- Matching goes by category, distance and checked papers. Payment never changes the order.
- The advert checker finds common words, not every problem.
- Legal and tax notes are summaries of public guidance. Nobody has had them checked yet.

## Before launch
1. Build a signed-in `/api` route for requests, quotes, partners and approvals, with the rules in `core/bazaar.ts` enforced on the server and in Postgres triggers.
2. Keep names and phone numbers in a table that can be erased, not in `audit_log`, which is append-only.
3. Add the agents to `core/agents.ts`. "Write a draft" does nothing on the site until then.
4. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`; the dashboard then needs its role from sign-in, because the strip holds the role and records switches.
5. Finish the launch checks in the admin dashboard, then set `public`. The build refuses `public` until `liveRecords` is set and the app no longer loads `sample.js`.

## Listings
No phone numbers or contact names. Rebuild with `scripts/import-bazaar.py`.

| Data | Source | Licence | Notes |
| --- | --- | --- | --- |
| Shop and brand listings | osmlab/name-suggestion-index | BSD 3-Clause, copy in `content/bazaar` | Mostly chains. Few are Indian. Banned or restricted trades are left out |
| Wholesale markets | Agmarknet, Government of India, through iancovert/Agmarknet | That copy states no licence: confirm terms, or replace it, before launch | Grain and pulse markets that reported from 2008 to June 2017. Some spellings repeat |
