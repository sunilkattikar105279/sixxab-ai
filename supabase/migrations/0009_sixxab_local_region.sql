-- SIXXAB Local joins the shared sector back end (docs/local.md). Run once in the SQL Editor of the main sixxab.ai project, after 0003.
-- The guard trigger lets regions be added only by a migration, so it is off for this one insert, inside the transaction.
-- The new region starts closed: all six launch checks must be ticked by a named person before a real person can be saved.
begin;
alter table public.sixxab_sector_regions disable trigger sixxab_sector_regions_guard;
insert into public.sixxab_sector_regions (sector, region) values ('local', 'in') on conflict do nothing;
alter table public.sixxab_sector_regions enable trigger sixxab_sector_regions_guard;
commit;
