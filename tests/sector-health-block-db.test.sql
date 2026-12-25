-- Run after migrations 0003 and 0005 on a scratch Postgres: psql -v ON_ERROR_STOP=1 -f tests/sector-health-block-db.test.sql
\set QUIET on
begin;
do $$
declare q text;
begin
  update sixxab_sector_regions set law=true,privacy=true,grievance=true,data=true,ads=true,pay=true,changed_by='boss' where sector in ('health','agri');
  foreach q in array array[
    $q$update sixxab_sector_regions set open = true, changed_by = 'boss' where sector = 'health'$q$,
    $q$insert into sixxab_sector_contacts (sector, region, sample, role, name, phone, consent_text) values ('health', 'in', true, 'clinic', 'Asha', '555 0142', 'I agree to be contacted.')$q$,
    $q$insert into sixxab_sector_contacts (sector, region, sample, role, name, phone, consent_text) values ('health', 'in', false, 'clinic', 'Asha', '555 0142', 'I agree to be contacted.')$q$] loop
    begin execute q; raise exception 'should be refused: %', q; exception when others then if sqlerrm not like '%its own desk%' and sqlerrm not like '%not open here yet%' then raise; end if; end;
  end loop;
  assert not exists (select 1 from sixxab_sector_regions where sector = 'health' and open), 'Health stays closed';
  update sixxab_sector_regions set open = true, changed_by = 'boss' where sector = 'agri';
  insert into sixxab_sector_contacts (sector, region, sample, role, name, phone, consent_text) values ('agri', 'in-mh', false, 'farmer', 'Ravi', '555 0143', 'I agree to be contacted.');
end $$;
rollback;
\echo 'HEALTH BLOCK TESTS PASSED'
