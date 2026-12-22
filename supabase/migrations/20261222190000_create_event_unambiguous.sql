-- Function arguments share names with events columns. Use locals in SQL so create_event
-- does not raise "column reference end_date is ambiguous".

create or replace function public.create_event(
  name text,
  start_date date,
  end_date date,
  registration_dates date[],
  default_capacity integer,
  idempotency_key uuid,
  device_id uuid,
  client_timestamp timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.assert_staff('days.manage');
  v_hash text;
  v_existing jsonb;
  v_dates date[];
  v_event public.events;
  v_body jsonb;
  v_day date;
  v_end date;
  v_name text := btrim(coalesce(name, ''));
  v_start date := start_date;
  v_stop date := end_date;
  v_capacity integer := default_capacity;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  select coalesce(array_agg(distinct day order by day), '{}'::date[])
  into v_dates
  from unnest(coalesce(registration_dates, '{}'::date[])) as day;

  v_hash := md5('create_event' || jsonb_build_object(
    'name', v_name,
    'start_date', v_start,
    'end_date', v_stop,
    'registration_dates', v_dates,
    'default_capacity', v_capacity
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  if v_name = '' then
    perform private.fail('{"code":"invalid","message":"Escriba el nombre del evento."}'::jsonb);
  end if;
  if v_stop < v_start then
    perform private.fail('{"code":"invalid","message":"La fecha de fin debe ser posterior al inicio."}'::jsonb);
  end if;
  if cardinality(v_dates) = 0 then
    perform private.fail('{"code":"invalid","message":"Elija al menos un día de registro."}'::jsonb);
  end if;
  if exists (select 1 from unnest(v_dates) as day where day < v_start or day > v_stop) then
    perform private.fail('{"code":"invalid","message":"Los días de registro deben quedar dentro del evento."}'::jsonb);
  end if;
  if v_capacity < 1 then
    perform private.fail('{"code":"invalid","message":"La capacidad debe ser al menos 1."}'::jsonb);
  end if;
  if exists (
    select 1 from public.events e
    where e.start_date <= v_stop and e.end_date >= v_start
  ) then
    perform private.fail('{"code":"event_overlap","message":"Ese período se cruza con otro evento."}'::jsonb);
  end if;

  v_end := v_dates[cardinality(v_dates)];
  insert into public.events (
    name, start_date, end_date, registration_end_date, registration_dates, default_capacity, created_by
  ) values (
    v_name, v_start, v_stop, v_end, v_dates, v_capacity, uid
  ) returning * into v_event;

  foreach v_day in array v_dates loop
    insert into public.service_days (service_date, capacity, status, created_by, event_id)
    values (
      v_day,
      v_capacity,
      case when v_day < private.today_la_paz() then 'closed' else 'open' end,
      uid,
      v_event.id
    )
    on conflict (service_date) do update
      set event_id = excluded.event_id,
          capacity = excluded.capacity,
          status = excluded.status,
          updated_at = now()
      where public.service_days.event_id is null;
  end loop;

  v_body := jsonb_build_object(
    'id', v_event.id,
    'name', v_event.name,
    'start_date', v_event.start_date,
    'end_date', v_event.end_date,
    'registration_end_date', v_event.registration_end_date,
    'registration_dates', to_jsonb(v_event.registration_dates)
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

revoke all on function public.create_event(text, date, date, date[], integer, uuid, uuid, timestamptz) from public;
grant execute on function public.create_event(text, date, date, date[], integer, uuid, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
