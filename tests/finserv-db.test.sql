-- Database guard tests for SIXXAB Finserv. Run on a scratch Postgres after supabase/finserv/0001_finserv.sql:
--   psql -v ON_ERROR_STOP=1 -f tests/finserv-db.test.sql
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

insert into finserv_desks (id, name, city, country, loan_ref, irdai_reg, sample, status, approved_by) values
  ('00000000-0000-0000-0000-00000000000a', 'Both', 'Sangli', 'in', 'L-1', 'I-1', true, 'approved', 'boss'),
  ('00000000-0000-0000-0000-00000000000b', 'Loans', 'Pune', 'in', 'L-2', '', true, 'approved', 'boss');

-- Closed country: no real person, no real desk, no shortcut to open.
select pg_temp.refused($$insert into finserv_contacts (country, sample, name, consent_text, consent_lang, consent_version) values ('in', false, 'A', 'I agree to be contacted.', 'English', 'x')$$, 'real people cannot be saved');
select pg_temp.refused($$insert into finserv_desks (name, city, country, loan_ref, sample) values ('Real', 'Pune', 'in', 'L', false)$$, 'only sample desks');
select pg_temp.refused($$update finserv_countries set open = true, changed_by = 'boss'$$, 'six launch checks');
select pg_temp.refused($$update finserv_countries set law = true$$, 'named person');
select pg_temp.refused($$insert into finserv_countries (id, open) values ('us', true)$$, 'added by a migration');
select pg_temp.refused($$update finserv_desks set sample = false$$, 'sample mark');
select pg_temp.refused($$insert into finserv_desks (name, city, country, loan_ref, sample, status) values ('No approver', 'Pune', 'in', 'L', true, 'approved')$$, 'named person');
select pg_temp.refused($$insert into finserv_desks (name, city, country, sample) values ('No permission', 'Pune', 'in', true)$$, 'check constraint');

insert into finserv_contacts (id, country, sample, name, phone, consent_text, consent_lang, consent_version) select ('00000000-0000-0000-0000-0000000000c' || n)::uuid, 'in', true, 'Sample person', '555 0100', 'I agree to be contacted.', 'English', 'x' from generate_series(1, 4) n;
select pg_temp.refused($$update finserv_contacts set name = 'Other'$$, 'only be erased');

-- Permission to do the work.
select pg_temp.refused($$insert into finserv_requests (desk_id, contact_id, kind, need, city, lang) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1', 'cover', 'Health', 'Pune', 'Hindi')$$, 'no IRDAI registration');
select pg_temp.refused($$insert into finserv_renewals (desk_id, contact_id, policy, due, lang) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1', 'Motor', '2027-01-01', 'Hindi')$$, 'no IRDAI registration');
select pg_temp.refused($$insert into finserv_requests (desk_id, contact_id, kind, need, city, lang, stage) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'bank', 'Loan', 'Pune', 'Hindi', 'passed')$$, 'starts as new');
insert into finserv_requests (id, desk_id, contact_id, kind, need, city, lang) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'bank', 'Loan', 'Sangli', 'Hindi');
select pg_temp.refused($$insert into finserv_renewals (desk_id, contact_id, policy, due, lang) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Motor', '2027-01-01', 'Hindi')$$, 'already belong');
insert into finserv_papers (request_id, item) values ('00000000-0000-0000-0000-0000000000e1', 'Identity proof');

-- Reply, then a named bank with agreement.
select pg_temp.refused($$update finserv_requests set stage = 'replied', approved_by = 'a'$$, 'approve a written reply');
update finserv_requests set draft = 'Hello there';
select pg_temp.refused($$update finserv_requests set stage = 'replied'$$, 'approve a written reply');
select pg_temp.refused($$update finserv_requests set stage = 'replied', approved_by = 'a', draft = 'Other words'$$, 'exactly the reply');
select pg_temp.refused($$update finserv_requests set stage = 'passed', passed_to = 'Bank', agreed_by = 'a'$$, 'not allowed');
select pg_temp.refused($$update finserv_requests set approved_by = 'a'$$, 'not allowed');
update finserv_requests set stage = 'replied', approved_by = 'a';
select pg_temp.refused($$update finserv_requests set draft = 'Changed later'$$, 'cannot be changed');
select pg_temp.refused($$update finserv_requests set passed_to = 'Bank'$$, 'when you pass');
select pg_temp.refused($$update finserv_requests set stage = 'passed', passed_to = 'Bank'$$, 'agreed to');
update finserv_requests set stage = 'passed', passed_to = 'Bank', agreed_by = 'a';
select pg_temp.refused($$update finserv_requests set passed_to = 'Another bank'$$, 'not allowed');
select pg_temp.refused($$update finserv_requests set need = 'Other'$$, 'rewritten');

-- Renewal.
insert into finserv_renewals (id, desk_id, contact_id, policy, due, lang) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c2', 'Motor', '2027-01-09', 'Hindi');
select pg_temp.refused($$update finserv_renewals set stage = 'reminded', approved_by = 'a'$$, 'approve a written reminder');
select pg_temp.refused($$update finserv_renewals set due = '2028-01-01'$$, 'rewritten');
update finserv_renewals set draft = 'Your policy renews'; update finserv_renewals set stage = 'reminded', approved_by = 'a';
select pg_temp.refused($$update finserv_renewals set stage = 'due'$$, 'not allowed');

-- Closing needs the people erased; the function does both. The log cannot change.
select pg_temp.refused($$update finserv_desks set status = 'closed' where name = 'Both'$$, 'before closing');
select finserv_close_desk('00000000-0000-0000-0000-00000000000a', 'boss');
do $$ begin
  if exists (select 1 from finserv_contacts where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2') and (name is not null or phone is not null)) then raise exception 'details left behind'; end if;
  if exists (select 1 from finserv_papers) then raise exception 'checklist left behind'; end if;
  if exists (select 1 from finserv_requests where need <> 'Erased' or draft is not null or passed_to is not null) or exists (select 1 from finserv_renewals where policy <> 'Erased' or due <> '2027-01-01') then raise exception 'record left behind'; end if;
end $$;
select pg_temp.refused($$update finserv_desks set status = 'approved' where name = 'Both'$$, 'stays closed');
select pg_temp.refused($$delete from finserv_log$$, 'kept as it is');
select pg_temp.refused($$truncate finserv_log$$, 'kept as it is');

-- Taking a check back closes the country.
update finserv_countries set law = true, entity = true, privacy = true, grievance = true, offers = true, pay = true, open = true, changed_by = 'boss';
insert into finserv_desks (name, city, country, loan_ref, sample, status, approved_by) values ('Real', 'Pune', 'in', 'L', false, 'approved', 'boss');
update finserv_countries set law = false;
do $$ begin if (select open from finserv_countries where id = 'in') then raise exception 'still open'; end if; end $$;
select pg_temp.refused($$insert into finserv_requests (desk_id, contact_id, kind, need, city, lang) select id, '00000000-0000-0000-0000-0000000000c3', 'bank', 'Loan', 'Pune', 'Hindi' from finserv_desks where name = 'Real'$$, 'not open yet');

-- Nobody but the server.
set local role anon;
select pg_temp.refused($$select 1 from finserv_contacts$$, 'permission denied');
select pg_temp.refused($$select finserv_erase('00000000-0000-0000-0000-0000000000c3', 'x')$$, 'permission denied');
reset role;
rollback;
\echo finserv database rules: ok
