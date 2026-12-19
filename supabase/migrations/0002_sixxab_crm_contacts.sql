-- 0002: CRM contacts in their own table, so a CRM page reads only the contacts it shows.
--
-- audit_log stays the record of every change (it is still append-only). These two tables are a copy the server keeps
-- from the crm.* events (core/crm-table.ts): one row per contact, and per business how far the copy has read the events
-- plus a summary of the whole CRM. Nothing here is moved or deleted from audit_log, and running this file again is safe.
-- The first time the CRM tab opens after this runs, the server fills the table from the events (about half a minute
-- for 20,000 leads). Until then, and if this file never runs, the CRM works the old way.
-- The names start with sixxab_ so they never meet a table of the same name that another tool made in the same database.
-- It runs as one transaction: if any line fails, nothing is changed.

begin;

create table if not exists public.sixxab_crm_contacts (
  org_id uuid not null references public.orgs(id) on delete cascade,
  -- "C" collation: ids sort the same way in the database and in the server's code.
  id text collate "C" not null,
  line text not null,
  stage text not null,
  stage_order smallint not null,
  rank integer,
  updated_at timestamptz not null,
  created_at timestamptz not null,
  researched boolean not null default false,
  -- What the Contacts search looks in, lower case: name, company, city, niche, email, phone, website.
  search text not null default '',
  -- name|company, lower case: how a list import spots a contact it already has.
  dup_key text not null default '',
  -- The newest event applied to this contact, and the ones applied just before it, so none is applied twice.
  last_at timestamptz not null,
  recent jsonb not null default '[]'::jsonb,
  -- The contact as the CRM tab shows it (without its history), its history, and the short copy the summary reads.
  card jsonb not null,
  history jsonb not null default '[]'::jsonb,
  lite jsonb not null,
  primary key (org_id, id)
);

-- The board and Contacts order: stage, then contacts with no rank newest first, then by rank (compareContacts in core/crm.ts).
create index if not exists sixxab_crm_contacts_order on public.sixxab_crm_contacts (org_id, stage_order, rank nulls first, updated_at desc, created_at, id);
create index if not exists sixxab_crm_contacts_line_order on public.sixxab_crm_contacts (org_id, line, stage_order, rank nulls first, updated_at desc, created_at, id);
create index if not exists sixxab_crm_contacts_dup on public.sixxab_crm_contacts (org_id, dup_key);

create table if not exists public.sixxab_crm_state (
  org_id uuid primary key references public.orgs(id) on delete cascade,
  version integer not null default 0,
  upto timestamptz,
  recent jsonb not null default '[]'::jsonb,
  -- How many events `recent` holds: while audit_log has the same number since upto less six minutes, nothing is new.
  seen integer not null default 0,
  changed_at timestamptz,
  summary jsonb,
  summary_at timestamptz,
  summary_until timestamptz,
  busy_until timestamptz
);

-- Only the server (service role) writes these. Signed-in members may read their own business's rows, like audit_log.
alter table public.sixxab_crm_contacts enable row level security;
alter table public.sixxab_crm_state enable row level security;
drop policy if exists sixxab_crm_contacts_read on public.sixxab_crm_contacts;
create policy sixxab_crm_contacts_read on public.sixxab_crm_contacts for select using (public.is_member(org_id));
drop policy if exists sixxab_crm_state_read on public.sixxab_crm_state;
create policy sixxab_crm_state_read on public.sixxab_crm_state for select using (public.is_member(org_id));

-- Tell the API about the new tables now rather than in a few seconds.
notify pgrst, 'reload schema';

commit;
