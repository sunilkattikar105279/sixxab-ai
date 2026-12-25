-- 0005: erase a person everywhere SIXXAB keeps them: their CRM lead, its history and their Estates request.
--
-- audit_log stays append-only. The one exception is sixxab_erase_person: inside its own call it may blank personal
-- details (names, emails, phones, notes, messages) in the events about one person, and nothing else in any row. Each
-- blanked event keeps its id, time, actor and action, and is marked "redacted". The CRM copy row goes, and a crm.removed
-- event records the erase, so the CRM and its summary drop the person on their next read.
-- Only the server's service key can call it. Run it once in the SQL Editor of the main Supabase project, after 0001-0004.
-- One transaction: if any line fails, nothing is changed.

begin;

-- Every key that can hold a personal detail in a CRM, lead or Estates event. "name" becomes "Erased person".
create or replace function public.sixxab_blank_pii(j jsonb) returns jsonb language plpgsql immutable as $$
declare k text; v jsonb; out jsonb;
begin
  if jsonb_typeof(j) = 'object' then
    out := '{}'::jsonb;
    for k, v in select key, value from jsonb_each(j) loop
      if jsonb_typeof(v) = 'string' and k = any (array['name','email','phone','notes','note','message','want','callNotes','sourceDetail','linkedin','address']) then
        out := out || jsonb_build_object(k, case when k = 'name' then 'Erased person' else '' end);
      elsif jsonb_typeof(v) = 'string' and k = 'summary' then
        out := out || jsonb_build_object(k, 'Personal details erased');
      else
        out := out || jsonb_build_object(k, public.sixxab_blank_pii(v));
      end if;
    end loop;
    return out;
  elsif jsonb_typeof(j) = 'array' then
    return coalesce((select jsonb_agg(public.sixxab_blank_pii(x)) from jsonb_array_elements(j) x), '[]'::jsonb);
  end if;
  return j;
end $$;

-- Append-only, except a redaction made by sixxab_erase_person: same row, same id, time, actor, action and task, marked redacted.
create or replace function public.audit_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and current_setting('sixxab.erasing', true) = 'yes'
     and new.id = old.id and new.org_id = old.org_id and new.at = old.at and new.actor = old.actor
     and new.action = old.action and new.task_id is not distinct from old.task_id
     and new.detail ->> 'redacted' = 'true' and new.detail = public.sixxab_blank_pii(old.detail) || '{"redacted": true}'::jsonb then
    return new;
  end if;
  raise exception 'audit_log is append-only';
end $$;

create or replace function public.sixxab_erase_person(p_org uuid, p_contact text, p_need text, p_by text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if length(coalesce(trim(p_by), '')) < 3 then raise exception 'A named person must erase details'; end if;
  if coalesce(p_contact, '') = '' and coalesce(p_need, '') = '' then raise exception 'Say whose details to erase'; end if;
  perform set_config('sixxab.erasing', 'yes', true);
  update public.audit_log set detail = public.sixxab_blank_pii(detail) || '{"redacted": true}'::jsonb
   where org_id = p_org and coalesce(detail ->> 'redacted', '') <> 'true' and coalesce(detail ->> 'erased', '') <> 'true' and (
     (coalesce(p_contact, '') <> '' and (detail ->> 'contactId' = p_contact or detail #>> '{contact,id}' = p_contact))
     or (coalesce(p_need, '') <> '' and (detail #>> '{record,id}' = p_need or detail ->> 'id' = p_need or detail ->> 'ref' = p_need)));
  get diagnostics n = row_count;
  perform set_config('sixxab.erasing', 'no', true);
  if coalesce(p_contact, '') <> '' and n > 0 then
    delete from public.sixxab_crm_contacts where org_id = p_org and id = p_contact;
    insert into public.audit_log (org_id, actor, action, detail)
      values (p_org, p_by, 'crm.removed', jsonb_build_object('contactId', p_contact, 'erased', true, 'summary', 'Personal details erased'));
  end if;
  return n;
end $$;

revoke all on function public.sixxab_erase_person(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.sixxab_blank_pii(jsonb) from public, anon, authenticated;

commit;
