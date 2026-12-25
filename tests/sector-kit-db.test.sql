-- Checks the rules in supabase/migrations/0003_sixxab_sector_kit.sql against a real Postgres:
--   psql -v ON_ERROR_STOP=1 -f supabase/migrations/0003_sixxab_sector_kit.sql -f tests/sector-kit-db.test.sql
-- Each refused step must raise; the block fails if it does not.
\set QUIET on
create or replace function pg_temp.refused(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'Expected "%" but got "%"', msg, sqlerrm; end if;
    return;
  end;
  raise exception 'Not refused: %', sql;
end $$;

-- Regions
select pg_temp.refused($$insert into public.sixxab_sector_regions (sector, region) values ('agri', 'in-gj')$$, 'added by a migration');
select pg_temp.refused($$delete from public.sixxab_sector_regions where sector = 'agri'$$, 'added by a migration');
select pg_temp.refused($$update public.sixxab_sector_regions set law = true where sector = 'agri' and region = 'in-mh'$$, 'named person');
select pg_temp.refused($$update public.sixxab_sector_regions set open = true, changed_by = 'admin@x.com' where sector = 'agri' and region = 'in-mh'$$, 'six launch checks');
update public.sixxab_sector_regions set law = true, privacy = true, changed_by = 'admin@x.com' where sector = 'agri' and region = 'in-mh';
select pg_temp.refused($$update public.sixxab_sector_regions set open = true, changed_by = 'admin@x.com' where sector = 'agri' and region = 'in-mh'$$, 'six launch checks');

-- Contacts while closed: samples only
select pg_temp.refused($$insert into public.sixxab_sector_contacts (sector, region, sample, role, name, phone, consent_text) values ('agri', 'in-mh', false, 'farmer', 'Real Person', '9999999999', 'I agree that SIXXAB may contact me about this.')$$, 'not open here yet');
insert into public.sixxab_sector_contacts (id, sector, region, sample, role, name, phone, consent_text)
  values ('00000000-0000-0000-0000-000000000001', 'agri', 'in-mh', true, 'farmer', 'Sample Farmer', '555 0142', 'I agree that SIXXAB may contact me about this.');
select pg_temp.refused($$insert into public.sixxab_sector_contacts (sector, region, sample, role, name, consent_text) values ('agri', 'in-mh', true, 'farmer', 'No Contact', 'I agree that SIXXAB may contact me about this.')$$, 'phone or email');

-- Open the region with all six checks, then a real person may be saved
update public.sixxab_sector_regions set grievance = true, data = true, ads = true, pay = true, open = true, changed_by = 'admin@x.com' where sector = 'agri' and region = 'in-mh';
insert into public.sixxab_sector_contacts (id, sector, region, sample, role, name, email, consent_text)
  values ('00000000-0000-0000-0000-000000000002', 'agri', 'in-mh', false, 'buyer', 'Real Buyer', 'buyer@example.com', 'I agree that SIXXAB may contact me about this.');

-- Edits
select pg_temp.refused($$update public.sixxab_sector_contacts set name = 'Changed' where id = '00000000-0000-0000-0000-000000000002'$$, 'can only be erased');
select pg_temp.refused($$update public.sixxab_sector_contacts set consent_text = 'Something else that is long enough.' where id = '00000000-0000-0000-0000-000000000002'$$, 'cannot be edited');
select pg_temp.refused($$delete from public.sixxab_sector_contacts where id = '00000000-0000-0000-0000-000000000002'$$, 'instead of deleting');
update public.sixxab_sector_contacts set crm_contact_id = 'c-1' where id = '00000000-0000-0000-0000-000000000002';
select pg_temp.refused($$update public.sixxab_sector_contacts set crm_contact_id = 'c-2' where id = '00000000-0000-0000-0000-000000000002'$$, 'already set');
update public.sixxab_sector_contacts set withdrawn_at = now() where id = '00000000-0000-0000-0000-000000000002';
select pg_temp.refused($$update public.sixxab_sector_contacts set withdrawn_at = now() + interval '1 day' where id = '00000000-0000-0000-0000-000000000002'$$, 'already withdrew');

-- Erase
select pg_temp.refused($$select public.sixxab_sector_erase('00000000-0000-0000-0000-000000000002', '')$$, 'named person');
select public.sixxab_sector_erase('00000000-0000-0000-0000-000000000002', 'admin@x.com');
do $$ begin
  if exists (select 1 from public.sixxab_sector_contacts where id = '00000000-0000-0000-0000-000000000002' and (name is not null or email is not null or need is not null or erased_at is null)) then
    raise exception 'Erase left details behind';
  end if;
  if not exists (select 1 from public.sixxab_sector_log where action = 'erase' and ref = '00000000-0000-0000-0000-000000000002') then raise exception 'Erase was not logged'; end if;
end $$;
select pg_temp.refused($$update public.sixxab_sector_contacts set withdrawn_at = null where id = '00000000-0000-0000-0000-000000000002'$$, 'were erased');

-- The log is append-only
select pg_temp.refused($$delete from public.sixxab_sector_log$$, 'cannot be changed');
select pg_temp.refused($$update public.sixxab_sector_log set actor = 'x'$$, 'cannot be changed');

-- Closing a region again is allowed
update public.sixxab_sector_regions set open = false, changed_by = 'admin@x.com' where sector = 'agri' and region = 'in-mh';
\echo 'sector kit database rules: all checks passed'
