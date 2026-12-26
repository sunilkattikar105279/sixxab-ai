-- SIXXAB Finserv: closing a desk and adding a person to it can no longer cross.
-- Before this, a request saved at the same moment a desk closed kept its name and phone on a closed desk.
-- Now both steps lock the desk row, so one waits for the other. Run after 0001. Changes no records; safe to run twice.

begin;

-- Volatile, not stable as before: a function that locks rows has to be.
create or replace function public.finserv_check_desk(p_desk uuid, p_kind text) returns public.finserv_desks language plpgsql volatile set search_path = '' as $$
declare d public.finserv_desks;
begin
  select * into d from public.finserv_desks where id = p_desk for share;
  if d.id is null or d.status <> 'approved' then raise exception 'This desk is not open'; end if;
  if not d.sample and not public.finserv_is_open(d.country) then raise exception 'This country is not open yet'; end if;
  if p_kind = 'bank' and d.loan_ref = '' then raise exception 'This desk has no lender agreement, so it cannot take loan or account requests'; end if;
  if p_kind = 'cover' and d.irdai_reg = '' then raise exception 'This desk has no IRDAI registration, so it cannot do insurance work'; end if;
  return d;
end $$;

create or replace function public.finserv_close_desk(p_desk uuid, p_by text) returns void language plpgsql set search_path = '' as $$
declare v_contact uuid;
begin
  -- Waits for anything being saved on this desk, and makes anything later see it closed.
  perform 1 from public.finserv_desks where id = p_desk for update;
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

commit;
