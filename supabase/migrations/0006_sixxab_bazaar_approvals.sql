-- 0006: SIXXAB Bazaar approvals: each desk's own books (stock, money owed, campaigns) and the drafts prepared from them.
-- Run it after 0004. Setup: docs/bazaar.md.
--
-- The rules live here, so no agent, page or server bug can step past them:
--   * a draft starts waiting. Only a named person of that desk can approve or reject it, once
--   * what was prepared can never be rewritten; what was approved is kept beside it
--   * if the record behind a draft changes, the draft is withdrawn, so nobody approves old figures
--   * approving a stock order posts the buying request in the same step. Nothing here sends a message, publishes or pays
--   * erasing a record erases the words of its drafts too
-- One transaction: if any line fails, nothing is changed.

begin;

create table public.sixxab_bazaar_records (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.sixxab_bazaar_desks (id),
  kind text not null check (kind in ('stock', 'due', 'camp')),
  name text not null check (length(name) between 2 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) <= 2000),
  -- Goes up when anything a draft relies on changes. Always set by the trigger.
  rev int not null default 1,
  -- When the stock figure itself last changed. Always set by the trigger.
  counted_at timestamptz not null default now(),
  updated_by text not null check (length(updated_by) between 3 and 200),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index sixxab_bazaar_records_desk on public.sixxab_bazaar_records (desk_id, created_at desc);

create table public.sixxab_bazaar_drafts (
  id uuid primary key default gen_random_uuid(),
  desk_id uuid not null references public.sixxab_bazaar_desks (id),
  -- No foreign key: the decision stays after its record is erased.
  record_id uuid not null,
  rev int not null,
  kind text not null check (kind in ('order', 'reminder', 'campaign')),
  body text not null check (length(body) between 1 and 4000),
  qty numeric(12, 2) check (qty > 0 and qty <= 10000000),
  unit text check (length(unit) between 1 and 20),
  by_date date,
  budget_minor bigint check (budget_minor between 100 and 100000000000),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected', 'withdrawn')),
  final text check (length(final) between 10 and 4000),
  edited boolean not null default false,
  need_id uuid unique references public.sixxab_bazaar_needs (id),
  reason text check (length(reason) <= 300),
  made_by text not null check (length(made_by) between 3 and 200),
  decided_by text check (length(decided_by) between 3 and 200),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'order') = (qty is not null and unit is not null and by_date is not null)),
  check ((kind = 'campaign') = (budget_minor is not null))
);
create index sixxab_bazaar_drafts_desk on public.sixxab_bazaar_drafts (desk_id, status, created_at desc);
create index sixxab_bazaar_drafts_record on public.sixxab_bazaar_drafts (record_id);
create unique index sixxab_bazaar_drafts_waiting on public.sixxab_bazaar_drafts (record_id) where status = 'waiting';

-- When the goods arrived, so a received order counts as stock on its way until the shop's next count.
alter table public.sixxab_bazaar_needs add column received_at timestamptz;
create function public.sixxab_bazaar_received() returns trigger language plpgsql set search_path = '' as $$
begin
  new.received_at := case when new.stage = 'delivered' and old.stage <> 'delivered' then now() else old.received_at end;
  return new;
end $$;
create trigger sixxab_bazaar_needs_received before update on public.sixxab_bazaar_needs for each row execute function public.sixxab_bazaar_received();

-- Same lock as requests and quotes, so closing a desk never crosses paths with work being saved or approved.
create trigger sixxab_bazaar_records_order before insert or update on public.sixxab_bazaar_records for each statement execute function public.sixxab_bazaar_guard_order();
create trigger sixxab_bazaar_drafts_order before insert or update on public.sixxab_bazaar_drafts for each statement execute function public.sixxab_bazaar_guard_order();

-- A desk that may keep books and approve right now. A real one also needs the region to be open.
create function public.sixxab_bazaar_live(p_desk uuid) returns public.sixxab_bazaar_desks language plpgsql stable set search_path = '' as $$
declare d public.sixxab_bazaar_desks;
begin
  select * into d from public.sixxab_bazaar_desks where id = p_desk;
  if d.id is null or d.status <> 'approved' then raise exception 'This desk is closed'; end if;
  if not d.sample and not public.sixxab_sector_is_open(d.sector, d.region) then raise exception 'SIXXAB Bazaar is not open yet'; end if;
  return d;
end $$;

create function public.sixxab_bazaar_guard_record() returns trigger language plpgsql set search_path = '' as $$
declare d public.sixxab_bazaar_desks;
begin
  d := public.sixxab_bazaar_live(new.desk_id);
  if tg_op = 'INSERT' then
    if new.kind = 'stock' and d.kind <> 'shop' then raise exception 'Only a shop desk keeps a stock list'; end if;
    perform pg_advisory_xact_lock(hashtext(new.desk_id::text));
    if (select count(*) from public.sixxab_bazaar_records where desk_id = new.desk_id) >= 300 then raise exception 'Erase some records first: a desk can keep 300'; end if;
    new.rev := 1;
    new.counted_at := now();
    return new;
  end if;
  if (new.id, new.desk_id, new.kind, new.created_at) is distinct from (old.id, old.desk_id, old.kind, old.created_at) then raise exception 'A record cannot move or change its kind'; end if;
  if old.kind = 'stock' and new.data ->> 'unit' is distinct from old.data ->> 'unit' and exists (
    select 1 from public.sixxab_bazaar_drafts f join public.sixxab_bazaar_needs n on n.id = f.need_id where f.record_id = old.id and n.stage in ('open', 'chosen', 'ordered')) then
    raise exception 'An order for this item is still open, so its unit cannot change yet';
  end if;
  new.counted_at := case when new.data -> 'stock' is distinct from old.data -> 'stock' then now() else old.counted_at end;
  -- Approving an order asks for a new rev too, so a draft worked out before that approval cannot be saved after it.
  -- What a campaign has spent and brought in is progress, not a change to what was approved.
  new.rev := old.rev + case when new.name is distinct from old.name or (new.data - 'spent' - 'leads') is distinct from (old.data - 'spent' - 'leads') or new.rev = old.rev + 1 then 1 else 0 end;
  new.updated_at := now();
  return new;
end $$;
create trigger sixxab_bazaar_records_guard before insert or update on public.sixxab_bazaar_records
  for each row execute function public.sixxab_bazaar_guard_record();

create function public.sixxab_bazaar_guard_draft() returns trigger language plpgsql set search_path = '' as $$
declare r public.sixxab_bazaar_records; d public.sixxab_bazaar_desks; n public.sixxab_bazaar_needs;
begin
  if tg_op = 'DELETE' then raise exception 'A draft cannot be deleted'; end if;
  if tg_op = 'INSERT' then
    d := public.sixxab_bazaar_live(new.desk_id);
    if new.status <> 'waiting' or new.final is not null or new.need_id is not null or new.decided_by is not null or new.decided_at is not null or new.reason is not null or new.edited then
      raise exception 'A draft starts waiting for a person';
    end if;
    select * into r from public.sixxab_bazaar_records where id = new.record_id and desk_id = new.desk_id for share;
    if r.id is null or r.rev <> new.rev then raise exception 'This record changed. Reload and prepare it again'; end if;
    if new.kind <> (case r.kind when 'stock' then 'order' when 'due' then 'reminder' else 'campaign' end) then raise exception 'That draft does not fit this record'; end if;
    if new.kind = 'campaign' and new.budget_minor is distinct from round((r.data ->> 'budget')::numeric * 100) then raise exception 'The budget does not match the campaign'; end if;
    perform pg_advisory_xact_lock(hashtext(new.desk_id::text));
    if (select count(*) from public.sixxab_bazaar_drafts where desk_id = new.desk_id and created_at > now() - interval '1 day') >= 200 then raise exception 'That is 200 drafts in a day. Please try again tomorrow'; end if;
    return new;
  end if;
  select * into r from public.sixxab_bazaar_records where id = old.record_id;
  if (new.id, new.desk_id, new.record_id, new.rev, new.kind, new.qty, new.unit, new.by_date, new.budget_minor, new.made_by, new.created_at)
     is distinct from (old.id, old.desk_id, old.record_id, old.rev, old.kind, old.qty, old.unit, old.by_date, old.budget_minor, old.made_by, old.created_at) then
    raise exception 'A prepared draft cannot be rewritten';
  end if;
  -- The record was erased: only the words go. Who decided, and when, stays.
  if r.id is null then
    if new.body <> 'Erased' or new.final is not null or new.reason is not null
       or (new.need_id, new.edited, new.decided_by, new.decided_at) is distinct from (old.need_id, old.edited, old.decided_by, old.decided_at)
       or new.status <> (case old.status when 'waiting' then 'withdrawn' else old.status end) then raise exception 'This record was erased'; end if;
    return new;
  end if;
  if new.body is distinct from old.body then raise exception 'A prepared draft cannot be rewritten'; end if;
  if old.status <> 'waiting' then raise exception 'This was already decided'; end if;
  if new.status = 'withdrawn' then
    if r.rev = old.rev or (new.final, new.need_id, new.decided_by, new.decided_at, new.reason) is distinct from (null::text, null::uuid, null::text, null::timestamptz, null::text) then raise exception 'Only a changed record withdraws a draft'; end if;
    return new;
  end if;
  if new.status not in ('approved', 'rejected') then raise exception 'This is waiting for a decision'; end if;
  select * into d from public.sixxab_bazaar_desks where id = old.desk_id;
  if new.decided_by is null or not (d.sample or exists (select 1 from public.sixxab_bazaar_members m where m.desk_id = old.desk_id and m.email = new.decided_by)) then
    raise exception 'A named person of this desk must decide';
  end if;
  new.decided_at := now();
  new.edited := false;
  if new.status = 'rejected' then
    if new.final is not null or new.need_id is not null then raise exception 'A rejected draft does nothing'; end if;
    return new;
  end if;
  perform public.sixxab_bazaar_live(old.desk_id);
  if r.rev <> old.rev then raise exception 'This record changed. Reload and prepare it again'; end if;
  if new.reason is not null then raise exception 'A reason goes with a rejection'; end if;
  if old.kind = 'reminder' and old.created_at < now() - interval '2 days' then raise exception 'This reminder is over two days old. Reject it and prepare a new one'; end if;
  if old.kind = 'order' then
    select * into n from public.sixxab_bazaar_needs where id = new.need_id;
    if n.id is null or n.desk_id <> old.desk_id or n.stage <> 'open' or n.want <> r.name or n.unit <> old.unit or n.posted_by <> new.decided_by or new.final is not null then
      raise exception 'Approving an order posts its own request';
    end if;
    new.edited := (n.qty, n.by_date) is distinct from (old.qty, old.by_date);
  else
    if new.need_id is not null or new.final is null then raise exception 'Approve the exact words'; end if;
    if new.final ~ '\[[A-Z][A-Z ]*\]' then raise exception 'Fill in every [BLANK] first'; end if;
    new.edited := new.final <> old.body;
  end if;
  return new;
end $$;
create trigger sixxab_bazaar_drafts_guard before insert or update or delete on public.sixxab_bazaar_drafts
  for each row execute function public.sixxab_bazaar_guard_draft();

-- A changed record withdraws its waiting draft; an erased one takes its drafts' words with it.
create function public.sixxab_bazaar_record_moved() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.sixxab_bazaar_drafts set body = 'Erased', final = null, reason = null, status = case status when 'waiting' then 'withdrawn' else status end where record_id = old.id;
    return null;
  end if;
  if tg_op = 'UPDATE' and new.rev <> old.rev then
    update public.sixxab_bazaar_drafts set status = 'withdrawn' where record_id = new.id and status = 'waiting';
  end if;
  if tg_op = 'UPDATE' and (new.name, new.data) is not distinct from (old.name, old.data) then return null; end if;
  insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', new.updated_by, case tg_op when 'INSERT' then 'record_added' else 'record_changed' end, new.id::text);
  return null;
end $$;
create trigger sixxab_bazaar_records_moved after insert or update or delete on public.sixxab_bazaar_records
  for each row execute function public.sixxab_bazaar_record_moved();

-- The log is written with the decision itself, and never holds a customer's name.
create function public.sixxab_bazaar_note_draft() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', new.made_by, 'draft_prepared', new.id::text); return null; end if;
  if new.status <> old.status and new.status in ('approved', 'rejected') then
    insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', new.decided_by, case when new.status = 'approved' and new.edited then 'draft_approved_edited' else 'draft_' || new.status end, new.id::text);
  end if;
  return null;
end $$;
create trigger sixxab_bazaar_drafts_note after insert or update on public.sixxab_bazaar_drafts for each row execute function public.sixxab_bazaar_note_draft();

-- Approving happens whole or not at all: for a stock order, the request is posted in the same step.
create function public.sixxab_bazaar_approve(p_draft uuid, p_desk uuid, p_by text, p_final text, p_qty numeric, p_by_date date) returns void language plpgsql set search_path = '' as $$
declare f public.sixxab_bazaar_drafts; d public.sixxab_bazaar_desks; r public.sixxab_bazaar_records; v uuid;
begin
  perform pg_advisory_xact_lock_shared(hashtext('sixxab_bazaar_close'));
  -- The record first, then its draft: the same order as changing or erasing a record, so the two cannot block each other.
  select x.* into r from public.sixxab_bazaar_records x join public.sixxab_bazaar_drafts y on y.record_id = x.id where y.id = p_draft and y.desk_id = p_desk for update of x;
  select * into f from public.sixxab_bazaar_drafts where id = p_draft and desk_id = p_desk for update;
  if f.id is null then raise exception 'That draft was not found'; end if;
  if f.status <> 'waiting' then raise exception 'This was already decided, or its record changed'; end if;
  if f.kind = 'order' then
    select * into d from public.sixxab_bazaar_desks where id = p_desk;
    insert into public.sixxab_bazaar_needs (desk_id, want, grp, qty, unit, city, state, by_date, posted_by)
      values (p_desk, r.name, d.grp, coalesce(p_qty, f.qty), f.unit, d.city, d.state, coalesce(p_by_date, f.by_date), p_by) returning id into v;
  end if;
  update public.sixxab_bazaar_drafts set status = 'approved', decided_by = p_by, need_id = v, final = case when f.kind = 'order' then null else p_final end where id = p_draft;
  if f.kind = 'order' then update public.sixxab_bazaar_records set rev = rev + 1 where id = f.record_id; end if;
end $$;

create function public.sixxab_bazaar_record_erase(p_record uuid, p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock_shared(hashtext('sixxab_bazaar_close'));
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must erase a record'; end if;
  insert into public.sixxab_sector_log (sector, actor, action, ref) select 'bazaar', p_by, 'record_erased', p_record::text
    from public.sixxab_bazaar_records where id = p_record and desk_id = p_desk;
  if not found then raise exception 'That record was not found'; end if;
  delete from public.sixxab_bazaar_records where id = p_record and desk_id = p_desk;
end $$;

-- Closing a desk (0004) now also erases its books, and with them the words of its drafts.
create or replace function public.sixxab_bazaar_close(p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v record;
begin
  perform pg_advisory_xact_lock(hashtext('sixxab_bazaar_close'));
  if p_by is null or length(p_by) < 3 then raise exception 'A named person must close a desk'; end if;
  for v in select n.id from public.sixxab_bazaar_needs n join public.sixxab_bazaar_quotes q on q.id = n.win where n.stage = 'chosen' and q.desk_id = p_desk loop
    perform public.sixxab_bazaar_decline(v.id, p_desk, p_by);
  end loop;
  update public.sixxab_bazaar_needs set stage = 'cancelled', cancelled_by = p_by where desk_id = p_desk and stage in ('open', 'chosen');
  delete from public.sixxab_bazaar_records where desk_id = p_desk;
  delete from public.sixxab_bazaar_members where desk_id = p_desk;
  update public.sixxab_bazaar_desks set status = 'closed' where id = p_desk;
  if not found then raise exception 'That desk was not found'; end if;
  insert into public.sixxab_sector_log (sector, actor, action, ref) values ('bazaar', p_by, 'desk_closed', p_desk::text);
end $$;

-- Only the server (service role) reads or writes these tables. Browsers never see them.
alter table public.sixxab_bazaar_records enable row level security;
alter table public.sixxab_bazaar_drafts enable row level security;
revoke all on public.sixxab_bazaar_records, public.sixxab_bazaar_drafts from anon, authenticated;
revoke execute on function public.sixxab_bazaar_live(uuid), public.sixxab_bazaar_approve(uuid, uuid, text, text, numeric, date),
  public.sixxab_bazaar_record_erase(uuid, uuid, text), public.sixxab_bazaar_close(uuid, text) from public, anon, authenticated;
revoke truncate on public.sixxab_bazaar_records, public.sixxab_bazaar_drafts from service_role;

commit;
