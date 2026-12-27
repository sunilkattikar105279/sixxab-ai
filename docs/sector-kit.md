# The shared sector back end (/api/sector)

One back end that every SIXXAB sector platform reuses (steps 4 and 5 of the platform standard in `docs/platform-standard.md`):
launch checks per region, consent, erasable contacts, an append-only log, and real enquiries as CRM leads in the sector's own line.

| Part | File |
| --- | --- |
| Database and its rules | `supabase/migrations/0003_sixxab_sector_kit.sql` |
| Checks, consent wording, store (database and in-memory) | `core/sector-kit.ts` |
| Endpoint | `server/routes/sector.ts` (`/api/sector`) |
| Agent teams for Tech, Health, Agri, Finserv, Bazaar, Campus | `core/sector-agents.ts` (drafts only, kept off the founder planner) |
| Tests | `tests/sector-kit.test.ts`; database rules: `tests/sector-kit-db.test.sql` |

## Switch it on (about 5 minutes, owner's step)
1. supabase.com, the main sixxab.ai project, SQL Editor: paste all of `supabase/migrations/0003_sixxab_sector_kit.sql` and run it once.
2. Nothing else: the route uses the server's existing Supabase keys. Until step 1, `/api/sector` answers "The shared sector database is not set up yet".

Every region starts closed. While closed, the database refuses any real person and takes only records marked as samples.

3. Then paste and run `supabase/migrations/0005_sixxab_sector_health_block.sql` once. It keeps Health out of this back end.

**Health never uses this back end.** It has its own desk (`/api/care`, `docs/health.md`). Here Health cannot be opened and takes no
enquiry, not even a sample, because a request to a clinic must not reach the CRM, whose log cannot be erased.

## What Postgres itself refuses
A real person while the region is closed; opening a region before all six checks (lawyer, privacy notice, grievance officer,
data and erasure, advert rules, fees checked by an accountant); a change by no named person; editing a consent record;
editing contact details other than erasing them; deleting a record; changing the log.

## Erasing
`erase` (admins) blanks name, phone, email and the request in one step and logs who did it. Once
`supabase/migrations/0007_sixxab_erase_person.sql` has run, it also erases the CRM lead the enquiry made: the one database call
`sixxab_erase_person` blanks the personal details in every `audit_log` event about that person (the only change the append-only
rule allows, marked "redacted"), drops the CRM copy row and records a `crm.removed`. Estates requests have the same Erase button
(admin Requests tab). Checks: `tests/erase-person-db.test.sql` on a scratch Postgres, and `tests/erase.test.ts`.
Contacts that came in a bulk list import are matched by their contact id, so they are erased the same way.

## Not done yet
- The app screens of Agri, Finserv, Bazaar and Campus still use sample records; their forms are not wired to `/api/sector`.
- Estates and Tech keep their own stores for now; Health keeps its own database until its pilot moves.
- Withdraw by the person themselves (a code sent to them) is not built: an admin erases on request.
- The consent wording is `draft-1` until the lawyer approves it.

Test the database rules locally against Postgres 16:
`psql -v ON_ERROR_STOP=1 -f supabase/migrations/0003_sixxab_sector_kit.sql -f tests/sector-kit-db.test.sql` in a scratch database
with roles `anon` and `authenticated`.
