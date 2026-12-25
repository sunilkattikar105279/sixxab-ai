-- 0004: SIXXAB Bazaar desks: shops ask, sellers quote, the shop chooses, the seller confirms. Run it after 0003 (the shared
-- sector kit), which holds the launch checks and the log used here. Setup: docs/bazaar.md.
--
-- The rules live here, so no agent, page or server bug can step past them:
--   * no real business until all six launch checks are done and the region is open: only sample desks before that
--   * only an approved seller of the same trade may quote, once, while the request is open
--   * a named person chooses, confirms and receives; an agreed price can never change
-- SIXXAB takes no payment and no share of the order, so there is no money column beyond the quote itself.
-- One transaction: if any line fails, nothing is changed.

begin;

create table public.sixxab_bazaar_desks (
  id uuid primary key default gen_random_uuid(),
  sector text not null default 'bazaar' check (sector = 'bazaar'),
  region text not null default 'in',
  kind text not null check (kind in ('shop', 'wholesaler', 'brand')),
  name text not null check (length(name) between 2 and 120),
  city text not null check (length(city) between 2 and 80),
  state text not null check (length(state) between 2 and 80),
  -- Position in content/bazaar/meta.json "groups".
  grp smallint not null check (grp between 0 and 20),
  sample boolean not null,
  -- GST number and licences were looked at by this person. A real seller cannot quote without it.
  papers_by text check (length(papers_by) between 3 and 200),
  status text not null default 'approved' check (status in ('approved', 'closed')),
  approved_by text not null check (length(approved_by) between 3 and 200),
  created_at timestamptz not null default now(),
  foreign key (sector, region) references public.sixxab_sector_regions (sector, region)
);

create table public.sixxab_bazaar_members (
  desk_id uuid not null references public.sixxab_bazaar_desks (id),
  email text not null check (email = lower(email) and length(email) <= 200),
  created_at timestamptz not null default now(),
  primary key (desk_id, email)
);
create index sixxab_bazaar_members_email on public.sixxab_bazaar_members (email);

create table public.sixxab_bazaar_needs (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.sixxab_bazaar_desks (id),
  want text not null check (length(want) between 3 and 160),
  grp smallint not null check (grp between 0 and 20),
  qty numeric(12, 2) not null check (qty > 0 and qty <= 10000000),
  unit text not null check (length(unit) between 1 and 20),
  city text not null check (length(city) between 2 and 80),
  state text not null check (length(state) between 2 and 80),
  by_date date not null,
  stage text not null default 'open' check (stage in ('open', 'chosen', 'ordered', 'delivered', 'cancelled')),
  win uuid,
  -- The chosen seller's desk. Always set by the trigger from "win".
  win_desk uuid references public.sixxab_bazaar_desks (id),
  posted_by text not null check (length(posted_by) between 3 and 200),
  chosen_by text,
  confirmed_by text,
  received_by text,
  cancelled_by text,
  created_at timestamptz not null default now()
);
create index sixxab_bazaar_needs_desk on public.sixxab_bazaar_needs (desk_id, created_at desc);
create index sixxab_bazaar_needs_open on public.sixxab_bazaar_needs (grp, created_at desc) where stage = 'open';

create index sixxab_bazaar_needs_stage on public.sixxab_bazaar_needs (stage, created_at desc);
create index sixxab_bazaar_needs_win_desk on public.sixxab_bazaar_needs (win_desk) where win_desk is not null;

create table public.sixxab_bazaar_quotes (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.sixxab_bazaar_needs (id),
  desk_id uuid not null references public.sixxab_bazaar_desks (id),
  price_minor bigint not null check (price_minor between 1 and 100000000000),
  gst numeric(4, 2) not null check (gst between 0 and 40),
  freight_minor bigint not null check (freight_minor between 0 and 100000000000),
  days smallint not null check (days between 0 and 180),
  waste numeric(4, 2) not null check (waste between 0 and 90),
  deliver_on date not null,
  sent_by text not null check (length(sent_by) between 3 and 200),
  declined_at timestamptz,
  created_at timestamptz not null default now(),
  unique (need_id, desk_id)
);
create index sixxab_bazaar_quotes_desk on public.sixxab_bazaar_quotes (desk_id, created_at desc);
alter table public.sixxab_bazaar_needs add constraint sixxab_bazaar_needs_win foreign key (win) references public.sixxab_bazaar_quotes (id);

-- Which person an entry is about, when it is not the one who acted. Staff emails only, like "actor".
alter table public.sixxab_sector_log add column about text check (length(about) <= 200);
create index sixxab_sector_log_sector on public.sixxab_sector_log (sector, at desc);

-- ---------- gates ----------

-- Closing a desk must not cross paths with a request, quote or choice being saved. Those share this lock; closing takes it alone.
create function public.sixxab_bazaar_guard_order() returns trigger language plpgsql set search_path = '' as $$
begin perform pg_advisory_xact_lock_shared(hashtext('sixxab_bazaar_close')); return null; end $$;
create trigger sixxab_bazaar_needs_order before insert or update on public.sixxab_bazaar_needs for each statement execute function public.sixxab_bazaar_guard_order();
create trigger sixxab_bazaar_quotes_order before insert or update on public.sixxab_bazaar_quotes for each statement execute function public.sixxab_bazaar_guard_order();
create trigger sixxab_bazaar_members_order before insert on public.sixxab_bazaar_members for each statement execute function public.sixxab_bazaar_guard_order();

create function public.sixxab_bazaar_guard_desk() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Close a desk instead of deleting it'; end if;
  if tg_op = 'INSERT' and not new.sample and not public.sixxab_sector_is_open(new.sector, new.region) then
    raise exception 'SIXXAB Bazaar is not open yet, so only sample desks can be added';
  end if;
  if tg_op = 'UPDATE' then
    if (new.id, new.sector, new.region, new.kind, new.grp, new.sample, new.approved_by, new.created_at)
       is distinct from (old.id, old.sector, old.region, old.kind, old.grp, old.sample, old.approved_by, old.created_at) then
      raise exception 'A desk cannot change its kind, trade or sample mark';
    end if;
    if old.status = 'closed' then raise exception 'This desk is closed'; end if;
  end if;
  return new;
end $$;
create trigger sixxab_bazaar_desks_guard before insert or update or delete on public.sixxab_bazaar_desks
  for each row execute function public.sixxab_bazaar_guard_desk();

-- A desk that may act right now. A real one also needs the region to be open at this moment, and a real seller checked papers.
create function public.sixxab_bazaar_desk(p_desk uuid, p_seller boolean) returns public.sixxab_bazaar_desks language plpgsql stable set search_path = '' as $$
declare d public.sixxab_bazaar_desks;
begin
  select * into d from public.sixxab_bazaar_desks where id = p_desk;
  if d.id is null or d.status <> 'approved' or (d.kind <> 'shop') is distinct from p_seller then raise exception 'This desk is not open for that'; end if;
  if not d.sample and not public.sixxab_sector_is_open(d.sector, d.region) then raise exception 'SIXXAB Bazaar is not open yet'; end if;
  if p_seller and not d.sample and d.papers_by is null then raise exception 'The seller''s papers have not been checked yet'; end if;
  return d;
end $$;

create function public.sixxab_bazaar_guard_member() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then raise exception 'Remove a person and add them again'; end if;
  if not exists (select 1 from public.sixxab_bazaar_desks where id = new.desk_id and status = 'approved') then raise exception 'This desk is closed'; end if;
  return new;
end $$;
create trigger sixxab_bazaar_members_guard before insert or update on public.sixxab_bazaar_members
  for each row execute function public.sixxab_bazaar_guard_member();

create function public.sixxab_bazaar_guard_need() returns trigger language plpgsql set search_path = '' as $$
declare q public.sixxab_bazaar_quotes;
begin
  if tg_op = 'DELETE' then raise exception 'Cancel a request instead of deleting it'; end if;
  if tg_op = 'INSERT' then
    perform public.sixxab_bazaar_desk(new.desk_id, false);
    if new.stage <> 'open' or new.win is not null or new.chosen_by is not null or new.confirmed_by is not null or new.received_by is not null or new.cancelled_by is not null then
      raise exception 'A request starts open';
    end if;
    if new.by_date < current_date - 1 then raise exception 'The delivery date has passed'; end if;
    -- One at a time per shop, so many posts sent together cannot slip past the limits.
    perform pg_advisory_xact_lock(hashtext(new.desk_id::text));
    if (select count(*) from public.sixxab_bazaar_needs where desk_id = new.desk_id and stage = 'open') >= 50 then raise exception 'Close some requests first: 50 can be open at once'; end if;
    if (select count(*) from public.sixxab_bazaar_needs where desk_id = new.desk_id and created_at > now() - interval '1 day') >= 100 then raise exception 'That is 100 requests in a day. Please try again tomorrow'; end if;
    new.win_desk := null;
    return new;
  end if;
  new.win_desk := (select x.desk_id from public.sixxab_bazaar_quotes x where x.id = new.win);
  if new.cancelled_by is not null and new.stage <> 'cancelled' then raise exception 'That step is not possible now'; end if;
  if (new.id, new.desk_id, new.want, new.grp, new.qty, new.unit, new.city, new.state, new.by_date, new.posted_by, new.created_at)
     is distinct from (old.id, old.desk_id, old.want, old.grp, old.qty, old.unit, old.city, old.state, old.by_date, old.posted_by, old.created_at) then
    raise exception 'A request cannot be rewritten. Cancel it and post a new one';
  end if;
  if old.stage = 'open' and new.stage = 'chosen' then
    if old.by_date < current_date - 1 then raise exception 'The delivery date has passed. Cancel this request and post a new one'; end if;
    perform public.sixxab_bazaar_desk(new.desk_id, false);
    select * into q from public.sixxab_bazaar_quotes where id = new.win;
    if q.id is null or q.need_id <> new.id or q.declined_at is not null then raise exception 'Choose one of this request''s live quotes'; end if;
    perform public.sixxab_bazaar_desk(q.desk_id, true);
    if new.chosen_by is null or new.confirmed_by is not null or new.received_by is not null then raise exception 'A named person must choose'; end if;
  elsif old.stage = 'chosen' and new.stage = 'open' then
    if new.win is not null or new.chosen_by is not null or new.confirmed_by is not null or new.received_by is not null
       or not exists (select 1 from public.sixxab_bazaar_quotes x where x.id = old.win and x.declined_at is not null) then
      raise exception 'Only a declined order goes back to open';
    end if;
  elsif old.stage = 'chosen' and new.stage = 'ordered' then
    select * into q from public.sixxab_bazaar_quotes where id = old.win;
    if q.declined_at is not null then raise exception 'This order was declined'; end if;
    perform public.sixxab_bazaar_desk(q.desk_id, true);
    if new.confirmed_by is null or new.received_by is not null or (new.win, new.chosen_by) is distinct from (old.win, old.chosen_by) then raise exception 'The chosen seller must confirm this order'; end if;
  elsif old.stage = 'ordered' and new.stage = 'delivered' then
    if new.received_by is null or (new.win, new.chosen_by, new.confirmed_by) is distinct from (old.win, old.chosen_by, old.confirmed_by) then raise exception 'A named person must mark it received'; end if;
  elsif old.stage in ('open', 'chosen') and new.stage = 'cancelled' then
    if new.cancelled_by is null then raise exception 'A named person must cancel'; end if;
    if (new.win, new.chosen_by, new.confirmed_by, new.received_by) is distinct from (old.win, old.chosen_by, old.confirmed_by, old.received_by) then raise exception 'Cancelling changes nothing else'; end if;
  else
    raise exception 'That step is not possible now';
  end if;
  return new;
end $$;
create trigger sixxab_bazaar_needs_guard before insert or update or delete on public.sixxab_bazaar_needs
  for each row execute function public.sixxab_bazaar_guard_need();

-- The log is written with the change itself, so neither can exist without the other.
create function public.sixxab_bazaar_note_need() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', new.posted_by, 'need_posted', new.id::text); return null; end if;
  if new.stage = old.stage or new.stage = 'open' then return null; end if; -- going back to open is logged as a decline
  insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar',
    case new.stage when 'chosen' then new.chosen_by when 'ordered' then new.confirmed_by when 'delivered' then new.received_by else new.cancelled_by end,
    case new.stage when 'chosen' then 'quote_chosen' when 'ordered' then 'order_confirmed' when 'delivered' then 'order_received' else 'need_cancelled' end, new.id::text);
  return null;
end $$;
create trigger sixxab_bazaar_needs_note after insert or update on public.sixxab_bazaar_needs for each row execute function public.sixxab_bazaar_note_need();
create function public.sixxab_bazaar_note_quote() returns trigger language plpgsql set search_path = '' as $$
begin insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', new.sent_by, 'quote_sent', new.id::text); return null; end $$;
create trigger sixxab_bazaar_quotes_note after insert on public.sixxab_bazaar_quotes for each row execute function public.sixxab_bazaar_note_quote();

create function public.sixxab_bazaar_guard_quote() returns trigger language plpgsql set search_path = '' as $$
declare n public.sixxab_bazaar_needs; s public.sixxab_bazaar_desks; b public.sixxab_bazaar_desks;
begin
  if tg_op = 'DELETE' then raise exception 'A quote cannot be deleted'; end if;
  -- Locks the request, so a quote cannot slip in while the shop is choosing.
  select * into n from public.sixxab_bazaar_needs where id = new.need_id for update;
  if tg_op = 'INSERT' then
    if n.id is null or n.stage <> 'open' then raise exception 'This request is no longer open'; end if;
    if n.by_date < current_date - 1 then raise exception 'The delivery date for this request has passed'; end if;
    s := public.sixxab_bazaar_desk(new.desk_id, true);
    b := public.sixxab_bazaar_desk(n.desk_id, false);
    if s.sample is distinct from b.sample then raise exception 'Sample and real desks cannot trade'; end if;
    if s.grp <> n.grp then raise exception 'This request is for another trade'; end if;
    if new.declined_at is not null then raise exception 'A new quote starts live'; end if;
    if new.deliver_on < current_date - 1 then raise exception 'The delivery date has passed'; end if;
    return new;
  end if;
  if (new.id, new.need_id, new.desk_id, new.price_minor, new.gst, new.freight_minor, new.days, new.waste, new.deliver_on, new.sent_by, new.created_at)
     is distinct from (old.id, old.need_id, old.desk_id, old.price_minor, old.gst, old.freight_minor, old.days, old.waste, old.deliver_on, old.sent_by, old.created_at)
     or old.declined_at is not null or new.declined_at is null or n.stage <> 'chosen' or n.win is distinct from old.id then
    raise exception 'A sent quote cannot be changed';
  end if;
  return new;
end $$;
create trigger sixxab_bazaar_quotes_guard before insert or update or delete on public.sixxab_bazaar_quotes
  for each row execute function public.sixxab_bazaar_guard_quote();

-- The chosen seller says no: the quote is marked and the request opens again, together.
create function public.sixxab_bazaar_decline(p_need uuid, p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v_win uuid;
begin
  perform pg_advisory_xact_lock_shared(hashtext('sixxab_bazaar_close'));
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must decline'; end if;
  select n.win into v_win from public.sixxab_bazaar_needs n join public.sixxab_bazaar_quotes q on q.id = n.win
    where n.id = p_need and n.stage = 'chosen' and q.desk_id = p_desk for update of n;
  if v_win is null then raise exception 'There is no order here to decline'; end if;
  update public.sixxab_bazaar_quotes set declined_at = now() where id = v_win;
  update public.sixxab_bazaar_needs set stage = 'open', win = null, chosen_by = null where id = p_need;
  insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', p_by, 'order_declined', p_need::text);
end $$;

-- Closing a desk removes its sign-ins, cancels a shop's waiting requests and declines a seller's unconfirmed orders.
create function public.sixxab_bazaar_close(p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v record;
begin
  perform pg_advisory_xact_lock(hashtext('sixxab_bazaar_close'));
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must close a desk'; end if;
  for v in select n.id from public.sixxab_bazaar_needs n join public.sixxab_bazaar_quotes q on q.id = n.win where n.stage = 'chosen' and q.desk_id = p_desk loop
    perform public.sixxab_bazaar_decline(v.id, p_desk, p_by);
  end loop;
  update public.sixxab_bazaar_needs set stage = 'cancelled', cancelled_by = p_by where desk_id = p_desk and stage in ('open', 'chosen');
  delete from public.sixxab_bazaar_members where desk_id = p_desk;
  update public.sixxab_bazaar_desks set status = 'closed' where id = p_desk;
  if not found then raise exception 'That desk was not found'; end if;
  insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', p_by, 'desk_closed', p_desk::text);
end $$;

-- Adding people, removing them and adding a desk each happen whole or not at all, and the log says who was given or lost access.
create function public.sixxab_bazaar_members_add(p_desk uuid, p_emails text, p_by text) returns void language plpgsql set search_path = '' as $$
declare v text;
begin
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must add people'; end if;
  foreach v in array regexp_split_to_array(p_emails, ' +') loop
    insert into public.sixxab_bazaar_members (desk_id, email) values (p_desk, v) on conflict do nothing;
    if found then insert into public.sixxab_sector_log (sector, actor, action, ref, about) values ('bazaar', p_by, 'member_added', p_desk::text, v); end if;
  end loop;
end $$;
create function public.sixxab_bazaar_member_remove(p_desk uuid, p_email text, p_by text) returns void language plpgsql set search_path = '' as $$
begin
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must remove people'; end if;
  delete from public.sixxab_bazaar_members where desk_id = p_desk and email = p_email;
  if not found then raise exception 'That person is not on this desk'; end if;
  insert into public.sixxab_sector_log (sector, actor, action, ref, about) values ('bazaar', p_by, 'member_removed', p_desk::text, p_email);
end $$;
create function public.sixxab_bazaar_desk_add(p_kind text, p_name text, p_city text, p_state text, p_grp int, p_sample boolean, p_emails text, p_by text) returns void language plpgsql set search_path = '' as $$
declare v uuid;
begin
  insert into public.sixxab_bazaar_desks (kind, name, city, state, grp, sample, approved_by) values (p_kind, p_name, p_city, p_state, p_grp, p_sample, p_by) returning id into v;
  insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', p_by, 'desk_added', v::text);
  perform public.sixxab_bazaar_members_add(v, p_emails, p_by);
end $$;

-- Only the server (service role) reads or writes these tables. Browsers never see them.
alter table public.sixxab_bazaar_desks enable row level security;
alter table public.sixxab_bazaar_members enable row level security;
alter table public.sixxab_bazaar_needs enable row level security;
alter table public.sixxab_bazaar_quotes enable row level security;
revoke all on public.sixxab_bazaar_desks, public.sixxab_bazaar_members, public.sixxab_bazaar_needs, public.sixxab_bazaar_quotes from anon, authenticated;
revoke execute on function public.sixxab_bazaar_desk(uuid, boolean), public.sixxab_bazaar_decline(uuid, uuid, text), public.sixxab_bazaar_close(uuid, text),
  public.sixxab_bazaar_members_add(uuid, text, text), public.sixxab_bazaar_member_remove(uuid, text, text),
  public.sixxab_bazaar_desk_add(text, text, text, text, int, boolean, text, text) from public, anon, authenticated;
-- Row rules do not run on TRUNCATE, so not even the server may use it here.
revoke truncate on public.sixxab_bazaar_desks, public.sixxab_bazaar_members, public.sixxab_bazaar_needs, public.sixxab_bazaar_quotes, public.sixxab_sector_log from service_role;

commit;
