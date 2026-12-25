# SIXXAB Agri (sixxab.ai/agri)

An agriculture marketplace for India: market prices after transport, crop lots matched with buyers, supplies quotes, registered storage, checked posts and field partners. **Closed**: only a "not open yet" page is published.

| Part | File |
| --- | --- |
| State packs, selling sums, matching, advert checker, agents, work queue, sums | `core/agri.ts` |
| Browser app (sample records, no server) | `src/entries/agri.js`, `content/agri/preview.html`, `content/agri/sample.js` |
| Prices, crops, districts, warehouses | `content/agri/{prices,crops,districts,storage,meta}.json` |
| Switches | `content/agri/site.json` |
| Build | `scripts/build-agri.mjs` (`npm run build:agri`, also part of `npm run build`) |
| Tests | `tests/agri.test.ts` |

See it: `node scripts/build-agri.mjs --preview`, `node scripts/dev-server.mjs 4173`, open `/agri`. Run `npm run build:agri` again before you commit.

## Rules that shape it
- Nothing is ever taken from a farmer's payment. In Maharashtra (section 31) and Karnataka (section 78) the buyer pays the commission. Karnataka caps it at 2%, or 5% for fruit, vegetables and flowers. The 5 to 10% applies to supplies, services and storage only.
- Introductions only. Running an online trading platform in Maharashtra needs a licence (sections 5G and 46A).
- No pesticide sales, no pesticide names or doses, no price forecasts and no hold-or-sell advice.
- A post that fails the checker cannot be approved. The checker finds common words, not every problem.
- "ask" in a state pack means closed until a local lawyer agrees. We have read parts of the law for Maharashtra and Karnataka only.

## Before launch
1. Build `/api/agri` inside the platform function, with sign-in, desks, and the gates in `core/agri.ts` enforced on the server and in Postgres triggers.
2. Run a daily price feed with our own free data.gov.in key, then set `livePrices`. The `vivekg7/mandi` project reports that data.gov.in refuses calls from outside India, so test it from a server in India.
3. Keep names and phones in a table that can be erased. Do not put them in `audit_log`, which is append-only.
4. Replace `sample.js` with server records, then set `liveRecords`. Take the preview strip out of `preview.html`.
5. Finish the six launch checks for the state, then set `public`. The build refuses `public` while records are samples or prices are a snapshot.

## Data
Shortened and tidied. No phone numbers or contact names kept. Put the copies below in one folder and run `python3 scripts/import-agri.py <folder>`.

| Folder | Source | Licence | Notes |
| --- | --- | --- | --- |
| `mandidata` | Agmarknet through data.gov.in, from the `data` branch of `vivekg7/mandi` | Government Open Data License, India | Snapshot of 25 December 2026 |
| `india-mandi-egg-prices` | Monthly medians by Today Market Rates, from Agmarknet (`manthriashishraj-dev/india-mandi-egg-prices`) | Government Open Data License, India: credit both | Crops only, no egg prices |
| `Below-MSP-Distress-Sale-Early-Warning` | District centres from geoBoundaries (`HalcyonVector/Below-MSP-Distress-Sale-Early-Warning`) | Open Database License: `districts.json` stays under it | Some new districts use the centre of the district they came from |
| `wdra/{mh,br,ka,kl,pb}.csv` | Warehousing Development and Regulatory Authority register, copy in `Adityakariwal/Fasal-Setu` | Public register; check reuse terms before launch | 2025 copy, five states, active entries only |

Support prices are typed into the importer from government announcements for the 2026-27 seasons. Update them each season. Distance is a straight line between district centres plus 30%.
