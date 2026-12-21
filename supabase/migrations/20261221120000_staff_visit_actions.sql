-- Staff mark today’s visit as seen, write a reason on the next cupo,
-- and move an upcoming day from the desk.

alter table public.registrations
  add column if not exists visit_reason text not null default '',
  add column if not exists attended_at timestamptz;

create or replace function private.visit_fields(p_patient uuid)
returns jsonb
language plpgsql
stable
as $$
declare
  v_current public.registrations;
  v_next public.registrations;
  v_current_date date;
  v_next_date date;
begin
  v_current := private.current_registration(p_patient);
  v_next := private.next_registration(p_patient);
  if v_current.id is not null then
    select service_date into v_current_date from public.service_days where id = v_current.service_day_id;
  end if;
  if v_next.id is not null then
    select service_date into v_next_date from public.service_days where id = v_next.service_day_id;
  end if;
  return jsonb_build_object(
    'registration_id', v_current.id,
    'service_date', v_current_date,
    'version', v_current.version,
    'visit_reason', coalesce(v_current.visit_reason, ''),
    'attended_at', v_current.attended_at,
    'next_registration_id', v_next.id,
    'next_service_date', v_next_date,
    'next_version', v_next.version,
    'next_visit_reason', coalesce(v_next.visit_reason, '')
  );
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

  select coalesce(jsonb_agg(distinct jsonb_build_object(
    'id', p.id,
    'given_names', p.given_names,
    'first_surname', p.first_surname,
    'second_surname', p.second_surname,
    'identifier_type', p.identifier_type,
    'identifier_value', p.identifier_value,
    'identifier_complement', p.identifier_complement,
    'email', p.email,
    'chart', private.chart_json(p)
  )), '[]'::jsonb) into people
  from public.patients p
  join public.registrations r on r.patient_id = p.id
  join public.service_days d on d.id = r.service_day_id
  where d.service_date >= private.today_la_paz();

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

drop function if exists public.book_follow_up(uuid, date, uuid, uuid, timestamptz);

create or replace function public.book_follow_up(
  patient_id uuid,
  service_date date,
  visit_reason text,
  idempotency_key uuid,
  device_id uuid,
  client_timestamp timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  uid uuid := private.assert_staff('patients.register');
  v_hash text;
  v_existing jsonb;
  v_patient public.patients;
  v_today public.registrations;
  v_next public.registrations;
  v_day public.service_days;
  v_reason text := btrim(coalesce(visit_reason, ''));
  v_registration_id uuid;
  v_ticket integer;
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  if v_reason = '' or char_length(v_reason) > 200 then
    perform private.fail('{"code":"invalid","message":"Escriba el motivo de la siguiente cita."}'::jsonb);
  end if;

  v_hash := md5('book_follow_up' || jsonb_build_object(
    'patient_id', patient_id,
    'service_date', service_date,
    'visit_reason', v_reason
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_patient from public.patients where id = patient_id for update;
  if v_patient.id is null then
    perform private.fail('{"code":"not_found","message":"No encontramos a esa persona."}'::jsonb);
  end if;

  perform private.complete_leftover_past(v_patient.id);

  select r.* into v_today
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = v_patient.id
    and r.status = 'active'
    and d.service_date = private.today_la_paz()
  limit 1;
  if v_today.id is null then
    perform private.fail('{"code":"visit_not_today","message":"Agende la siguiente cita el día de la visita."}'::jsonb);
  end if;

  v_next := private.next_registration(v_patient.id);
  if v_next.id is not null then
    perform private.fail('{"code":"already_has_next","message":"Esta persona ya tiene una cita posterior."}'::jsonb);
  end if;

  if service_date <= private.today_la_paz() then
    perform private.fail('{"code":"invalid","message":"Elija un día posterior a hoy."}'::jsonb);
  end if;

  v_day := private.lock_open_day(service_date);
  v_registration_id := private.insert_active_registration(
    v_patient.id, v_day.id, 'admin_app', uid, device_id, idempotency_key, client_timestamp
  );
  update public.registrations
  set visit_reason = v_reason
  where id = v_registration_id;
  select ticket_number into v_ticket from public.registrations where id = v_registration_id;

  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff',
    uid,
    v_patient.id,
    'patient.registered',
    'registration',
    v_registration_id,
    jsonb_build_object('service_date', service_date, 'ticket_number', v_ticket, 'visit_reason', v_reason, 'source', 'admin_app', 'follow_up', true),
    'admin_app',
    device_id,
    client_timestamp,
    idempotency_key
  );

  v_body := jsonb_build_object(
    'patient_id', v_patient.id,
    'registration_id', v_registration_id,
    'service_date', service_date,
    'ticket_number', v_ticket,
    'visit_reason', v_reason,
    'version', 1
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

create or replace function public.mark_attended(
  registration_id uuid,
  version integer,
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
  uid uuid := private.assert_staff('patients.register');
  v_hash text := md5('mark_attended' || jsonb_build_object('registration_id', registration_id, 'version', version)::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_registration public.registrations;
  v_day public.service_days;
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_registration from public.registrations where id = registration_id for update;
  if v_registration.id is null or v_registration.status <> 'active' then
    perform private.fail('{"code":"not_found","message":"No encontramos ese registro activo."}'::jsonb);
  end if;
  select * into v_day from public.service_days where id = v_registration.service_day_id;
  if v_day.service_date <> private.today_la_paz() then
    perform private.fail('{"code":"visit_not_today","message":"Marque atendido el día de la visita."}'::jsonb);
  end if;
  if v_registration.attended_at is not null then
    perform private.fail('{"code":"already_attended","message":"Esta visita ya está marcada como atendida."}'::jsonb);
  end if;
  if v_registration.version <> version then
    perform private.fail(jsonb_build_object(
      'code', 'version_conflict',
      'message', 'El registro cambió en el servidor.',
      'service_date', v_day.service_date
    ));
  end if;

  update public.registrations
  set attended_at = now(), version = mark_attended.version + 1, updated_at = now()
  where id = registration_id;

  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, v_registration.patient_id, 'registration.attended', 'registration', registration_id,
    jsonb_build_object('attended_at', now(), 'service_date', v_day.service_date),
    'admin_app', device_id, client_timestamp, idempotency_key
  );

  v_body := jsonb_build_object(
    'registration_id', registration_id,
    'attended_at', now(),
    'version', mark_attended.version + 1
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

create or replace function public.staff_change_registration_day(
  registration_id uuid,
  service_date date,
  version integer,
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
  uid uuid := private.assert_staff('patients.register');
  v_hash text;
  v_existing jsonb;
  v_registration public.registrations;
  v_old_day public.service_days;
  v_new_day public.service_days;
  v_ticket integer;
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  v_hash := md5('staff_change_registration_day' || jsonb_build_object(
    'registration_id', registration_id,
    'service_date', service_date,
    'version', version
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_registration from public.registrations where id = registration_id for update;
  if v_registration.id is null or v_registration.status <> 'active' then
    perform private.fail('{"code":"not_found","message":"No encontramos ese registro activo."}'::jsonb);
  end if;

  select * into v_old_day from public.service_days where id = v_registration.service_day_id;
  if v_old_day.service_date < private.today_la_paz() then
    perform private.fail('{"code":"visit_passed","message":"Ese registro ya pasó. Cree un cupo nuevo para otro día."}'::jsonb);
  end if;
  if v_registration.version <> version then
    perform private.fail(jsonb_build_object(
      'code', 'version_conflict',
      'message', 'El día cambió en el servidor.',
      'service_date', v_old_day.service_date
    ));
  end if;

  v_new_day := private.lock_day(service_date);
  if v_new_day.id is null then
    perform private.fail('{"code":"day_missing","message":"Ese día no está disponible."}'::jsonb);
  end if;
  if v_new_day.status <> 'open' then
    perform private.fail('{"code":"day_closed","message":"Este día está cerrado."}'::jsonb);
  end if;
  if v_new_day.id <> v_old_day.id and private.active_count(v_new_day.id) >= v_new_day.capacity then
    perform private.fail('{"code":"day_full","message":"Este día ya no tiene lugares."}'::jsonb);
  end if;
  if exists (
    select 1
    from public.registrations
    where patient_id = v_registration.patient_id
      and service_day_id = v_new_day.id
      and status = 'active'
      and id <> v_registration.id
  ) then
    perform private.fail('{"code":"already_registered","message":"Esta persona ya tiene un cupo para ese día."}'::jsonb);
  end if;

  if v_new_day.id <> v_old_day.id then
    v_ticket := private.next_ticket(v_new_day.id, v_registration.id);
    update public.registrations
    set service_day_id = v_new_day.id,
        ticket_number = v_ticket,
        version = staff_change_registration_day.version + 1,
        updated_at = now()
    where id = v_registration.id;
  else
    v_ticket := v_registration.ticket_number;
  end if;

  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id, before, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff',
    uid,
    v_registration.patient_id,
    'registration.day_changed',
    'registration',
    v_registration.id,
    jsonb_build_object('service_date', v_old_day.service_date, 'ticket_number', v_registration.ticket_number),
    jsonb_build_object('service_date', service_date, 'ticket_number', v_ticket),
    'admin_app',
    device_id,
    client_timestamp,
    idempotency_key
  );

  v_body := jsonb_build_object(
    'registration_id', v_registration.id,
    'service_date', service_date,
    'ticket_number', v_ticket,
    'version', case when v_new_day.id <> v_old_day.id then staff_change_registration_day.version + 1 else staff_change_registration_day.version end
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

revoke all on function public.book_follow_up(uuid, date, text, uuid, uuid, timestamptz) from public;
revoke all on function public.mark_attended(uuid, integer, uuid, uuid, timestamptz) from public;
revoke all on function public.staff_change_registration_day(uuid, date, integer, uuid, uuid, timestamptz) from public;
grant execute on function public.book_follow_up(uuid, date, text, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.mark_attended(uuid, integer, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.staff_change_registration_day(uuid, date, integer, uuid, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
