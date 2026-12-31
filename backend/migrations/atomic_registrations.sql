-- Run once in the Supabase SQL editor before enabling registrations.
-- A unique pair protects duplicate registrations even if requests race.
alter table public.events add column if not exists is_open boolean not null default true;
create unique index if not exists registrations_user_event_unique
  on public.registrations (user_id, event_id);

create or replace function public.register_for_event(p_user_id uuid, p_event_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  event_row public.events%rowtype;
  registration_row public.registrations%rowtype;
  registration_count integer;
begin
  select * into event_row from public.events where id = p_event_id for update;
  if not found then raise exception using errcode = 'P0001', message = 'Event not found'; end if;
  if not event_row.is_open then raise exception using errcode = 'P0001', message = 'Registration is closed'; end if;
  if exists (select 1 from public.registrations where user_id = p_user_id and event_id = p_event_id) then
    raise exception using errcode = '23505', message = 'Registration already exists';
  end if;
  if event_row.capacity is not null then
    select count(*) into registration_count from public.registrations where event_id = p_event_id;
    if registration_count >= event_row.capacity then
      raise exception using errcode = 'P0001', message = 'Event is full';
    end if;
  end if;
  insert into public.registrations (user_id, event_id)
    values (p_user_id, p_event_id) returning * into registration_row;
  return to_jsonb(registration_row);
end;
$$;

grant execute on function public.register_for_event(uuid, uuid) to anon, authenticated;

create or replace function public.delete_event_and_registrations(p_event_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  perform 1 from public.events where id = p_event_id for update;
  if not found then return false; end if;
  delete from public.registrations where event_id = p_event_id;
  delete from public.events where id = p_event_id;
  return true;
end;
$$;

grant execute on function public.delete_event_and_registrations(uuid) to anon, authenticated;

create or replace function public.get_event_registration_counts()
returns table(event_id uuid, registration_count bigint)
language sql
security invoker
set search_path = public
as $$
  select e.id, count(r.event_id)::bigint
  from public.events e
  left join public.registrations r on r.event_id = e.id
  group by e.id;
$$;

grant execute on function public.get_event_registration_counts() to anon, authenticated;
