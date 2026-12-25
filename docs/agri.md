# SIXXAB Agri (sixxab.ai/agri)

An agriculture marketplace for India: market prices after transport, crop lots matched with buyers, supplies quotes, registered storage, checked posts and field partners. **Closed**: `/agri` shows a "not open yet" page. `/agri/desk` is the working price desk: anyone with the address can load it, but the server gives no prices and takes no records until a state is open.

| Part | File |
| --- | --- |
| State packs, selling sums, matching, advert checker, agents, work queue, sums | `core/agri.ts` |
| Price desk: records and gates | `core/agri-desk.ts` (audit events in the network home org, no new tables) |
| Daily prices | `core/agri-feed.ts` |
| API | `server/routes/agri.ts` (`/api/agri`) |
| Price desk page | `src/entries/agri-desk.js`, `content/agri/desk.html` |
| Marathi and Hindi | `content/agri/lang/`: `lang.js` and `lang-*.json` are shared by the SIXXAB sites, `desk.json` is the desk's own |
| Browser app (sample records, no server) | `src/entries/agri.js`, `content/agri/preview.html`, `content/agri/sample.js` |
| Prices, crops, districts, warehouses | `content/agri/{prices,crops,districts,storage,meta}.json` |
| Switches | `content/agri/site.json` |
| Build | `scripts/build-agri.mjs` (`npm run build:agri`, also part of `npm run build`) |
| Tests | `tests/agri.test.ts`, `tests/agri-desk.test.ts`; browser walk: `node --import tsx tests/agri-e2e.ts` |

See it: `node scripts/build-agri.mjs --preview`, `node scripts/dev-server.mjs 4173`, open `/agri`. Run `npm run build:agri` again before you commit.

## Rules that shape it
- Nothing is ever taken from a farmer's payment. In Maharashtra (section 31) and Karnataka (section 78) the buyer pays the commission. Karnataka caps it at 2%, or 5% for fruit, vegetables and flowers. The 5 to 10% applies to supplies, services and storage only.
- Introductions only. Running an online trading platform in Maharashtra needs a licence (sections 5G and 46A).
- No pesticide sales, no pesticide names or doses, no price forecasts and no hold-or-sell advice.
- A post that fails the checker cannot be approved. The checker finds common words, not every problem.
- "ask" in a state pack means closed until a local lawyer agrees. We have read parts of the law for Maharashtra and Karnataka only.

## The price desk
Free, for approved farmer groups. A group compares markets after transport, saves its lots, and records what each sale paid. Ten recorded sales show how far the prices can be trusted.

Gates the server holds:
- A state opens only while its law, privacy, complaints and data checks are ticked by an admin, and only if we have read its law (Maharashtra, Karnataka). Unticking one closes it at once.
- Prices, lots and sales are for approved groups in an open state. A group sees only its own records.
- The price a sale is compared with is read by the server, never sent by the browser.
- Text with a phone number or email address is refused. No farmer's name is asked for.
- No fee, no buyers, no bids, no messages.

To run the pilot: sign in at `/agri/desk` with an admin email, open Admin, tick the four pilot checks as they are really done, then approve each group. Call the group first and ask for its code: it shows on their screen and next to their name in Admin, so nobody can join in another group's name.

Prices come from the public `data` branch of `vivekg7/mandi`, which a volunteer project refreshes from data.gov.in several times a day from India. If it stops, the desk says prices did not load and never shows old ones as today's. Before a wider launch, run our own feed with our own free key from a server in India.

## Before launch
1. A lawyer checks the consent notice on the join form. `audit_log` is append-only. The desk keeps no sign-in email, farmer's name or phone number in it: a person is only an account id, so deleting the account unlinks their entries. The group's name and town stay.
2. Run our own daily price feed, then set `livePrices`.
3. Build lots with buyers, supplies and storage on the server, with fees behind all six checks and in Postgres triggers.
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
