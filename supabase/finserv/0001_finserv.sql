-- SIXXAB Finserv: the adviser desk's tables. For the sample pilot, run it once in the main sixxab.ai project: it only adds
-- finserv_ tables and functions. Real people need a separate project in the Mumbai region (ap-south-1). Setup: docs/finserv.md.
--
-- The rules live here, so no agent, page or server bug can step past them:
--   * no real person and no real adviser until every launch check for the country is done
--   * no loan or account request without the desk's lender agreement, no insurance without its IRDAI registration
--   * no reply or reminder without a named person's approval, and no bank sees a request until the person agreed to that bank
--   * names and phones sit in one table that can be erased; the log is append-only and holds neither
-- One transaction: if any line fails, nothing is changed.

begin;

create table public.finserv_countries (
  id text primary key check (id ~ '^[a-z]{2}$'),
  law boolean not null default false,
  entity boolean not null default false,
  privacy boolean not null default false,
  grievance boolean not null default false,
  offers boolean not null default false,
  pay boolean not null default false,
  open boolean not null default false,
  changed_by text
);
insert into public.finserv_countries (id) values ('in');

create table public.finserv_desks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  city text not null check (length(city) between 2 and 80),
  country text not null references public.finserv_countries(id),
  -- The adviser's own agreement with a bank or NBFC, and their own IRDAI registration. Empty means they may not do that work.
  loan_ref text not null default '' check (length(loan_ref) <= 80),
  irdai_reg text not null default '' check (length(irdai_reg) <= 80),
  sample boolean not null,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'closed')),
  approved_by text,
  created_at timestamptz not null default now(),
  check (loan_ref <> '' or irdai_reg <> '')
);

create table public.finserv_members (
  desk_id uuid not null references public.finserv_desks(id),
  email text not null check (email = lower(email) and length(email) <= 200),
  created_at timestamptz not null default now(),
  primary key (desk_id, email)
);
create index finserv_members_email on public.finserv_members (email);

-- The only table with personal details. Erasing blanks the name and phone and keeps an empty row.
create table public.finserv_contacts (
  id uuid primary key default gen_random_uuid(),
  country text not null references public.finserv_countries(id),
  sample boolean not null,
  name text check (length(name) <= 80),
  phone text check (length(phone) <= 20),
  consent_text text not null check (length(consent_text) between 20 and 1000),
  consent_lang text not null check (length(consent_lang) <= 30),
  consent_version text not null check (length(consent_version) <= 30),
  consent_at timestamptz not null default now(),
  withdraw_hash text unique,
  erased_at timestamptz
);

create table public.finserv_requests (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.finserv_desks(id),
  contact_id uuid not null unique references public.finserv_contacts(id),
  kind text not null check (kind in ('bank', 'cover')),
  need text not null check (length(need) <= 60),
  city text not null check (length(city) <= 80),
  lang text not null check (length(lang) <= 30),
  stage text not null default 'new' check (stage in ('new', 'replied', 'passed', 'done', 'withdrawn')),
  draft text check (length(draft) <= 1500),
  approved_by text,
  -- The one bank or insurer the person agreed to, and who on the desk recorded that.
  passed_to text check (length(passed_to) between 2 and 120),
  agreed_by text,
  created_at timestamptz not null default now()
);
create index finserv_requests_desk on public.finserv_requests (desk_id, created_at desc);

-- A checklist only: the name of a paper and whether the person has it ready. Never the paper or its number.
create table public.finserv_papers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.finserv_requests(id),
  item text not null check (length(item) between 2 and 80),
  ready boolean not null default false,
  unique (request_id, item)
);

create table public.finserv_renewals (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.finserv_desks(id),
  contact_id uuid not null unique references public.finserv_contacts(id),
  policy text not null check (length(policy) <= 60),
  due date not null,
  lang text not null check (length(lang) <= 30),
  stage text not null default 'due' check (stage in ('due', 'reminded', 'renewed', 'lapsed', 'withdrawn')),
  draft text check (length(draft) <= 1500),
  approved_by text,
  created_at timestamptz not null default now()
);
create index finserv_renewals_desk on public.finserv_renewals (desk_id, due);

-- Who did what and who looked. Ids only: never a name, phone or message.
create table public.finserv_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null check (length(actor) <= 200),
  action text not null check (action ~ '^[a-z_]{3,40}$'),
  desk_id uuid,
  ref uuid
);
create index finserv_log_at on public.finserv_log (at desc);

-- ---------- gates ----------

create function public.finserv_guard_country() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' then raise exception 'Countries are added by a migration'; end if;
  if new.changed_by is null then raise exception 'A named person must change launch checks'; end if;
  if not (new.law and new.entity and new.privacy and new.grievance and new.offers and new.pay) then
    if new.open and not old.open then raise exception 'Finish all six launch checks first'; end if;
    new.open := false; -- taking a check back closes the country
  end if;
  return new;
end $$;
create trigger finserv_countries_guard before insert or update or delete on public.finserv_countries for each row execute function public.finserv_guard_country();

create function public.finserv_is_open(p_country text) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select c.open from public.finserv_countries c where c.id = p_country), false);
$$;

create function public.finserv_guard_desk() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.sample, new.country) is distinct from (old.sample, old.country) then raise exception 'A desk cannot change its country or sample mark'; end if;
  if tg_op = 'UPDATE' and old.status = 'closed' and new.status <> 'closed' then raise exception 'A closed desk stays closed'; end if;
  if new.status = 'approved' and new.approved_by is null then raise exception 'A named person must approve a desk'; end if;
  if not new.sample and new.status <> 'closed' and not public.finserv_is_open(new.country) then raise exception 'This country is not open yet, so only sample desks can be added'; end if;
  if new.status = 'closed' and exists (
    select 1 from public.finserv_contacts c where c.erased_at is null and c.id in (
      select r.contact_id from public.finserv_requests r where r.desk_id = new.id union all select n.contact_id from public.finserv_renewals n where n.desk_id = new.id)) then
    raise exception 'Erase this desk''s people before closing it';
  end if;
  return new;
end $$;
create trigger finserv_desks_guard before insert or update on public.finserv_desks for each row execute function public.finserv_guard_desk();

-- An approved desk that is allowed to do this kind of work. A real desk also needs its country to be open at this moment.
create function public.finserv_check_desk(p_desk uuid, p_kind text) returns public.finserv_desks language plpgsql stable set search_path = '' as $$
declare d public.finserv_desks;
begin
  select * into d from public.finserv_desks where id = p_desk;
  if d.id is null or d.status <> 'approved' then raise exception 'This desk is not open'; end if;
  if not d.sample and not public.finserv_is_open(d.country) then raise exception 'This country is not open yet'; end if;
  if p_kind = 'bank' and d.loan_ref = '' then raise exception 'This desk has no lender agreement, so it cannot take loan or account requests'; end if;
  if p_kind = 'cover' and d.irdai_reg = '' then raise exception 'This desk has no IRDAI registration, so it cannot do insurance work'; end if;
  return d;
end $$;

create function public.finserv_guard_contact() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.sample and not public.finserv_is_open(new.country) then raise exception 'This country is not open yet, so real people cannot be saved'; end if;
    return new;
  end if;
  if old.erased_at is not null then raise exception 'These details were erased'; end if;
  if new.erased_at is null or new.name is not null or new.phone is not null then raise exception 'Contact details can only be erased'; end if;
  if (new.id, new.country, new.sample, new.consent_text, new.consent_lang, new.consent_version, new.consent_at) is distinct from (old.id, old.country, old.sample, old.consent_text, old.consent_lang, old.consent_version, old.consent_at) then raise exception 'A consent record cannot be edited'; end if;
  return new;
end $$;
create trigger finserv_contacts_guard before insert or update on public.finserv_contacts for each row execute function public.finserv_guard_contact();

create function public.finserv_check_contact(p_contact uuid, d public.finserv_desks) returns void language plpgsql stable set search_path = '' as $$
declare c public.finserv_contacts;
begin
  select * into c from public.finserv_contacts where id = p_contact;
  if c.erased_at is not null then raise exception 'These details were erased'; end if;
  if c.sample is distinct from d.sample or c.country <> d.country then raise exception 'Sample and real records cannot be mixed'; end if;
  if exists (select 1 from public.finserv_requests r where r.contact_id = p_contact) or exists (select 1 from public.finserv_renewals n where n.contact_id = p_contact) then raise exception 'These details already belong to another record'; end if;
end $$;

create function public.finserv_guard_request() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.finserv_check_contact(new.contact_id, public.finserv_check_desk(new.desk_id, new.kind));
    if new.stage <> 'new' or new.approved_by is not null or new.passed_to is not null or new.agreed_by is not null then raise exception 'A request starts as new'; end if;
    return new;
  end if;
  if old.stage = 'withdrawn' then raise exception 'This person withdrew'; end if;
  if new.stage = 'withdrawn' then
    if (new.id, new.desk_id, new.contact_id) is distinct from (old.id, old.desk_id, old.contact_id) then raise exception 'A request cannot be rewritten'; end if;
    -- Someone who once saw the name must not be able to match it to what is left.
    new.draft := null; new.need := 'Erased'; new.lang := ''; new.passed_to := null; new.created_at := date_trunc('month', old.created_at);
    return new;
  end if;
  if (new.id, new.desk_id, new.contact_id, new.kind, new.need, new.city, new.lang, new.created_at) is distinct from (old.id, old.desk_id, old.contact_id, old.kind, old.need, old.city, old.lang, old.created_at) then raise exception 'A request cannot be rewritten'; end if;
  perform public.finserv_check_desk(new.desk_id, new.kind);
  if old.stage <> 'new' and (new.draft, new.approved_by) is distinct from (old.draft, old.approved_by) then raise exception 'An approved reply cannot be changed'; end if;
  if new.stage <> 'passed' and (new.passed_to, new.agreed_by) is distinct from (old.passed_to, old.agreed_by) then raise exception 'Record the bank when you pass the request on'; end if;
  if new.stage = old.stage then
    if (new.approved_by, new.passed_to, new.agreed_by) is distinct from (old.approved_by, old.passed_to, old.agreed_by) then raise exception 'That step is not allowed'; end if;
    return new;
  end if;
  if old.stage = 'new' and new.stage = 'replied' then
    if new.approved_by is null or coalesce(length(new.draft), 0) < 5 then raise exception 'A person must approve a written reply first'; end if;
    if new.draft is distinct from old.draft then raise exception 'Approve exactly the reply that was saved'; end if;
    return new;
  end if;
  if old.stage = 'replied' and new.stage = 'passed' then
    if new.passed_to is null or new.agreed_by is null then raise exception 'Name the bank or insurer the person agreed to'; end if;
    return new;
  end if;
  if old.stage in ('replied', 'passed') and new.stage = 'done' then return new; end if;
  raise exception 'That step is not allowed';
end $$;
create trigger finserv_requests_guard before insert or update on public.finserv_requests for each row execute function public.finserv_guard_request();

create function public.finserv_guard_paper() returns trigger language plpgsql set search_path = '' as $$
declare r public.finserv_requests;
begin
  select * into r from public.finserv_requests where id = new.request_id;
  if r.id is null or r.stage in ('withdrawn', 'done') then raise exception 'This request is closed'; end if;
  perform public.finserv_check_desk(r.desk_id, r.kind);
  if tg_op = 'UPDATE' and (new.id, new.request_id, new.item) is distinct from (old.id, old.request_id, old.item) then raise exception 'A checklist line cannot be rewritten'; end if;
  return new;
end $$;
create trigger finserv_papers_guard before insert or update on public.finserv_papers for each row execute function public.finserv_guard_paper();

create function public.finserv_guard_renewal() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.finserv_check_contact(new.contact_id, public.finserv_check_desk(new.desk_id, 'cover'));
    if new.stage <> 'due' or new.approved_by is not null then raise exception 'A renewal starts as due'; end if;
    return new;
  end if;
  if old.stage = 'withdrawn' then raise exception 'This person withdrew'; end if;
  if new.stage = 'withdrawn' then
    if (new.id, new.desk_id, new.contact_id) is distinct from (old.id, old.desk_id, old.contact_id) then raise exception 'A renewal cannot be rewritten'; end if;
    new.draft := null; new.policy := 'Erased'; new.lang := ''; new.due := date_trunc('year', old.due); new.created_at := date_trunc('month', old.created_at);
    return new;
  end if;
  if (new.id, new.desk_id, new.contact_id, new.policy, new.due, new.lang, new.created_at) is distinct from (old.id, old.desk_id, old.contact_id, old.policy, old.due, old.lang, old.created_at) then raise exception 'A renewal cannot be rewritten'; end if;
  perform public.finserv_check_desk(new.desk_id, 'cover');
  if old.stage <> 'due' and (new.draft, new.approved_by) is distinct from (old.draft, old.approved_by) then raise exception 'An approved reminder cannot be changed'; end if;
  if new.stage = old.stage then
    if new.approved_by is distinct from old.approved_by then raise exception 'That step is not allowed'; end if;
    return new;
  end if;
  if old.stage = 'due' and new.stage = 'reminded' then
    if new.approved_by is null or coalesce(length(new.draft), 0) < 5 then raise exception 'A person must approve a written reminder first'; end if;
    if new.draft is distinct from old.draft then raise exception 'Approve exactly the reminder that was saved'; end if;
    return new;
  end if;
  if old.stage in ('due', 'reminded') and new.stage in ('renewed', 'lapsed') then return new; end if;
  raise exception 'That step is not allowed';
end $$;
create trigger finserv_renewals_guard before insert or update on public.finserv_renewals for each row execute function public.finserv_guard_renewal();

create function public.finserv_no_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'This record is kept as it is'; end $$;
create trigger finserv_log_keep before update or delete on public.finserv_log for each row execute function public.finserv_no_change();
create trigger finserv_log_keep_all before truncate on public.finserv_log for each statement execute function public.finserv_no_change();

-- Erases a person in one step: details, message, checklist and policy gone, and a log line with the id only.
create function public.finserv_erase(p_contact uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v_desk uuid; v_request uuid;
begin
  update public.finserv_requests set stage = 'withdrawn' where contact_id = p_contact and stage <> 'withdrawn' returning id, desk_id into v_request, v_desk;
  delete from public.finserv_papers where request_id = v_request;
  if v_desk is null then update public.finserv_renewals set stage = 'withdrawn' where contact_id = p_contact and stage <> 'withdrawn' returning desk_id into v_desk; end if;
  update public.finserv_contacts set name = null, phone = null, withdraw_hash = null, erased_at = now() where id = p_contact and erased_at is null;
  if not found then raise exception 'Those details were already erased or never existed'; end if;
  insert into public.finserv_log (actor, action, desk_id, ref) values (p_by, 'erased', v_desk, p_contact);
end $$;

-- Closes a desk and erases its people in one step, by id: nobody has to open their details.
create function public.finserv_close_desk(p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v_contact uuid;
begin
  if exists (select 1 from public.finserv_requests r join public.finserv_desks d on d.id = r.desk_id where r.desk_id = p_desk and r.stage = 'new' and not d.sample) then
    raise exception 'People are still waiting for a reply from this desk';
  end if;
  for v_contact in select c.id from public.finserv_contacts c where c.erased_at is null and c.id in (
    select r.contact_id from public.finserv_requests r where r.desk_id = p_desk union all select n.contact_id from public.finserv_renewals n where n.desk_id = p_desk) loop
    perform public.finserv_erase(v_contact, p_by);
  end loop;
  update public.finserv_desks set status = 'closed' where id = p_desk and status = 'approved';
  if not found then raise exception 'This desk is already closed'; end if;
  insert into public.finserv_log (actor, action, desk_id) values (p_by, 'desk_closed', p_desk);
end $$;

-- ---------- access: only the server (service role). No policy means no one else reads or writes a row ----------
do $$
declare t text;
begin
  foreach t in array array['countries', 'desks', 'members', 'contacts', 'requests', 'papers', 'renewals', 'log'] loop
    execute format('alter table public.finserv_%s enable row level security', t);
    execute format('revoke all on public.finserv_%s from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.finserv_%s to service_role', t);
  end loop;
end $$;
revoke execute on function public.finserv_erase(uuid, text), public.finserv_close_desk(uuid, text), public.finserv_is_open(text), public.finserv_check_desk(uuid, text), public.finserv_check_contact(uuid, public.finserv_desks) from public, anon, authenticated;
grant execute on function public.finserv_erase(uuid, text), public.finserv_close_desk(uuid, text), public.finserv_is_open(text), public.finserv_check_desk(uuid, text), public.finserv_check_contact(uuid, public.finserv_desks) to service_role;

notify pgrst, 'reload schema';

commit;
