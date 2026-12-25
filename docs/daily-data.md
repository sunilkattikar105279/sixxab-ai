# Daily data

Every morning at about 05:07 in India, `.github/workflows/daily-data.yml` runs `scripts/daily-sync.py`. It downloads each platform's public source, runs that platform's importer, checks the result, and publishes it to the `live-data` branch. The site reads that branch at `/live/...` (see `vercel.json`), so a refresh uses no Vercel deployment. The CDN keeps a copy for 30 minutes.

`sixxab.ai/data` shows when each list was refreshed, how old its source is, and which lists still need a file from a person.

## What refreshes itself
| Platform | Source | How often the source really changes |
| --- | --- | --- |
| Tech | Y Combinator directory copy, CNCF Landscape | Daily, weekly |
| Campus, universities | university-domains-list | Most weeks |
| Estates, Karnataka | karnataka-rera-projects | Every few weeks. Finished projects drop out daily |
| Agri | Agmarknet prices, through vivekg7/mandi | Several times a day. The price desk already reads them live |
| Finserv, banks | razorpay/ifsc | Monthly or slower |
| Bazaar, brands | name-suggestion-index | Daily |

SIXXAB Money has its own nightly job in the `sixxab-money` repository.

## What cannot
- **Estates, Maharashtra:** MahaRERA has no open feed and blocks automated visits. Load an official export.
- **Campus, Indian colleges:** a 2020 copy. Replace it with the current AISHE file.
- **Health:** the registers are published yearly or less often.
- **Energy, Labs, Freight, Skills, Kitchens, Junction:** not in this repository yet. Add a job to `JOBS` when they are.

## Safety
- A list that shrinks by more than a tenth (half for market prices), changes shape, or gains a phone number or email is refused. Yesterday's copy stays and the run is marked failed, so GitHub emails the owner.
- A page takes all its files from the day's copy or all from the copy built into the site, never a mix.
- Only open platforms have a `/live/` address. Agri prices stay behind the signed-in desk. The `live-data` branch itself is public, like the rest of this repository.
- On a pull request the job does everything except publish.

## Opening another platform
Add one line per file to `rewrites` in `vercel.json` and its folder to the list in `tests/daily-data.test.ts`.

To run it by hand: GitHub, Actions, Daily data, Run workflow. To stop using it, delete the `/live/` lines in `vercel.json`: pages go back to the built copies.
