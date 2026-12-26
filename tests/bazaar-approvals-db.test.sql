-- Tries to break each rule in 0006 and 0007 against a real Postgres, past the server. Load 0003, 0004, 0006 and 0007 first, then:
--   psql -v ON_ERROR_STOP=1 -f tests/bazaar-approvals-db.test.sql
-- in a scratch database with roles anon, authenticated and service_role. Everything is rolled back.
\set QUIET on
\o /dev/null
begin;
create function pg_temp.refused(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'Expected "%" but got "%"', msg, sqlerrm; end if;
    return;
  end;
  raise exception 'Not refused: %', sql;
end $$;
create function pg_temp.go(sql text) returns void language plpgsql as $$ begin execute sql; end $$;
create function pg_temp.is(what text, ok boolean) returns void language plpgsql as $$ begin if ok is not true then raise exception 'Failed: %', what; end if; end $$;
create temp table ids (k text primary key, id uuid not null);
insert into ids select k, gen_random_uuid() from unnest(array['shop', 'real', 'one', 'stock', 'due', 'camp', 'rdue', 'd1', 'd2', 'd3', 'd4', 'd5']) k;
create function pg_temp.i(text) returns text language sql as $$ select quote_literal(id) from ids where k = $1 $$;
create function pg_temp.rec(k text, d text, kind text, name text, data text) returns text language sql as $$
  select format('insert into public.sixxab_bazaar_records (id, desk_id, kind, name, data, updated_by) values (%s, %s, %L, %L, %L, ''s@x.com'')', pg_temp.i(k), pg_temp.i(d), kind, name, data) $$;
create function pg_temp.draft(k text, d text, r text, kind text, cols text default '', vals text default '') returns text language sql as $$
  select format('insert into public.sixxab_bazaar_drafts (id, desk_id, record_id, rev, kind, body, made_by%s) values (%s, %s, %s, 1, %L, ''Please pay the bill'', ''s@x.com''%s)', cols, pg_temp.i(k), pg_temp.i(d), pg_temp.i(r), kind, vals) $$;
create function pg_temp.up(k text, sets text) returns text language sql as $$ select format('update public.sixxab_bazaar_drafts set %s where id = %s', sets, pg_temp.i(k)) $$;
create function pg_temp.approve(k text, d text, who text, final text) returns text language sql as $$ select format('select public.sixxab_bazaar_approve(%s, %s, %L, %L, null, null)', pg_temp.i(k), pg_temp.i(d), who, final) $$;

insert into public.sixxab_bazaar_desks (id, kind, name, city, state, grp, sample, approved_by)
  select id, case k when 'one' then 'wholesaler' else 'shop' end, k || ' desk', 'Sangli', 'Maharashtra', 0, true, 'boss@x.com' from ids where k in ('shop', 'one');
update public.sixxab_sector_regions set law = true, privacy = true, grievance = true, data = true, ads = true, pay = true, open = true, changed_by = 'boss@x.com' where sector = 'bazaar' and region = 'in';
insert into public.sixxab_bazaar_desks (id, kind, name, city, state, grp, sample, approved_by) select id, 'shop', 'real desk', 'Sangli', 'Maharashtra', 0, false, 'boss@x.com' from ids where k = 'real';
insert into public.sixxab_bazaar_members select id, 's@x.com' from ids where k = 'real';

-- Records
select pg_temp.refused(pg_temp.rec('stock', 'one', 'stock', 'Oil', '{}'), 'Only a shop desk');
select pg_temp.go(pg_temp.rec('stock', 'shop', 'stock', 'Oil', '{"unit":"tins"}')), pg_temp.go(pg_temp.rec('due', 'shop', 'due', 'Ramesh', '{"amount":5}')),
  pg_temp.go(pg_temp.rec('camp', 'shop', 'camp', 'Diwali', '{"budget":6000,"spent":0}')), pg_temp.go(pg_temp.rec('rdue', 'real', 'due', 'Sunita', '{"amount":5}'));
select pg_temp.refused('update public.sixxab_bazaar_records set kind = ''due''', 'cannot move');

-- Drafts start waiting, fit their record, and one waits at a time
select pg_temp.refused(pg_temp.draft('d1', 'shop', 'due', 'reminder', ', status, decided_by', ', ''approved'', ''s@x.com'''), 'starts waiting');
select pg_temp.refused(pg_temp.draft('d1', 'one', 'due', 'reminder'), 'This record changed');
select pg_temp.refused(pg_temp.draft('d1', 'shop', 'stock', 'reminder'), 'does not fit');
select pg_temp.refused(pg_temp.draft('d1', 'shop', 'stock', 'order'), 'check constraint');
select pg_temp.refused(pg_temp.draft('d3', 'shop', 'camp', 'campaign', ', budget_minor', ', 9900000'), 'budget does not match');
select pg_temp.go(pg_temp.draft('d1', 'shop', 'due', 'reminder')), pg_temp.go(pg_temp.draft('d2', 'shop', 'stock', 'order', ', qty, unit, by_date', ', 40, ''tins'', current_date + 3')),
  pg_temp.go(pg_temp.draft('d3', 'shop', 'camp', 'campaign', ', budget_minor', ', 600000')), pg_temp.go(pg_temp.draft('d4', 'real', 'rdue', 'reminder'));
select pg_temp.refused(pg_temp.draft('d5', 'shop', 'due', 'reminder'), 'duplicate key');

-- Nothing prepared can be rewritten, and only a named person decides
select pg_temp.refused(pg_temp.up('d1', 'body = ''Pay double now'''), 'cannot be rewritten');
select pg_temp.refused(pg_temp.up('d3', 'budget_minor = 1000'), 'cannot be rewritten');
select pg_temp.refused(pg_temp.up('d1', 'status = ''approved'', final = ''Please pay the bill'''), 'named person');
select pg_temp.refused(pg_temp.approve('d4', 'real', 'boss@x.com', 'Please pay the bill'), 'named person');
select pg_temp.refused(pg_temp.approve('d4', 'real', null, 'Please pay the bill'), 'named person');
select pg_temp.refused(pg_temp.approve('d4', 'shop', 's@x.com', 'Please pay the bill'), 'not found');
select pg_temp.refused(pg_temp.approve('d1', 'shop', 's@x.com', null), 'exact words');
select pg_temp.refused(pg_temp.approve('d1', 'shop', 's@x.com', 'Please pay by [DATE]'), 'BLANK');
select pg_temp.refused(pg_temp.up('d1', 'status = ''withdrawn'''), 'Only a changed record');
select pg_temp.refused(pg_temp.up('d2', 'status = ''approved'', decided_by = ''s@x.com'''), 'posts its own request');
select pg_temp.refused('delete from public.sixxab_bazaar_drafts', 'cannot be deleted');

insert into public.sixxab_bazaar_records (id, desk_id, kind, name, data, updated_by) select id, (select id from ids where k = 'shop'), 'due', 'Old bill', '{}', 's@x.com' from ids where k = 'one';
select pg_temp.go(pg_temp.draft('d5', 'shop', 'one', 'reminder', ', created_at', ', now() - interval ''3 days'''));
select pg_temp.refused(pg_temp.approve('d5', 'shop', 's@x.com', 'Please pay the bill'), 'two days old');

-- Approving works once, and an order posts its request
select pg_temp.go(pg_temp.approve('d4', 'real', 's@x.com', 'Please pay the bill')), pg_temp.go(pg_temp.approve('d1', 'shop', 's@x.com', 'Please pay the bill, thank you')), pg_temp.go(pg_temp.approve('d2', 'shop', 's@x.com', null));
select pg_temp.is('edited is worked out here', (select count(*) = 1 from public.sixxab_bazaar_drafts where edited));
select pg_temp.is('one request', (select count(*) = 1 from public.sixxab_bazaar_needs n join public.sixxab_bazaar_drafts d on d.need_id = n.id where n.want = 'Oil' and n.qty = 40 and n.stage = 'open' and n.posted_by = 's@x.com'));
select pg_temp.refused(pg_temp.approve('d1', 'shop', 's@x.com', 'Please pay the bill'), 'already decided');
select pg_temp.refused(pg_temp.up('d1', 'status = ''rejected'''), 'already decided');
select pg_temp.refused(pg_temp.up('d1', 'final = ''Something else entirely'''), 'already decided');

-- A draft worked out before that approval cannot be saved after it, and the unit waits for the open order
update ids set id = gen_random_uuid() where k = 'd5';
select pg_temp.refused(pg_temp.draft('d5', 'shop', 'stock', 'order', ', qty, unit, by_date', ', 40, ''tins'', current_date + 3'), 'This record changed');
select pg_temp.refused('update public.sixxab_bazaar_records set data = ''{"unit":"kg"}'' where kind = ''stock''', 'still open');

-- Progress keeps a draft; a real change withdraws it
update public.sixxab_bazaar_records set data = data || '{"spent": 50}' where kind = 'camp';
select pg_temp.is('still waiting', (select status = 'waiting' from public.sixxab_bazaar_drafts where kind = 'campaign'));
update public.sixxab_bazaar_records set data = data || '{"budget": 90000}' where kind = 'camp';
select pg_temp.is('withdrawn', (select status = 'withdrawn' from public.sixxab_bazaar_drafts where kind = 'campaign'));

-- Erasing takes the words and keeps the decision; closing does the same for the whole desk
select public.sixxab_bazaar_record_erase((select id from ids where k = 'due'), (select id from ids where k = 'shop'), 's@x.com');
select pg_temp.is('words gone', (select body = 'Erased' and final is null and status = 'approved' and decided_by = 's@x.com' from public.sixxab_bazaar_drafts where id = (select id from ids where k = 'd1')));
select pg_temp.refused(pg_temp.up('d1', 'decided_by = ''x@x.com'''), 'was erased');
select public.sixxab_bazaar_close((select id from ids where k = 'real'), 'boss@x.com');
select pg_temp.is('closed books', not exists (select 1 from public.sixxab_bazaar_records where desk_id = (select id from ids where k = 'real')) and not exists (select 1 from public.sixxab_bazaar_drafts where desk_id = (select id from ids where k = 'real') and body <> 'Erased'));
select pg_temp.refused(pg_temp.rec('rdue', 'real', 'due', 'Sunita', '{}'), 'closed');
select pg_temp.is('no names in the log', not exists (select 1 from public.sixxab_sector_log where concat(ref, about) ~ 'Ramesh|Sunita'));
select pg_temp.is('decisions logged', (select count(*) = 3 from public.sixxab_sector_log where action like 'draft_approved%'));

-- AI use (0007): set aside, settled once, counted for the month, and tied to one draft
create temp table ai (k text primary key, id uuid default gen_random_uuid());
insert into ai (k) select unnest(array['a', 'b', 'c', 'd']);
create function pg_temp.a(text) returns text language sql as $$ select quote_literal(id) from ai where k = $1 $$;
create function pg_temp.start(k text, d text, most text, total text) returns text language sql as $$ select format('select public.sixxab_bazaar_ai_start(%s, %s, %s, ''s@x.com'', ''campaign'', ''mr'', %s, %s)', pg_temp.a(k), pg_temp.i(d), case k when 'b' then quote_literal(gen_random_uuid()) else pg_temp.i('due') end, most, total) $$;
insert into public.sixxab_bazaar_records (id, desk_id, kind, name, data, updated_by) select gen_random_uuid(), (select id from ids where k = 'shop'), 'camp', 'AI offer', '{"budget": 50}', 's@x.com';
update ids set id = (select id from public.sixxab_bazaar_records where name = 'AI offer') where k = 'due';
update ids set id = gen_random_uuid() where k = 'd5';
select pg_temp.refused(pg_temp.start('a', 'real', '50000', '10000000'), 'closed');
select pg_temp.refused(pg_temp.start('a', 'shop', '50000', '40000'), 'AI limit');
select pg_temp.refused(pg_temp.start('a', 'shop', '1', '10000000'), 'AI limit');
select pg_temp.refused(pg_temp.start('a', 'shop', 'null', '10000000'), 'AI limit');
select pg_temp.go(pg_temp.start('a', 'shop', '50000', '10000000')), pg_temp.go(pg_temp.start('b', 'shop', '50000', '10000000'));
select pg_temp.refused(pg_temp.start('c', 'shop', '50000', '10000000'), 'already writing');
select pg_temp.refused(pg_temp.draft('d5', 'shop', 'due', 'campaign', ', budget_minor, lang, writer, ai_id', format(', 5000, ''mr'', ''ai'', %s', pg_temp.a('a'))), 'does not belong');
select public.sixxab_bazaar_ai_end((select id from ai where k = 'a'), true, 4400, 700, 300, 'm'), public.sixxab_bazaar_ai_end((select id from ai where k = 'b'), false, null, null, null, 'm');
select pg_temp.refused(pg_temp.start('c', 'shop', '50000', '104399'), 'AI limit');
select pg_temp.is('month adds up', (select drafts = 2 and micro = 54400 from public.sixxab_bazaar_ai_month()));
select pg_temp.is('unknown cost stays charged', (select sum(cost_micro) = 54400 from public.sixxab_bazaar_ai));
select pg_temp.refused(format('select public.sixxab_bazaar_ai_end(%s, true, 0, 0, 0, ''m'')', pg_temp.a('a')), 'settled once');
select pg_temp.refused('delete from public.sixxab_bazaar_ai', 'cannot be deleted');
select pg_temp.refused(pg_temp.draft('d5', 'shop', 'due', 'campaign', ', budget_minor, lang, writer', ', 5000, ''mr'', ''ai'''), 'check constraint');
select pg_temp.refused(pg_temp.draft('d5', 'shop', 'due', 'campaign', ', budget_minor, lang, writer, ai_id', format(', 5000, ''hi'', ''ai'', %s', pg_temp.a('a'))), 'does not belong');
select pg_temp.refused(pg_temp.draft('d5', 'shop', 'due', 'campaign', ', budget_minor, lang, writer, ai_id', format(', 5000, ''mr'', ''ai'', %s', pg_temp.a('b'))), 'does not belong');
select pg_temp.go(pg_temp.draft('d5', 'shop', 'due', 'campaign', ', budget_minor, lang, writer, ai_id', format(', 5000, ''mr'', ''ai'', %s', pg_temp.a('a'))));
select pg_temp.refused(pg_temp.up('d5', 'status = ''rejected'', decided_by = ''s@x.com'', writer = ''rules'', ai_id = null'), 'cannot be rewritten');
insert into public.sixxab_bazaar_ai (id, desk_id, record_id, kind, lang, cost_micro, asked_by) select gen_random_uuid(), (select id from ids where k = 'shop'), gen_random_uuid(), 'campaign', 'en', 1000, 's@x.com' from generate_series(1, 58);
select pg_temp.refused(pg_temp.start('d', 'shop', '1000', '10000000'), 'AI limit');

select pg_temp.refused('insert into public.sixxab_bazaar_ai (id, desk_id, record_id, kind, lang, cost_micro, asked_by) select gen_random_uuid(), id, id, ''reminder'', ''en'', 1000, ''s@x.com'' from ids where k = ''shop''', 'check constraint');
insert into public.sixxab_bazaar_records (id, desk_id, kind, name, data, updated_by) select id, (select id from ids where k = 'shop'), 'due', 'Third bill', '{}', 's@x.com' from ids where k = 'rdue';
update ids set id = gen_random_uuid() where k = 'd4';
select pg_temp.refused(pg_temp.draft('d4', 'shop', 'rdue', 'reminder', ', writer, ai_id', format(', ''ai'', %s', pg_temp.a('b'))), 'does not belong');
select pg_temp.go(pg_temp.draft('d4', 'shop', 'rdue', 'reminder', ', lang', ', ''mr'''));

-- Browsers cannot read or call any of it
do $$ declare r text; f text; begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_table_privilege(r, 'public.sixxab_bazaar_records', 'select, insert, update, delete') or has_table_privilege(r, 'public.sixxab_bazaar_drafts', 'select, insert, update, delete') or has_table_privilege(r, 'public.sixxab_bazaar_ai', 'select, insert, update, delete') then raise exception '% can reach a table', r; end if;
    foreach f in array array['sixxab_bazaar_approve(uuid, uuid, text, text, numeric, date)', 'sixxab_bazaar_record_erase(uuid, uuid, text)', 'sixxab_bazaar_close(uuid, text)', 'sixxab_bazaar_live(uuid)', 'sixxab_bazaar_ai_start(uuid, uuid, uuid, text, text, text, bigint, bigint)', 'sixxab_bazaar_ai_month()', 'sixxab_bazaar_ai_end(uuid, boolean, bigint, int, int, text)'] loop
      if has_function_privilege(r, 'public.' || f, 'execute') then raise exception '% can call %', r, f; end if;
    end loop;
  end loop;
  if has_table_privilege('service_role', 'public.sixxab_bazaar_records', 'truncate') or has_table_privilege('service_role', 'public.sixxab_bazaar_drafts', 'truncate') or has_table_privilege('service_role', 'public.sixxab_bazaar_ai', 'truncate') then raise exception 'The server can truncate'; end if;
end $$;
rollback;
\echo Bazaar approval rules hold
