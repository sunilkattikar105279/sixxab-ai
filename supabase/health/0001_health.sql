-- SIXXAB Health tables. Run it once. For the sample pilot, in the main sixxab-ai Supabase project: it only adds health_ tables
-- and functions and touches nothing else. Before real people, in a separate project in Mumbai. Setup: docs/health.md.
--
-- The rules live here, so no agent, page or server bug can step past them:
--   * no real person and no real business until every launch check for the country is done
--   * no reply, post or order without a named person's approval
--   * names and phones sit in one table that can be erased; the log is append-only and holds neither
-- One transaction: if any line fails, nothing is changed.

begin;

create table public.health_countries (
  id text primary key check (id ~ '^[a-z]{2}$'),
  law boolean not null default false,
  privacy boolean not null default false,
  grievance boolean not null default false,
  data boolean not null default false,
  ads boolean not null default false,
  pay boolean not null default false,
  open boolean not null default false,
  changed_by text
);
insert into public.health_countries (id) values ('in'), ('us'), ('ca'), ('af'), ('gb'), ('ae');

create table public.health_desks (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('hospital', 'supplier')),
  name text not null check (length(name) between 2 and 120),
  city text not null check (length(city) between 2 and 80),
  country text not null references public.health_countries(id),
  sample boolean not null,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'closed')),
  approved_by text,
  created_at timestamptz not null default now()
);

create table public.health_members (
  desk_id uuid not null references public.health_desks(id),
  email text not null check (email = lower(email) and length(email) <= 200),
  created_at timestamptz not null default now(),
  primary key (desk_id, email)
);
create index health_members_email on public.health_members (email);

-- The only table with personal details. Erasing blanks the name and phone and keeps an empty row.
create table public.health_contacts (
  id uuid primary key default gen_random_uuid(),
  country text not null references public.health_countries(id),
  sample boolean not null,
  name text check (length(name) <= 80),
  phone text check (length(phone) <= 20),
  -- Exactly what the person was shown, in which language, and which approved version of the notice.
  consent_text text not null check (length(consent_text) between 20 and 1000),
  consent_lang text not null default 'English' check (length(consent_lang) <= 30),
  consent_version text not null default 'draft-1' check (length(consent_version) <= 30),
  consent_at timestamptz not null default now(),
  withdraw_hash text unique,
  erased_at timestamptz
);

create table public.health_requests (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.health_desks(id),
  contact_id uuid not null unique references public.health_contacts(id),
  need text not null check (length(need) <= 60),
  city text not null check (length(city) <= 80),
  lang text not null check (length(lang) <= 30),
  stage text not null default 'new' check (stage in ('new', 'replied', 'booked', 'withdrawn')),
  draft text check (length(draft) <= 1500),
  approved_by text,
  created_at timestamptz not null default now()
);
create index health_requests_desk on public.health_requests (desk_id, created_at desc);

create table public.health_rfqs (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.health_desks(id),
  cat smallint not null check (cat between 0 and 30),
  what text not null check (length(what) between 4 and 200),
  city text not null check (length(city) <= 80),
  -- SIXXAB's fee, paid by the supplier on supplies only. Shown to both sides.
  pct numeric(4, 2) not null check (pct between 5 and 10),
  stage text not null default 'open' check (stage in ('open', 'ordered', 'invoiced', 'closed')),
  win uuid,
  ordered_by text,
  fee_minor bigint,
  created_at timestamptz not null default now()
);
create index health_rfqs_desk on public.health_rfqs (desk_id, created_at desc);

create table public.health_quotes (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.health_rfqs(id),
  desk_id uuid not null references public.health_desks(id),
  price_minor bigint not null check (price_minor between 1 and 100000000000),
  tax numeric(4, 2) not null check (tax between 0 and 40),
  warranty smallint not null check (warranty between 0 and 15),
  days smallint not null check (days between 1 and 365),
  service text not null default '' check (length(service) <= 80),
  created_at timestamptz not null default now(),
  unique (rfq_id, desk_id)
);
alter table public.health_rfqs add constraint health_rfqs_win foreign key (win) references public.health_quotes(id);

create table public.health_posts (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.health_desks(id),
  title text not null check (length(title) between 2 and 120),
  text text not null check (length(text) between 5 and 3000),
  reg text not null default '' check (length(reg) <= 60),
  -- How many problems the advert checker found in exactly this text.
  problems smallint not null check (problems >= 0),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'back')),
  decided_by text,
  created_at timestamptz not null default now()
);
create index health_posts_desk on public.health_posts (desk_id, created_at desc);

-- Who did what and who looked. Ids only: never a name, phone or message.
create table public.health_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null check (length(actor) <= 200),
  action text not null check (action ~ '^[a-z_]{3,40}$'),
  desk_id uuid,
  ref uuid
);
create index health_log_at on public.health_log (at desc);

-- ---------- gates ----------

create function public.health_guard_country() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' then raise exception 'Countries are added by a migration'; end if;
  if new.changed_by is null then raise exception 'A named person must change launch checks'; end if;
  if not (new.law and new.privacy and new.grievance and new.data and new.ads and new.pay) then
    if new.open and not old.open then raise exception 'Finish all six launch checks first'; end if;
    new.open := false; -- taking a check back closes the country
  end if;
  return new;
end $$;
create trigger health_countries_guard before insert or update or delete on public.health_countries for each row execute function public.health_guard_country();

create function public.health_is_open(p_country text) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select c.open from public.health_countries c where c.id = p_country), false);
$$;

create function public.health_guard_desk() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and not new.sample and not public.health_is_open(new.country) then raise exception 'This country is not open yet, so only sample desks can be added'; end if;
  if tg_op = 'UPDATE' and (new.sample, new.kind, new.country) is distinct from (old.sample, old.kind, old.country) then
    raise exception 'A desk cannot change its kind, country or sample mark';
  end if;
  if new.status = 'approved' and new.approved_by is null then raise exception 'A named person must approve a desk'; end if;
  if new.status = 'approved' and not new.sample and not public.health_is_open(new.country) then raise exception 'This country is not open yet, so only sample desks can be approved'; end if;
  if new.status = 'closed' and exists (select 1 from public.health_requests r join public.health_contacts c on c.id = r.contact_id where r.desk_id = new.id and c.erased_at is null) then
    raise exception 'Erase this desk''s people before closing it';
  end if;
  return new;
end $$;
create trigger health_desks_guard before insert or update on public.health_desks for each row execute function public.health_guard_desk();

-- An approved desk of the right kind. A real desk also needs its country to be open at this moment.
create function public.health_check_desk(p_desk uuid, p_kind text) returns public.health_desks language plpgsql stable set search_path = '' as $$
declare d public.health_desks;
begin
  select * into d from public.health_desks where id = p_desk;
  if d.id is null or d.status <> 'approved' or d.kind <> p_kind then raise exception 'This desk is not open for that'; end if;
  if not d.sample and not public.health_is_open(d.country) then raise exception 'This country is not open yet'; end if;
  return d;
end $$;

create function public.health_guard_contact() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.sample and not public.health_is_open(new.country) then raise exception 'This country is not open yet, so real people cannot be saved'; end if;
    return new;
  end if;
  if old.erased_at is not null then raise exception 'These details were erased'; end if;
  if new.erased_at is null or new.name is not null or new.phone is not null then raise exception 'Contact details can only be erased'; end if;
  if (new.id, new.country, new.sample, new.consent_text, new.consent_lang, new.consent_version, new.consent_at) is distinct from (old.id, old.country, old.sample, old.consent_text, old.consent_lang, old.consent_version, old.consent_at) then raise exception 'A consent record cannot be edited'; end if;
  return new;
end $$;
create trigger health_contacts_guard before insert or update on public.health_contacts for each row execute function public.health_guard_contact();

create function public.health_guard_request() returns trigger language plpgsql set search_path = '' as $$
declare d public.health_desks; c public.health_contacts;
begin
  if tg_op = 'INSERT' then
    d := public.health_check_desk(new.desk_id, 'hospital');
    select * into c from public.health_contacts where id = new.contact_id;
    if c.sample is distinct from d.sample or c.country <> d.country then raise exception 'Sample and real records cannot be mixed'; end if;
    if new.stage <> 'new' or new.approved_by is not null then raise exception 'A request starts as new'; end if;
    return new;
  end if;
  if old.stage = 'withdrawn' then raise exception 'This person withdrew'; end if;
  if new.stage = 'withdrawn' then
    -- Someone who once saw the name must not be able to match it to what is left: the service, language and time go too.
    if (new.id, new.desk_id, new.contact_id) is distinct from (old.id, old.desk_id, old.contact_id) then raise exception 'A request cannot be rewritten'; end if;
    new.draft := null; new.need := 'Erased'; new.lang := ''; new.created_at := date_trunc('month', old.created_at);
    return new;
  end if;
  if (new.id, new.desk_id, new.contact_id, new.need, new.city, new.lang, new.created_at) is distinct from (old.id, old.desk_id, old.contact_id, old.need, old.city, old.lang, old.created_at) then raise exception 'A request cannot be rewritten'; end if;
  perform public.health_check_desk(new.desk_id, 'hospital');
  if old.stage <> 'new' and (new.draft, new.approved_by) is distinct from (old.draft, old.approved_by) then raise exception 'An approved reply cannot be changed'; end if;
  if new.stage = old.stage then
    if new.stage = 'new' and new.approved_by is not null then raise exception 'Approve the reply to move this on'; end if;
    return new;
  end if;
  if old.stage = 'new' and new.stage = 'replied' then
    if new.approved_by is null or coalesce(length(new.draft), 0) < 5 then raise exception 'A person must approve a written reply first'; end if;
    if new.draft is distinct from old.draft then raise exception 'Approve exactly the reply that was saved'; end if;
    return new;
  end if;
  if old.stage = 'replied' and new.stage = 'booked' then return new; end if;
  raise exception 'That step is not allowed';
end $$;
create trigger health_requests_guard before insert or update on public.health_requests for each row execute function public.health_guard_request();

create function public.health_guard_rfq() returns trigger language plpgsql set search_path = '' as $$
declare v_price bigint; v_supplier uuid;
begin
  if tg_op = 'INSERT' then
    perform public.health_check_desk(new.desk_id, 'hospital');
    if new.stage <> 'open' or new.win is not null or new.ordered_by is not null or new.fee_minor is not null then raise exception 'A supply request starts open'; end if;
    return new;
  end if;
  if (new.id, new.desk_id, new.cat, new.what, new.city, new.pct, new.created_at) is distinct from (old.id, old.desk_id, old.cat, old.what, old.city, old.pct, old.created_at) then raise exception 'A supply request cannot be rewritten'; end if;
  if old.stage = 'open' and new.stage = 'ordered' then
    perform public.health_check_desk(new.desk_id, 'hospital');
    if new.ordered_by is null then raise exception 'A named person must place the order'; end if;
    select q.price_minor, q.desk_id into v_price, v_supplier from public.health_quotes q where q.id = new.win and q.rfq_id = new.id;
    if v_price is null then raise exception 'Choose a quote for this request'; end if;
    perform public.health_check_desk(v_supplier, 'supplier'); -- a supplier closed since quoting cannot win
    new.fee_minor := round(v_price * new.pct / 100); -- always worked out here, never taken from the caller
    return new;
  end if;
  if (new.win, new.ordered_by, new.fee_minor) is distinct from (old.win, old.ordered_by, old.fee_minor) then raise exception 'An order cannot be changed'; end if;
  if (old.stage, new.stage) in (('open', 'closed'), ('ordered', 'invoiced')) then return new; end if;
  raise exception 'That step is not allowed';
end $$;
create trigger health_rfqs_guard before insert or update on public.health_rfqs for each row execute function public.health_guard_rfq();

create function public.health_guard_quote() returns trigger language plpgsql set search_path = '' as $$
declare r public.health_rfqs; s public.health_desks; h public.health_desks;
begin
  if tg_op = 'UPDATE' then raise exception 'A sent quote cannot be changed'; end if;
  s := public.health_check_desk(new.desk_id, 'supplier');
  -- Lock the request, so a quote cannot slip in while an order is being placed.
  select * into r from public.health_rfqs where id = new.rfq_id for update;
  if r.id is null or r.stage <> 'open' then raise exception 'This request is closed'; end if;
  h := public.health_check_desk(r.desk_id, 'hospital');
  if h.sample is distinct from s.sample or h.country <> s.country then raise exception 'Sample and real records cannot be mixed'; end if;
  return new;
end $$;
create trigger health_quotes_guard before insert or update on public.health_quotes for each row execute function public.health_guard_quote();

create function public.health_guard_post() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.health_check_desk(new.desk_id, 'hospital');
    if new.status <> 'waiting' or new.decided_by is not null then raise exception 'A post starts as waiting'; end if;
    return new;
  end if;
  if (new.id, new.desk_id, new.title, new.text, new.reg, new.problems, new.created_at) is distinct from (old.id, old.desk_id, old.title, old.text, old.reg, old.problems, old.created_at) then raise exception 'Write a new post instead of changing this one'; end if;
  if old.status <> 'waiting' then raise exception 'This post was already decided'; end if;
  perform public.health_check_desk(new.desk_id, 'hospital');
  if new.decided_by is null then raise exception 'A named person must decide'; end if;
  if new.status = 'approved' and new.problems > 0 then raise exception 'Fix the problems first'; end if;
  return new;
end $$;
create trigger health_posts_guard before insert or update on public.health_posts for each row execute function public.health_guard_post();

create function public.health_no_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'This record is kept as it is'; end $$;
create trigger health_log_keep before update or delete on public.health_log for each row execute function public.health_no_change();
create trigger health_log_keep_all before truncate on public.health_log for each statement execute function public.health_no_change();

-- Erases a person in one step: details gone, request withdrawn, draft reply gone, and a log line with the id only.
create function public.health_erase(p_contact uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v_desk uuid;
begin
  update public.health_requests set stage = 'withdrawn' where contact_id = p_contact and stage <> 'withdrawn' returning desk_id into v_desk;
  update public.health_contacts set name = null, phone = null, withdraw_hash = null, erased_at = now() where id = p_contact and erased_at is null;
  if not found then raise exception 'Those details were already erased or never existed'; end if;
  insert into public.health_log (actor, action, desk_id, ref) values (p_by, 'erased', v_desk, p_contact);
end $$;

-- Closes a desk and erases its people in one step, by id: nobody has to open their details. Real people who still wait for a
-- reply come first, so a desk with new enquiries does not close.
create function public.health_close_desk(p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v_contact uuid;
begin
  if exists (select 1 from public.health_requests r join public.health_desks d on d.id = r.desk_id where r.desk_id = p_desk and r.stage = 'new' and not d.sample) then
    raise exception 'People are still waiting for a reply from this desk';
  end if;
  for v_contact in select c.id from public.health_requests r join public.health_contacts c on c.id = r.contact_id where r.desk_id = p_desk and c.erased_at is null loop
    perform public.health_erase(v_contact, p_by);
  end loop;
  update public.health_desks set status = 'closed' where id = p_desk and status = 'approved';
  if not found then raise exception 'This desk is already closed'; end if;
  insert into public.health_log (actor, action, desk_id) values (p_by, 'desk_closed', p_desk);
end $$;

-- ---------- access: only the server (service role). No policy means no one else reads or writes a row ----------
do $$
declare t text;
begin
  foreach t in array array['countries', 'desks', 'members', 'contacts', 'requests', 'rfqs', 'quotes', 'posts', 'log'] loop
    execute format('alter table public.health_%s enable row level security', t);
    execute format('revoke all on public.health_%s from anon, authenticated', t);
  end loop;
end $$;
revoke execute on function public.health_erase(uuid, text), public.health_close_desk(uuid, text), public.health_is_open(text), public.health_check_desk(uuid, text) from public, anon, authenticated;
grant execute on function public.health_erase(uuid, text), public.health_close_desk(uuid, text), public.health_is_open(text), public.health_check_desk(uuid, text) to service_role;

notify pgrst, 'reload schema';

commit;
