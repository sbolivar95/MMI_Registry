-- Staff may mark attended, book the next visit, and change the day
-- before the current cupo's service date.

create or replace function private.next_registration(p_patient uuid)
returns public.registrations
language plpgsql
stable
as $function$
declare
  v_current public.registrations;
  v_current_date date;
  v_row public.registrations;
begin
  v_current := private.current_registration(p_patient);
  if v_current.id is null then
    return v_row;
  end if;
  select d.service_date into v_current_date
  from public.service_days d
  where d.id = v_current.service_day_id;
  if v_current_date < private.today_la_paz() then
    return v_row;
  end if;
  select r.* into v_row
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient
    and r.status = 'active'
    and d.service_date > v_current_date
  order by d.service_date
  limit 1;
  return v_row;
end;
$function$;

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
as $function$
declare
  uid uuid := private.assert_staff('patients.register');
  v_hash text;
  v_existing jsonb;
  v_patient public.patients;
  v_current public.registrations;
  v_current_date date;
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

  v_current := private.current_registration(v_patient.id);
  if v_current.id is null then
    perform private.fail('{"code":"not_found","message":"No hay un cupo vigente para agendar una siguiente cita."}'::jsonb);
  end if;
  select d.service_date into v_current_date
  from public.service_days d
  where d.id = v_current.service_day_id;
  if v_current_date < private.today_la_paz() then
    perform private.fail('{"code":"visit_passed","message":"Ese registro ya pasó. Cree un cupo nuevo para otro día."}'::jsonb);
  end if;

  v_next := private.next_registration(v_patient.id);
  if v_next.id is not null then
    perform private.fail('{"code":"already_has_next","message":"Esta persona ya tiene una cita posterior."}'::jsonb);
  end if;

  if service_date <= v_current_date then
    perform private.fail('{"code":"invalid","message":"Elija un día posterior a la visita actual."}'::jsonb);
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
$function$;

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
as $function$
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
  if v_day.service_date < private.today_la_paz() then
    perform private.fail('{"code":"visit_passed","message":"Ese registro ya pasó. Cree un cupo nuevo para otro día."}'::jsonb);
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
$function$;

notify pgrst, 'reload schema';
