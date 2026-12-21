-- Buscar lists every stored person, not only people with an upcoming cupo.
-- download_snapshot includes every patient row so the file still opens offline.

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
    'id', id, 'service_date', service_date, 'capacity', capacity, 'status', status
  ) order by service_date), '[]'::jsonb) into days
  from public.service_days
  where service_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'patient_id', r.patient_id,
    'service_day_id', r.service_day_id,
    'status', r.status,
    'ticket_number', r.ticket_number,
    'version', r.version,
    'source', r.source,
    'visit_reason', r.visit_reason,
    'attended_at', r.attended_at
  )), '[]'::jsonb) into regs
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where d.service_date >= private.today_la_paz();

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
    'service_days', days,
    'registrations', regs,
    'patients', people
  );
end;
$$;

create or replace function public.list_patients()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $function$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null or (
    not public.has_permission(uid, 'patients.search')
    and not public.has_permission(uid, 'patients.register')
  ) then
    perform private.fail('{"code":"forbidden","message":"No tiene permiso para esta acción."}'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(item order by item->>'first_surname', item->>'given_names', item->>'id'),
    '[]'::jsonb
  )
  into result
  from (
    select jsonb_build_object(
      'id', p.id,
      'given_names', p.given_names,
      'first_surname', p.first_surname,
      'second_surname', p.second_surname,
      'identifier_type', p.identifier_type,
      'identifier_value', case when p.identifier_type = 'none' then '' else p.identifier_value end,
      'identifier_complement', p.identifier_complement,
      'birth_date', p.birth_date,
      'service_date', (
        select d.service_date
        from public.registrations r
        join public.service_days d on d.id = r.service_day_id
        where r.patient_id = p.id
          and r.status = 'active'
          and d.service_date >= private.today_la_paz()
        order by d.service_date
        limit 1
      )
    ) as item
    from public.patients p
  ) listed;
  return result;
end;
$function$;
