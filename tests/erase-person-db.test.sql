-- Checks for 0005_sixxab_erase_person.sql on a scratch Postgres with stand-ins for the tables 0001 and 0002 create.
-- Usage: psql -v ON_ERROR_STOP=1 -f tests/erase-person-db.test.sql (on an empty database)
create role anon; create role authenticated;
create table orgs (id uuid primary key);
create table audit_log (id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs(id), at timestamptz not null default now(), actor text not null, action text not null, task_id uuid, detail jsonb not null default '{}');
create table sixxab_crm_contacts (org_id uuid not null, id text not null, card jsonb, primary key (org_id, id));
create function audit_append_only() returns trigger language plpgsql as $$ begin raise exception 'audit_log is append-only'; end $$;
create trigger audit_no_change before update or delete on audit_log for each row execute function audit_append_only();
\i supabase/migrations/0005_sixxab_erase_person.sql

insert into orgs values ('00000000-0000-0000-0000-000000000001');
insert into audit_log (org_id, actor, action, detail) values
 ('00000000-0000-0000-0000-000000000001', 'Estates site', 'estates.need', '{"record":{"id":"need-1","name":"Asha Patil","phone":"9800000000","email":"a@x.in","want":"2 BHK Wakad"},"summary":"New buyer request"}'),
 ('00000000-0000-0000-0000-000000000001', 'Estates site', 'crm.contact', '{"contact":{"id":"c-1","name":"Asha Patil","phone":"9800000000","email":"a@x.in","notes":"buyer: 2 BHK Wakad","niche":"SIXXAB Estates: buyer request"},"summary":"New lead from the SIXXAB Estates site"}'),
 ('00000000-0000-0000-0000-000000000001', 'Estates site', 'lead.enquiry', '{"contactId":"c-1","ref":"need-1","summary":"New lead"}'),
 ('00000000-0000-0000-0000-000000000001', 'boss', 'crm.note', '{"contactId":"c-1","note":"Called Asha on 9800000000","summary":"Note on Asha Patil"}'),
 ('00000000-0000-0000-0000-000000000001', 'boss', 'crm.contact', '{"contact":{"id":"c-2","name":"Ravi Kumar","phone":"9811111111"},"summary":"Other person"}');
insert into sixxab_crm_contacts values ('00000000-0000-0000-0000-000000000001', 'c-1', '{}'), ('00000000-0000-0000-0000-000000000001', 'c-2', '{}');

do $$
declare n int; t text;
begin
  -- Updates and deletes stay refused outside an erase.
  begin update audit_log set detail = '{}' where action = 'crm.note'; raise exception 'FAIL: plain update allowed'; exception when others then if sqlerrm not like '%append-only%' then raise; end if; end;
  begin delete from audit_log; raise exception 'FAIL: delete allowed'; exception when others then if sqlerrm not like '%append-only%' then raise; end if; end;
  -- Setting the flag by hand still allows only an exact redaction.
  begin
    perform set_config('sixxab.erasing', 'yes', true);
    update audit_log set detail = '{"redacted": true}' where action = 'crm.note';
    raise exception 'FAIL: free rewrite allowed';
  exception when others then if sqlerrm not like '%append-only%' then raise; end if; end;
  perform set_config('sixxab.erasing', 'no', true);
  begin perform sixxab_erase_person('00000000-0000-0000-0000-000000000001', 'c-1', 'need-1', ''); raise exception 'FAIL: unnamed erase'; exception when others then if sqlerrm not like '%named person%' then raise; end if; end;

  n := sixxab_erase_person('00000000-0000-0000-0000-000000000001', 'c-1', 'need-1', 'admin@sixxab.ai');
  if n <> 4 then raise exception 'FAIL: expected 4 events blanked, got %', n; end if;
  select string_agg(detail::text, ' ') into t from audit_log where detail ->> 'redacted' = 'true';
  if t ~ '(Asha|9800000000|a@x.in|Wakad)' then raise exception 'FAIL: details left: %', t; end if;
  if (select count(*) from audit_log where detail::text ~ 'Ravi Kumar') <> 1 then raise exception 'FAIL: another person was touched'; end if;
  if exists (select 1 from sixxab_crm_contacts where id = 'c-1') then raise exception 'FAIL: CRM copy kept'; end if;
  if not exists (select 1 from sixxab_crm_contacts where id = 'c-2') then raise exception 'FAIL: other CRM row gone'; end if;
  if (select count(*) from audit_log where action = 'crm.removed' and actor = 'admin@sixxab.ai' and detail ->> 'contactId' = 'c-1') <> 1 then raise exception 'FAIL: no erase record'; end if;
  if (select detail #>> '{contact,niche}' from audit_log where action = 'crm.contact' and detail #>> '{contact,id}' = 'c-1') <> 'SIXXAB Estates: buyer request' then raise exception 'FAIL: structure lost'; end if;
  -- A second erase changes nothing more.
  if sixxab_erase_person('00000000-0000-0000-0000-000000000001', 'c-1', 'need-1', 'admin@sixxab.ai') <> 0 then raise exception 'FAIL: second erase rewrote rows'; end if;
  raise notice 'all checks passed';
end $$;
