-- 0007: reminders and campaigns in three languages for SIXXAB Bazaar, and AI-written lines for campaigns with monthly limits kept here. Run it after 0006. Setup: docs/bazaar.md.
--
--   * money is set aside before each AI call and settled after it. A call that never reports back stays charged in full
--   * 60 AI drafts a desk a month, and one total for all of Bazaar (the server's setting, never above $100)
--   * a draft says who wrote it. "ai" needs a finished call from the same desk, used once
--   * no words are kept here, only who asked, what kind, the language, the size and the cost
-- One transaction: if any line fails, nothing is changed.

begin;

create table public.sixxab_bazaar_ai (
  id uuid primary key,
  desk_id uuid not null references public.sixxab_bazaar_desks (id),
  -- No foreign key: the count stays after the record is erased.
  record_id uuid not null,
  -- Campaigns only: AI never writes to a person about money.
  kind text not null check (kind = 'campaign'),
  lang text not null check (lang in ('en', 'hi', 'mr')),
  status text not null default 'started' check (status in ('started', 'done', 'failed')),
  -- Millionths of a US dollar. Starts at the most this call can cost.
  cost_micro bigint not null check (cost_micro between 0 and 1000000),
  tokens_in int check (tokens_in >= 0),
  tokens_out int check (tokens_out >= 0),
  model text check (length(model) <= 80),
  asked_by text not null check (length(asked_by) between 3 and 200),
  created_at timestamptz not null default now()
);
create index sixxab_bazaar_ai_desk on public.sixxab_bazaar_ai (desk_id, created_at desc);
create index sixxab_bazaar_ai_time on public.sixxab_bazaar_ai (created_at desc);

-- A call is settled once and never deleted, so the monthly count cannot be reset.
create function public.sixxab_bazaar_guard_ai() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'AI use cannot be deleted'; end if;
  if old.status <> 'started' or new.status = 'started' or (new.id, new.desk_id, new.record_id, new.kind, new.lang, new.asked_by, new.created_at) is distinct from (old.id, old.desk_id, old.record_id, old.kind, old.lang, old.asked_by, old.created_at) then
    raise exception 'AI use is settled once';
  end if;
  return new;
end $$;
create trigger sixxab_bazaar_ai_guard before update or delete on public.sixxab_bazaar_ai for each row execute function public.sixxab_bazaar_guard_ai();

-- Sets the money aside, or refuses. One at a time for all desks, so calls made together cannot slip past a limit. Months are Indian months.
create function public.sixxab_bazaar_ai_start(p_id uuid, p_desk uuid, p_record uuid, p_by text, p_kind text, p_lang text, p_most bigint, p_total bigint) returns void language plpgsql set search_path = '' as $$
declare v_from timestamptz := date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
begin
  perform public.sixxab_bazaar_live(p_desk);
  perform pg_advisory_xact_lock(hashtext('sixxab_bazaar_ai'));
  if exists (select 1 from public.sixxab_bazaar_ai where record_id = p_record and status = 'started' and created_at > now() - interval '2 minutes') then raise exception 'AI is already writing this draft. Please wait a minute'; end if;
  if p_most is null or p_most < 1000 or p_total is null
     or (select count(*) from public.sixxab_bazaar_ai where desk_id = p_desk and created_at >= v_from) >= 60
     or (select coalesce(sum(cost_micro), 0) from public.sixxab_bazaar_ai where created_at >= v_from) + p_most > least(p_total, 100000000) then
    raise exception 'The AI limit for this month is reached';
  end if;
  insert into public.sixxab_bazaar_ai (id, desk_id, record_id, kind, lang, cost_micro, asked_by) values (p_id, p_desk, p_record, p_kind, p_lang, p_most, p_by);
end $$;

-- Settles a call. Without a known cost, the amount set aside stays charged.
create function public.sixxab_bazaar_ai_end(p_id uuid, p_ok boolean, p_cost bigint, p_in int, p_out int, p_model text) returns void language plpgsql set search_path = '' as $$
begin
  update public.sixxab_bazaar_ai set status = case when p_ok then 'done' else 'failed' end, cost_micro = coalesce(p_cost, cost_micro), tokens_in = p_in, tokens_out = p_out, model = p_model where id = p_id;
  if not found then raise exception 'That AI call was not found'; end if;
end $$;

-- This month's use, added up here so a long list can never be cut short.
create function public.sixxab_bazaar_ai_month() returns table (drafts bigint, micro bigint) language sql stable set search_path = '' as $$
  select count(*), coalesce(sum(cost_micro), 0)::bigint from public.sixxab_bazaar_ai where created_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' $$;

-- What wrote a draft, and in which language. Set when it is prepared, never changed.
alter table public.sixxab_bazaar_drafts
  add column lang text not null default 'en' check (lang in ('en', 'hi', 'mr')),
  add column writer text not null default 'rules' check (writer in ('rules', 'ai')),
  -- Why fixed wording was used when AI was asked for.
  add column note text check (note in ('limit', 'off', 'failed')),
  add column ai_id uuid unique references public.sixxab_bazaar_ai (id),
  add constraint sixxab_bazaar_drafts_writer check ((writer = 'ai') = (ai_id is not null) and (writer <> 'ai' or note is null) and (kind = 'campaign' or (writer = 'rules' and note is null)) and (kind <> 'order' or lang = 'en'));
create function public.sixxab_bazaar_guard_writer() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.lang, new.writer, new.note, new.ai_id) is distinct from (old.lang, old.writer, old.note, old.ai_id) then raise exception 'A prepared draft cannot be rewritten'; end if;
    return new;
  end if;
  if new.ai_id is not null and not exists (select 1 from public.sixxab_bazaar_ai a where a.id = new.ai_id and a.desk_id = new.desk_id and a.record_id = new.record_id and a.kind = new.kind and a.lang = new.lang and a.status = 'done') then
    raise exception 'That AI call does not belong to this draft';
  end if;
  return new;
end $$;
create trigger sixxab_bazaar_drafts_writer before insert or update on public.sixxab_bazaar_drafts for each row execute function public.sixxab_bazaar_guard_writer();

alter table public.sixxab_bazaar_ai enable row level security;
revoke all on public.sixxab_bazaar_ai from anon, authenticated;
revoke execute on function public.sixxab_bazaar_ai_start(uuid, uuid, uuid, text, text, text, bigint, bigint), public.sixxab_bazaar_ai_month(), public.sixxab_bazaar_ai_end(uuid, boolean, bigint, int, int, text) from public, anon, authenticated;
revoke truncate on public.sixxab_bazaar_ai from service_role;

commit;
