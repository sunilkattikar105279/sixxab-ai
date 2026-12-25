-- Tries to break each rule in 0004 against a real Postgres, past the server:
--   psql -v ON_ERROR_STOP=1 -f supabase/migrations/0003_sixxab_sector_kit.sql -f supabase/migrations/0004_sixxab_bazaar_desks.sql -f tests/bazaar-db.test.sql
-- in a scratch database with roles anon, authenticated and service_role. Everything is rolled back.
\set QUIET on
begin;
create or replace function pg_temp.refused(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'Expected "%" but got "%"', msg, sqlerrm; end if;
    return;
  end;
  raise exception 'Not refused: %', sql;
end $$;
create temp table ids (k text primary key, id uuid not null);
insert into ids select k, gen_random_uuid() from unnest(array['shop', 'one', 'two', 'cloth', 'need', 'need2', 'q1', 'q2']) k;
create function pg_temp.i(text) returns text language sql as $$ select quote_literal(id) from ids where k = $1 $$;
create function pg_temp.desk(k text, kind text, grp int, sample boolean) returns text language sql as $$
  select format('insert into public.sixxab_bazaar_desks (id, kind, name, city, state, grp, sample, approved_by) values (%s, %L, %L, ''Sangli'', ''Maharashtra'', %s, %L, ''boss@x.com'')', pg_temp.i(k), kind, k || ' desk', grp, sample) $$;
create function pg_temp.need(k text, d text) returns text language sql as $$
  select format('insert into public.sixxab_bazaar_needs (id, desk_id, want, grp, qty, unit, city, state, by_date, posted_by) values (%s, %s, ''Toor dal'', 0, 5, ''kg'', ''Sangli'', ''Maharashtra'', current_date + 5, ''s@x.com'')', pg_temp.i(k), pg_temp.i(d)) $$;
create function pg_temp.quote(k text, n text, d text) returns text language sql as $$
  select format('insert into public.sixxab_bazaar_quotes (id, need_id, desk_id, price_minor, gst, freight_minor, days, waste, deliver_on, sent_by) values (%s, %s, %s, 11800, 5, 0, 0, 1, current_date + 3, ''w@x.com'')', pg_temp.i(k), pg_temp.i(n), pg_temp.i(d)) $$;
create function pg_temp.up(n text, sets text) returns text language sql as $$ select format('update public.sixxab_bazaar_needs set %s where id = %s', sets, pg_temp.i(n)) $$;
create function pg_temp.go(sql text) returns void language plpgsql as $$ begin execute sql; end $$;

-- Closed: samples only
select pg_temp.refused(pg_temp.desk('shop', 'shop', 0, false), 'only sample desks');
select pg_temp.go(pg_temp.desk('shop', 'shop', 0, true)), pg_temp.go(pg_temp.desk('one', 'wholesaler', 0, true)), pg_temp.go(pg_temp.desk('two', 'wholesaler', 0, true)), pg_temp.go(pg_temp.desk('cloth', 'brand', 1, true));
select pg_temp.refused('update public.sixxab_bazaar_desks set sample = false', 'sample mark');
select pg_temp.refused('delete from public.sixxab_bazaar_desks', 'instead of deleting');

-- Requests and quotes
select pg_temp.refused(pg_temp.need('need', 'one'), 'not open for that');
select pg_temp.go(pg_temp.need('need', 'shop')), pg_temp.go(pg_temp.need('need2', 'shop'));
select pg_temp.refused(pg_temp.quote('q1', 'need', 'shop'), 'not open for that');
select pg_temp.refused(pg_temp.quote('q1', 'need', 'cloth'), 'another trade');
select pg_temp.go(pg_temp.quote('q1', 'need', 'one')), pg_temp.go(pg_temp.quote('q2', 'need2', 'two'));
select pg_temp.refused('update public.sixxab_bazaar_quotes set price_minor = 1', 'cannot be changed');
select pg_temp.refused('update public.sixxab_bazaar_quotes set declined_at = now()', 'cannot be changed');
select pg_temp.refused('delete from public.sixxab_bazaar_quotes', 'cannot be deleted');
select pg_temp.refused(pg_temp.up('need', 'qty = 9'), 'cannot be rewritten');

-- Each step in order, by a named person
select pg_temp.refused(pg_temp.up('need', format('stage = ''chosen'', chosen_by = ''s@x.com'', win = %s', pg_temp.i('q2'))), 'live quotes');
select pg_temp.refused(pg_temp.up('need', format('stage = ''chosen'', win = %s', pg_temp.i('q1'))), 'named person');
select pg_temp.refused(pg_temp.up('need', 'stage = ''ordered'', confirmed_by = ''s@x.com'''), 'not possible');
select pg_temp.go(pg_temp.up('need', format('stage = ''chosen'', chosen_by = ''s@x.com'', win = %s', pg_temp.i('q1'))));
select pg_temp.refused(pg_temp.quote('q2', 'need', 'two'), 'no longer open');
select pg_temp.refused(pg_temp.up('need', 'stage = ''open'', win = null, chosen_by = null'), 'declined order');
select pg_temp.refused(pg_temp.up('need', 'stage = ''ordered'''), 'must confirm');
select pg_temp.go(pg_temp.up('need', 'stage = ''ordered'', confirmed_by = ''w@x.com'''));
select pg_temp.refused(pg_temp.up('need', 'stage = ''cancelled'''), 'not possible');
select pg_temp.refused(pg_temp.up('need', 'stage = ''delivered'''), 'named person');
select pg_temp.go(pg_temp.up('need', 'stage = ''delivered'', received_by = ''s@x.com'''));

-- Limits, people and the log
select pg_temp.refused('insert into public.sixxab_bazaar_needs (desk_id, want, grp, qty, unit, city, state, by_date, posted_by) select id, ''Item'', 0, 1, ''kg'', ''Sangli'', ''Maharashtra'', current_date, ''s@x.com'' from ids, generate_series(1, 60) where k = ''shop''', '50 can be open');
select pg_temp.refused(pg_temp.up('need2', 'stage = ''cancelled'''), 'named person must cancel');
select pg_temp.refused('insert into public.sixxab_bazaar_members select id, ''Upper@x.com'' from ids where k = ''one''', 'check constraint');
do $$ begin
  if (select string_agg(action, ',' order by id) from public.sixxab_sector_log where ref = (select id::text from ids where k = 'need')) <> 'need_posted,quote_chosen,order_confirmed,order_received' then raise exception 'The log missed a step'; end if;
end $$;

-- Closing cancels what is open and removes sign-ins; a closed desk stays closed
insert into public.sixxab_bazaar_members select id, 's@x.com' from ids where k = 'shop';
select public.sixxab_bazaar_close((select id from ids where k = 'shop'), 'boss@x.com');
do $$ begin
  if (select count(*) from public.sixxab_bazaar_members) <> 0 or (select count(*) from public.sixxab_bazaar_needs where stage = 'cancelled') <> 1 then raise exception 'Closing left something behind'; end if;
end $$;
select pg_temp.refused('update public.sixxab_bazaar_desks set status = ''approved'' where status = ''closed''', 'closed');

select pg_temp.refused('insert into public.sixxab_bazaar_members select id, ''s@x.com'' from ids where k = ''shop''', 'closed');

-- Browsers cannot read or call any of it
do $$ declare r text; t text; begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['desks', 'members', 'needs', 'quotes'] loop
      if has_table_privilege(r, 'public.sixxab_bazaar_' || t, 'select, insert, update, delete') then raise exception '% can reach %', r, t; end if;
    end loop;
    if has_function_privilege(r, 'public.sixxab_bazaar_close(uuid, text)', 'execute') or has_function_privilege(r, 'public.sixxab_bazaar_decline(uuid, uuid, text)', 'execute') then raise exception '% can call a function', r; end if;
  end loop;
  if has_table_privilege('service_role', 'public.sixxab_bazaar_needs', 'truncate') or has_table_privilege('service_role', 'public.sixxab_sector_log', 'truncate') then raise exception 'The server can truncate'; end if;
end $$;
rollback;
\echo Bazaar database rules hold
