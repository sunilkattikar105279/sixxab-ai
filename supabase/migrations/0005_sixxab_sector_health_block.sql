-- 0005: keeps SIXXAB Health out of the shared sector back end (0003). Health has its own desk with stricter rules
-- (supabase/health/0001_health.sql). Without this, opening Health here would put what people ask a clinic for into the main
-- project and copy it to the CRM, whose log cannot be erased.
-- Run it once in the main sixxab.ai Supabase project, after 0003. Safe to run again.

begin;

create or replace function public.sixxab_sector_health_block() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'sixxab_sector_contacts' then
    if new.sector = 'health' then raise exception 'SIXXAB Health takes requests only through its own desk'; end if;
  elsif new.sector = 'health' and new.open then
    raise exception 'SIXXAB Health takes requests only through its own desk';
  end if;
  return new;
end $$;

-- If Health was already opened here, close it, and say so in the log.
insert into public.sixxab_sector_log (sector, actor, action, ref)
  select sector, 'migration 0005', 'close', region from public.sixxab_sector_regions where sector = 'health' and open;
update public.sixxab_sector_regions set open = false, changed_by = 'migration 0005' where sector = 'health' and open;

drop trigger if exists sixxab_sector_regions_health on public.sixxab_sector_regions;
create trigger sixxab_sector_regions_health before insert or update on public.sixxab_sector_regions
  for each row execute function public.sixxab_sector_health_block();
-- Inserts only, so anything saved before can still be erased.
drop trigger if exists sixxab_sector_contacts_health on public.sixxab_sector_contacts;
create trigger sixxab_sector_contacts_health before insert on public.sixxab_sector_contacts
  for each row execute function public.sixxab_sector_health_block();

commit;
