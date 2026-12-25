-- Database guard tests for SIXXAB Health. Run on a scratch Postgres after supabase/health/0001_health.sql:
--   psql -v ON_ERROR_STOP=1 -f tests/health-db.test.sql
\set QUIET on
begin;
create function pg_temp.refused(q text, why text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not ilike '%' || why || '%' then raise exception 'wrong reason for %: %', q, sqlerrm; end if;
    return;
  end;
  raise exception 'should be refused: %', q;
end $$;

insert into health_desks (id, kind, name, city, country, sample, status, approved_by) values
  ('00000000-0000-0000-0000-00000000000a', 'hospital', 'Sample clinic', 'Sangli', 'in', true, 'approved', 'boss'),
  ('00000000-0000-0000-0000-00000000000b', 'supplier', 'Sample supplier', 'Pune', 'in', true, 'approved', 'boss');

-- Closed country: no real person, no real desk.
select pg_temp.refused($$insert into health_contacts (country, sample, name, phone, consent_text) values ('in', false, 'A', '1', 'I agree to be contacted.')$$, 'not open yet');
select pg_temp.refused($$insert into health_desks (kind, name, city, country, sample, status, approved_by) values ('hospital', 'Real', 'Pune', 'in', false, 'approved', 'boss')$$, 'not open yet');
select pg_temp.refused($$update health_countries set open = true, changed_by = 'boss' where id = 'in'$$, 'six launch checks');
select pg_temp.refused($$insert into health_desks (kind, name, city, country, sample, status) values ('hospital', 'X clinic', 'Pune', 'in', true, 'approved')$$, 'named person');
select pg_temp.refused($$insert into health_desks (kind, name, city, country, sample) values ('hospital', 'Real', 'Pune', 'in', false)$$, 'only sample desks can be added');
select pg_temp.refused($$insert into health_countries (id, open) values ('sg', true)$$, 'added by a migration');
select pg_temp.refused($$delete from health_countries where id = 'ae'$$, 'added by a migration');
select pg_temp.refused($$update health_desks set sample = false$$, 'sample mark');

insert into health_contacts (id, country, sample, name, phone, consent_text) values ('00000000-0000-0000-0000-0000000000c1', 'in', true, 'Sample person 1', '555 0100', 'I agree to be contacted.');
insert into health_requests (id, desk_id, contact_id, need, city, lang) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Eye', 'Sangli', 'Marathi');
select pg_temp.refused($$update health_requests set stage = 'replied', approved_by = 'nurse'$$, 'approve a written reply');
update health_requests set draft = 'Hello, which day suits you?';
select pg_temp.refused($$update health_requests set stage = 'replied'$$, 'approve a written reply');
select pg_temp.refused($$update health_requests set stage = 'replied', approved_by = 'nurse', draft = 'Something else entirely'$$, 'exactly the reply');
select pg_temp.refused($$update health_requests set stage = 'booked'$$, 'not allowed');
update health_requests set stage = 'replied', approved_by = 'nurse';
select pg_temp.refused($$update health_requests set draft = 'Changed later'$$, 'cannot be changed');

select pg_temp.refused($$update health_contacts set name = 'Someone else'$$, 'only be erased');
select health_erase('00000000-0000-0000-0000-0000000000c1', 'nurse');
do $$ begin
  assert (select name is null and phone is null and erased_at is not null from health_contacts), 'details are gone';
  assert (select stage = 'withdrawn' and draft is null and need = 'Erased' and lang = '' and created_at = date_trunc('month', now()) from health_requests), 'nothing left to recognise the person by';
  assert (select count(*) = 1 from health_log where action = 'erased'), 'erasure is logged';
end $$;
select pg_temp.refused($$select health_erase('00000000-0000-0000-0000-0000000000c1', 'nurse')$$, 'already erased');
select pg_temp.refused($$update health_requests set stage = 'booked'$$, 'withdrew');
select pg_temp.refused($$delete from health_log$$, 'kept as it is');
select pg_temp.refused($$truncate health_log$$, 'kept as it is');

-- Supplies: the fee is worked out here, within 5 to 10%.
select pg_temp.refused($$insert into health_rfqs (desk_id, cat, what, city, pct) values ('00000000-0000-0000-0000-00000000000a', 0, 'Two monitors', 'Sangli', 12)$$, 'pct');
insert into health_rfqs (id, desk_id, cat, what, city, pct) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a', 0, 'Two monitors', 'Sangli', 7);
select pg_temp.refused($$insert into health_quotes (rfq_id, desk_id, price_minor, tax, warranty, days) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a', 100, 5, 1, 5)$$, 'not open for that');
insert into health_quotes (id, rfq_id, desk_id, price_minor, tax, warranty, days) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000b', 10000000, 5, 1, 5);
select pg_temp.refused($$update health_quotes set price_minor = 1$$, 'cannot be changed');
select pg_temp.refused($$update health_rfqs set stage = 'ordered', ordered_by = 'nurse'$$, 'Choose a quote');
select pg_temp.refused($$update health_rfqs set stage = 'ordered', win = '00000000-0000-0000-0000-0000000000f1'$$, 'named person');
update health_desks set status = 'closed' where kind = 'supplier';
select pg_temp.refused($$update health_rfqs set stage = 'ordered', win = '00000000-0000-0000-0000-0000000000f1', ordered_by = 'nurse'$$, 'not open for that');
update health_desks set status = 'approved' where kind = 'supplier';
select pg_temp.refused($$update health_rfqs set stage = 'invoiced'$$, 'not allowed');
update health_rfqs set stage = 'ordered', win = '00000000-0000-0000-0000-0000000000f1', ordered_by = 'nurse', fee_minor = 1;
do $$ begin assert (select fee_minor = 700000 from health_rfqs), 'fee is 7% whatever the caller sent'; end $$;
select pg_temp.refused($$update health_rfqs set fee_minor = 5, stage = 'invoiced'$$, 'cannot be changed');
update health_rfqs set stage = 'invoiced';

-- Posts.
insert into health_posts (id, desk_id, title, text, problems) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Bad', 'Best clinic', 1), ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Good', 'Open 9 to 5', 0);
select pg_temp.refused($$update health_posts set status = 'approved', decided_by = 'nurse' where title = 'Bad'$$, 'Fix the problems');
select pg_temp.refused($$update health_posts set problems = 0 where title = 'Bad'$$, 'Write a new post');
select pg_temp.refused($$update health_posts set status = 'approved' where title = 'Good'$$, 'named person');
update health_posts set status = 'approved', decided_by = 'nurse' where title = 'Good';
select pg_temp.refused($$update health_posts set status = 'back' where title = 'Good'$$, 'already decided');

-- Opening a country, and closing it again when a check is taken back.
update health_countries set law = true, privacy = true, grievance = true, data = true, ads = true, pay = true, changed_by = 'boss' where id = 'in';
update health_countries set open = true, changed_by = 'boss' where id = 'in';
insert into health_desks (id, kind, name, city, country, sample, status, approved_by) values ('00000000-0000-0000-0000-0000000000aa', 'hospital', 'Real clinic', 'Pune', 'in', false, 'approved', 'boss');
insert into health_contacts (id, country, sample, name, phone, consent_text) values ('00000000-0000-0000-0000-0000000000c2', 'in', false, 'A person', '555 0101', 'I agree to be contacted.');
select pg_temp.refused($$insert into health_requests (desk_id, contact_id, need, city, lang) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c2', 'Eye', 'Pune', 'Hindi')$$, 'cannot be mixed');
insert into health_requests (id, desk_id, contact_id, need, city, lang) values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-0000000000c2', 'Eye', 'Pune', 'Hindi');
select pg_temp.refused($$select health_close_desk('00000000-0000-0000-0000-0000000000aa', 'boss')$$, 'still waiting');
select pg_temp.refused($$update health_desks set status = 'closed' where id = '00000000-0000-0000-0000-0000000000aa'$$, 'Erase this desk');
update health_countries set law = false, changed_by = 'boss' where id = 'in';
do $$ begin assert (select not open from health_countries where id = 'in'), 'taking a check back closes the country'; end $$;
select pg_temp.refused($$update health_requests set draft = 'Hello there' where id = '00000000-0000-0000-0000-0000000000e2'$$, 'not open yet');
select health_erase('00000000-0000-0000-0000-0000000000c2', 'person'); -- a closed country never blocks erasing
select health_close_desk('00000000-0000-0000-0000-0000000000aa', 'boss');

do $$ declare t text; begin
  for t in select relname from pg_class where relname like 'health\_%' and relkind = 'r' loop
    assert (select relrowsecurity from pg_class where relname = t), t || ' has RLS';
    assert not has_table_privilege('anon', 'public.' || t, 'select'), t || ' is closed to anon';
    assert not has_table_privilege('authenticated', 'public.' || t, 'select'), t || ' is closed to signed-in browsers';
  end loop;
  assert not has_function_privilege('anon', 'public.health_erase(uuid, text)', 'execute'), 'only the server erases';
end $$;
rollback;
\echo 'HEALTH DB GUARD TESTS PASSED'
