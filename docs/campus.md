# SIXXAB Campus (sixxab.ai/campus)

Education directory, market figures, campaign studio, agent desk and sample dashboards, plus real request, institution and investor forms with a sign-in desk (`#desk`). The forms stay closed until SIXXAB ticks every launch check on that desk. It is `noindex` and nothing links to it.

| Part | File |
| --- | --- |
| Fee rules by country, advert checks, work queue, cost sums, agent roles | `core/campus.ts` |
| Records and gates | `core/campus-store.ts` |
| Server route, `/api/campus` | `server/routes/campus.ts` |
| Browser app | `src/entries/campus.js` |
| Page and directory data | `content/campus/` |
| Build | `scripts/build-campus.mjs` (also part of `npm run build`) |
| Data import | `scripts/import-campus.py` |
| Tests | `tests/campus.test.ts`, `tests/campus-server.test.ts`, and the browser walk `node --import tsx tests/campus-e2e.ts` |

## Data
- Universities: github.com/Hipo/university-domains-list, MIT. Keep the licence file beside the data.
- Indian colleges: a 2020 copy of the government's AISHE register, from github.com/VarthanV/Indian-Colleges-List. That repository states no licence, so replace the copy with the current AISHE file from AIKosh (Open Government License, India) before launch.
- Not covered: schools, coaching centres and course lists outside India. A listing is not proof of recognition.

## How a request moves
1. The person signs in with an email code and sends it. Under 18: a parent sends it.
2. SIXXAB reads it and suggests approved institutions. The one the person named in the request sees it straight away; any other sees it only after the person agrees.
3. SIXXAB moves the stage by hand. Withdrawing hides the request from everyone at once.
4. A success fee can be recorded only for an enrolled student, on a route `successFee` allows and a lawyer has cleared, at 10% or less. Nothing is sent or charged.

## Known limits
- Records are events in the append-only `audit_log`, like Estates and Tech. Names and phone numbers are refused, but the sign-in email stays in the log as the actor. A full erasure request therefore needs a separate contacts table, or a lawyer's agreement that this is acceptable, before launch.
- No email is sent when something changes. SIXXAB must open the desk to see new requests.
- The gates are in server code, not yet in database triggers.

## Before the forms open
Finish the launch checks on the desk. Then remove `noindex` and the demo wording.
