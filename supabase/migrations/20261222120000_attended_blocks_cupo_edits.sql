-- An attended visit cannot be moved or cancelled.

create or replace function public.cancel_registration(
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
  v_hash text := md5('cancel_registration' || jsonb_build_object('registration_id', registration_id, 'version', version)::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_registration public.registrations;
  v_day public.service_days;
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  select * into v_registration from public.registrations where id = registration_id for update;
  if v_registration.id is null or v_registration.status <> 'active' then
    perform private.fail('{"code":"not_found","message":"No encontramos ese registro activo."}'::jsonb);
  end if;
  if v_registration.attended_at is not null then
    perform private.fail('{"code":"already_attended","message":"Esta visita ya fue atendida."}'::jsonb);
  end if;
  select * into v_day from public.service_days where id = v_registration.service_day_id;
  if v_registration.version <> version then
    perform private.fail(jsonb_build_object(
      'code', 'version_conflict',
      'message', 'El registro cambió en el servidor.',
      'service_date', v_day.service_date
    ));
  end if;
  update public.registrations
  set status = 'cancelled', version = cancel_registration.version + 1, updated_at = now()
  where id = registration_id;
  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id,
    before, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, v_registration.patient_id, 'registration.cancelled', 'registration', registration_id,
    jsonb_build_object('status', 'active', 'ticket_number', v_registration.ticket_number, 'service_date', v_day.service_date),
    jsonb_build_object('status', 'cancelled', 'ticket_number', v_registration.ticket_number),
    'admin_app', device_id, client_timestamp, idempotency_key
  );
  v_body := jsonb_build_object('registration_id', registration_id, 'status', 'cancelled');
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
  if v_registration.attended_at is not null then
    perform private.fail('{"code":"already_attended","message":"Esta visita ya fue atendida."}'::jsonb);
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

notify pgrst, 'reload schema';
