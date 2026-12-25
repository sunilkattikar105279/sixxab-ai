# SIXXAB Campus (sixxab.ai/campus)

Education directory, market figures, campaign studio, agent desk and sample dashboards. Demo stage: there is no server route, so forms store and send nothing, and the page says so. It is `noindex` and nothing links to it.

| Part | File |
| --- | --- |
| Fee rules by country, advert checks, work queue, cost sums, agent roles | `core/campus.ts` |
| Browser app | `src/entries/campus.js` |
| Page and directory data | `content/campus/` |
| Build | `scripts/build-campus.mjs` (also part of `npm run build`) |
| Data import | `scripts/import-campus.py` |
| Tests | `tests/campus.test.ts` |

## Data
- Universities: github.com/Hipo/university-domains-list, MIT. Keep the licence file beside the data.
- Indian colleges: a 2020 copy of the government's AISHE register, from github.com/VarthanV/Indian-Colleges-List. That repository states no licence, so replace the copy with the current AISHE file from AIKosh (Open Government License, India) before launch.
- Not covered: schools, coaching centres and course lists outside India. A listing is not proof of recognition.

## Before it takes real requests
1. Add `server/routes/campus.ts` with `/api/campus` in `vercel.json`, sign-in, and the checks in `core/campus.ts` repeated on the server.
2. Keep contact details in their own table, not in the append-only `audit_log`, so a person can be erased.
3. Add database triggers for consent, a parent contact for anyone under 18, fee clearance by country, and campaign approval.
4. Have a lawyer clear the fee terms, the privacy notice and each country with a success fee. `successFee` returns `check` for everything that has not been read.
5. Then remove `noindex` and the demo wording.
