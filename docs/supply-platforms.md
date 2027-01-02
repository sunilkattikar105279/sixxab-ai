# The six supply platforms: Energy, Labs, Freight, Skills, Kitchens, Junction

sixxab.ai/energy, /labs, /freight, /skills, /kitchens and /junction. One kit builds all six to the platform standard
(`docs/platform-standard.md`), on the one sixxab.ai sign-in, managed from the SIXXAB AI workspace. **Not open**: the sites, calculators and
catalogues can be seen, but orders and enquiries are refused until the launch checks are done. Kept out of search.

| Part | File |
| --- | --- |
| Shared types, advert checks, agent team, number formats | `core/supply-kit.ts` |
| Each platform's rules pack, sums, advert words, agents | `core/<name>.ts` |
| Plans and prices (proposals) | `core/supply-catalog.ts` |
| Words all six share, and each one's own | `content/supply/common.json`, `content/<name>/landing.json` |
| Photos (Unsplash licence) and switches | `content/<name>/site.json` |
| Pages | `scripts/sector-site.mjs`, build: `scripts/build-supply.mjs` (`npm run build:supply`) |
| Calculator in the browser | `src/entries/supply-calc.js`, `src/entries/<name>.js` |
| Owner's desk at `/<name>/desk` | `src/entries/supply-desk.js` |
| Orders, payment, launch checks, enquiries | `/api/shop?s=<name>`, `/api/sector?s=<name>` (shared) |
| Database regions | `supabase/migrations/0010_sixxab_supply_regions.sql` |
| Tests | `tests/supply.test.ts`, `tests/<name>.test.ts`, browser walk `tests/supply-e2e.ts` |

## How they join SIXXAB AI
- **One sign-in.** A sixxab.ai account works on every platform. `/login?from=<name>` names the platform on the sign-in card.
- **Home card** with prospects, 6S stages, Ads, Leads, Inbox and Desk. Ads and outreach presets land on the platform's own page.
- **Leads**: every real enquiry and order becomes a CRM lead in the platform's own line.
- **Agents**: eight for each platform (`<name>-desk`, `-scout`, `-clerk`, `-match`, `-quote`, `-numbers`, `-studio`, `-follow`). Drafts only.
- **Help chat** knows each platform's facts and prices (`core/helpdesk.ts`).

## To open one platform
1. Run migration 0010 once (all six regions start closed).
2. At `/<name>/desk`, tick each launch check when it is true: lawyer, privacy, complaints officer, data, adverts, accountant.
3. Confirm the prices in `core/supply-catalog.ts` and whether GST is included. Add the Razorpay keys in Vercel.
4. Open the region at the desk, then switch orders on in the board at `/<name>/shop`.
5. Search stays off until `public` and `liveRecords` in `site.json` are both true: real suppliers are behind the site.

## Where the numbers come from
- Solar: 120 units a month from each kW is a planning figure. Home subsidy ₹30,000 a kW for two, ₹18,000 for the third, planned to run until
  the end of FY 2026-27 (PIB release 2244670). **Check again in April 2027.**
- Freight: ₹3.78 a tonne-km by road and ₹1.96 by rail, NCAER and DPIIT study for 2023-24.
- The other calculators use only what the visitor types.

## Not done yet
Matching requests to suppliers on the server, desks for suppliers and customers, and the location lists from the December previews (1,521
charging points, 393 labs, 1,264 freight locations). No supplier has joined; no company is shown as a partner.
