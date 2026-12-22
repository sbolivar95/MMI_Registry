-- Registration days are chosen one by one inside the event range, not by weekday.

alter table public.events add column if not exists registration_dates date[];

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'events'
      and column_name = 'weekdays'
  ) then
    update public.events e
    set registration_dates = (
      select coalesce(array_agg(day order by day), array[e.start_date])
      from (
        select (e.start_date + g.n) as day
        from generate_series(0, e.registration_end_date - e.start_date) as g(n)
      ) dates
      where extract(isodow from day)::int = any (e.weekdays)
    )
    where e.registration_dates is null or cardinality(e.registration_dates) = 0;
    alter table public.events drop column weekdays;
  end if;
end;
$$;

update public.events
set registration_dates = coalesce(
  (
    select array_agg(d.service_date order by d.service_date)
    from public.service_days d
    where d.event_id = events.id
  ),
  array[start_date]
)
where registration_dates is null or cardinality(registration_dates) = 0;

alter table public.events alter column registration_dates set not null;
alter table public.events drop constraint if exists events_registration_dates_present;
alter table public.events add constraint events_registration_dates_present check (cardinality(registration_dates) >= 1);

create or replace function private.event_register_dates(p_event public.events)
returns date[]
language sql
stable
as $$
  select coalesce(
    (select array_agg(day order by day) from unnest(p_event.registration_dates) as day),
    '{}'::date[]
  );
$$;

drop function if exists public.create_event(text, date, date, date, integer[], integer, uuid, uuid, timestamptz);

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

create or replace function public.download_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := auth.uid();
  profile public.staff_profiles;
  keys jsonb;
  evts jsonb;
  days jsonb;
  regs jsonb;
  people jsonb;
begin
  select * into profile from public.staff_profiles where id = uid and disabled_at is null;
  if profile.id is null then
    perform private.fail('{"code":"forbidden","message":"No tiene permiso para esta acción."}'::jsonb);
  end if;

  if profile.is_super_admin then
    select coalesce(jsonb_agg(key order by key), '[]'::jsonb) into keys
    from public.permissions;
  else
    select coalesce(jsonb_agg(permission_key order by permission_key), '[]'::jsonb) into keys
    from public.user_permissions where user_id = uid;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'start_date', start_date,
    'end_date', end_date,
    'registration_end_date', registration_end_date,
    'registration_dates', to_jsonb(registration_dates),
    'default_capacity', default_capacity
  ) order by start_date), '[]'::jsonb) into evts
  from public.events
  where end_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'event_id', event_id, 'service_date', service_date, 'capacity', capacity, 'status', status
  ) order by service_date), '[]'::jsonb) into days
  from public.service_days
  where event_id in (select id from public.events where end_date >= private.today_la_paz())
     or service_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'patient_id', r.patient_id,
    'service_day_id', r.service_day_id,
    'event_id', r.event_id,
    'status', r.status,
    'ticket_number', r.ticket_number,
    'list_letter', r.list_letter,
    'list_number', r.list_number,
    'list_code', private.list_code_text(r.list_letter, r.list_number),
    'version', r.version,
    'source', r.source,
    'visit_reason', r.visit_reason,
    'attended_at', r.attended_at
  )), '[]'::jsonb) into regs
  from public.registrations r
  left join public.service_days d on d.id = r.service_day_id
  where r.event_id in (select id from public.events where end_date >= private.today_la_paz())
     or d.event_id in (select id from public.events where end_date >= private.today_la_paz())
     or d.service_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'given_names', p.given_names,
    'first_surname', p.first_surname,
    'second_surname', p.second_surname,
    'identifier_type', p.identifier_type,
    'identifier_value', p.identifier_value,
    'identifier_complement', p.identifier_complement,
    'email', p.email,
    'chart', private.chart_json(p)
  ) order by p.first_surname, p.given_names, p.id), '[]'::jsonb) into people
  from public.patients p;

  update public.staff_devices set last_snapshot_at = now() where user_id = uid;

  return jsonb_build_object(
    'server_time', now(),
    'profile', jsonb_build_object(
      'id', profile.id,
      'email', profile.email,
      'display_name', profile.display_name,
      'is_super_admin', profile.is_super_admin,
      'permissions', keys
    ),
    'events', evts,
    'service_days', days,
    'registrations', regs,
    'patients', people
  );
end;
$$;

revoke all on function public.create_event(text, date, date, date[], integer, uuid, uuid, timestamptz) from public;
grant execute on function public.create_event(text, date, date, date[], integer, uuid, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
