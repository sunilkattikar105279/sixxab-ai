-- SIXXAB Energy, Labs, Freight, Skills, Kitchens and Junction join the shared sector back end (docs/supply-platforms.md).
-- Run once in the SQL Editor of the main sixxab.ai project, after 0003. Same pattern as 0009: the guard trigger lets regions be added only
-- by a migration, so it is off for this one insert, inside the transaction. Every new region starts closed: all six launch checks must be
-- ticked by a named person before a real person can be saved.
begin;
alter table public.sixxab_sector_regions disable trigger sixxab_sector_regions_guard;
insert into public.sixxab_sector_regions (sector, region) values
  ('energy', 'in'), ('labs', 'in'), ('freight', 'in'), ('skills', 'in'), ('kitchens', 'in'), ('junction', 'in')
  on conflict do nothing;
alter table public.sixxab_sector_regions enable trigger sixxab_sector_regions_guard;
commit;
