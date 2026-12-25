-- 0003: the shared back end every SIXXAB sector platform reuses (SIXXAB platform standard, steps 4 and 5; core/sectors.ts).
--
-- The rules live here, so no agent, page or server bug can step past them:
--   * a region of a sector opens only when all six launch checks are ticked by a named person
--   * no real person is saved for a closed region: only sample records, marked as samples
--   * names, phones, emails and what people asked sit in one table that can be erased; the log holds neither
--   * a consent record can never be edited, only erased
-- Health keeps its own database (supabase/health/0001_health.sql) until its pilot moves; this kit takes the other sectors.
-- Run it once in the main sixxab.ai Supabase project, SQL Editor. It runs as one transaction: if any line fails, nothing is
-- changed. Running it a second time fails on the first table, which is safe.

begin;

create table public.sixxab_sector_regions (
  sector text not null check (sector ~ '^[a-z]{2,12}$'),
  region text not null check (region ~ '^[a-z]{2}(-[a-z]{2})?$'),
  law boolean not null default false,
  privacy boolean not null default false,
  grievance boolean not null default false,
  data boolean not null default false,
  ads boolean not null default false,
  pay boolean not null default false,
  open boolean not null default false,
  changed_by text,
  changed_at timestamptz,
  primary key (sector, region)
);

-- Every sector starts closed in the places its rules pack covers.
insert into public.sixxab_sector_regions (sector, region) values
  ('estates', 'in-mh'), ('estates', 'in-ka'),
  ('tech', 'in'), ('tech', 'us'),
  ('health', 'in'), ('health', 'us'), ('health', 'ca'),
  ('agri', 'in-mh'), ('agri', 'in-ka'),
  ('finserv', 'in'),
  ('bazaar', 'in'),
  ('campus', 'in');

create function public.sixxab_sector_guard_region() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' then raise exception 'Sectors and regions are added by a migration'; end if;
  if (new.sector, new.region) is distinct from (old.sector, old.region) then raise exception 'A region cannot be renamed'; end if;
  if new.changed_by is null or length(new.changed_by) < 3 then raise exception 'A named person must change launch checks'; end if;
  if new.open and not (new.law and new.privacy and new.grievance and new.data and new.ads and new.pay) then
    raise exception 'Finish all six launch checks first';
  end if;
  new.changed_at := now();
  return new;
end $$;
create trigger sixxab_sector_regions_guard before insert or update or delete on public.sixxab_sector_regions
  for each row execute function public.sixxab_sector_guard_region();

create function public.sixxab_sector_is_open(p_sector text, p_region text) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select open from public.sixxab_sector_regions where sector = p_sector and region = p_region), false)
$$;

-- The only table with personal details. Erasing blanks them and keeps an empty row, so counts stay right.
create table public.sixxab_sector_contacts (
  id uuid primary key default gen_random_uuid(),
  sector text not null,
  region text not null,
  sample boolean not null,
  role text not null check (role ~ '^[a-z_]{2,20}$'),
  name text check (length(name) between 2 and 80),
  phone text check (length(phone) <= 20),
  email text check (email = lower(email) and length(email) <= 120),
  need text check (length(need) <= 300),
  lang text not null default 'en' check (lang in ('en', 'hi', 'mr')),
  -- Exactly what the person was shown, and which approved version of the notice.
  consent_text text not null check (length(consent_text) between 20 and 1000),
  consent_version text not null default 'draft-1' check (length(consent_version) <= 30),
  consent_at timestamptz not null default now(),
  source text not null default 'site' check (source ~ '^[a-z0-9-]{1,40}$'),
  crm_contact_id text check (length(crm_contact_id) <= 80),
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  erased_at timestamptz,
  erased_by text,
  foreign key (sector, region) references public.sixxab_sector_regions (sector, region)
);
create index sixxab_sector_contacts_list on public.sixxab_sector_contacts (sector, region, created_at desc);

create function public.sixxab_sector_guard_contact() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Erase the details instead of deleting the record'; end if;
  if tg_op = 'INSERT' then
    if not new.sample and not public.sixxab_sector_is_open(new.sector, new.region) then
      raise exception 'This platform is not open here yet, so real people cannot be saved';
    end if;
    if new.name is null or (new.phone is null and new.email is null) then raise exception 'Add a name and a phone or email'; end if;
    if new.withdrawn_at is not null or new.erased_at is not null then raise exception 'A new record starts active'; end if;
    return new;
  end if;
  if old.erased_at is not null then raise exception 'These details were erased'; end if;
  if (new.id, new.sector, new.region, new.sample, new.role, new.lang, new.consent_text, new.consent_version, new.consent_at, new.source, new.created_at)
     is distinct from (old.id, old.sector, old.region, old.sample, old.role, old.lang, old.consent_text, old.consent_version, old.consent_at, old.source, old.created_at) then
    raise exception 'A consent record cannot be edited';
  end if;
  -- Allowed: link the CRM lead once, withdraw once, or erase.
  if new.erased_at is not null then
    if new.name is not null or new.phone is not null or new.email is not null or new.need is not null or new.erased_by is null then
      raise exception 'Erasing blanks every detail and names who erased it';
    end if;
    return new;
  end if;
  if (new.name, new.phone, new.email, new.need) is distinct from (old.name, old.phone, old.email, old.need) then raise exception 'Contact details can only be erased'; end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then raise exception 'This person already withdrew'; end if;
  if old.crm_contact_id is not null and new.crm_contact_id is distinct from old.crm_contact_id then raise exception 'The CRM link is already set'; end if;
  return new;
end $$;
create trigger sixxab_sector_contacts_guard before insert or update or delete on public.sixxab_sector_contacts
  for each row execute function public.sixxab_sector_guard_contact();

create function public.sixxab_sector_erase(p_id uuid, p_by text) returns void language plpgsql set search_path = '' as $$
begin
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must erase details'; end if;
  update public.sixxab_sector_contacts set name = null, phone = null, email = null, need = null, erased_at = now(), erased_by = p_by
    where id = p_id and erased_at is null;
  insert into public.sixxab_sector_log (sector, actor, action, ref)
    select sector, p_by, 'erase', id::text from public.sixxab_sector_contacts where id = p_id;
end $$;

-- What happened, with ids and staff emails only: never a name, phone or message. Append-only.
create table public.sixxab_sector_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  sector text not null,
  actor text not null check (length(actor) <= 200),
  action text not null check (action ~ '^[a-z_]{2,30}$'),
  ref text check (length(ref) <= 80)
);
create function public.sixxab_sector_guard_log() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'The log cannot be changed'; end $$;
create trigger sixxab_sector_log_guard before update or delete on public.sixxab_sector_log
  for each row execute function public.sixxab_sector_guard_log();

-- Only the server (service role) reads or writes these tables. Browsers never see them.
alter table public.sixxab_sector_regions enable row level security;
alter table public.sixxab_sector_contacts enable row level security;
alter table public.sixxab_sector_log enable row level security;
revoke all on public.sixxab_sector_regions, public.sixxab_sector_contacts, public.sixxab_sector_log from anon, authenticated;
revoke execute on function public.sixxab_sector_erase(uuid, text), public.sixxab_sector_is_open(text, text) from public, anon, authenticated;

commit;
