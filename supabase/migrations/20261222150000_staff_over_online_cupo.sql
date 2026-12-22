-- Cupo is the public self-register limit. Staff may register and move past it.
-- Follow-up no longer raises capacity to make room.

create or replace function private.lock_open_day(p_service_date date)
returns public.service_days
language plpgsql
as $$
declare
  v_day public.service_days;
begin
  v_day := private.lock_day(p_service_date);
  if v_day.id is null then
    perform private.fail('{"code":"day_missing","message":"Ese día no está disponible."}'::jsonb);
  end if;
  if v_day.status <> 'open' then
    perform private.fail('{"code":"day_closed","message":"Este día está cerrado."}'::jsonb);
  end if;
  if coalesce(current_setting('mmi.enforce_online_cupo', true), 'on') <> 'off'
    and private.active_count(v_day.id) >= v_day.capacity then
    perform private.fail('{"code":"day_full","message":"Este día ya no tiene lugares."}'::jsonb);
  end if;
  return v_day;
end;
$$;

create or replace function public.register_patient(
  given_names text,
  first_surname text,
  second_surname text,
  identifier_value text,
  identifier_complement text,
  email text,
  birth_date date,
  has_disability boolean,
  disability_detail text,
  address text,
  occupation text,
  has_glasses boolean,
  gender text,
  phone_primary text,
  phone_secondary text,
  has_allergies boolean,
  allergy_detail text,
  main_problems text[],
  history text[],
  history_other text,
  service_date date,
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
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();
  perform set_config('mmi.enforce_online_cupo', 'off', true);
  return private.create_registration(
    'admin_app', uid, device_id, client_timestamp, idempotency_key,
    given_names, first_surname, second_surname,
    identifier_value, identifier_complement, email, service_date,
    private.normalize_intake(
      birth_date, has_disability, disability_detail, address, occupation,
      has_glasses, gender, phone_primary, phone_secondary,
      has_allergies, allergy_detail, main_problems, history, history_other
    )
  );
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

  perform set_config('mmi.enforce_online_cupo', 'off', true);
  v_new_day := private.lock_open_day(service_date);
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

create or replace function private.ensure_staff_visit_day(p_service_date date, p_uid uuid)
returns public.service_days
language plpgsql
as $$
declare
  v_day public.service_days;
begin
  v_day := private.lock_day(p_service_date);
  if v_day.id is null then
    insert into public.service_days (service_date, capacity, status, created_by)
    values (p_service_date, 1, 'closed', p_uid)
    on conflict (service_date) do nothing;
    v_day := private.lock_day(p_service_date);
  end if;
  return v_day;
end;
$$;

create or replace function public.set_capacity(
  service_date date,
  capacity integer,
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
  uid uuid := private.assert_staff('capacity.manage');
  v_hash text := md5('set_capacity' || jsonb_build_object('service_date', service_date, 'capacity', capacity)::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_day public.service_days;
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  v_day := private.lock_day(service_date);
  if v_day.id is null then
    perform private.fail('{"code":"day_missing","message":"Ese día no está disponible."}'::jsonb);
  end if;
  if capacity < 1 then
    perform private.fail('{"code":"invalid","message":"La capacidad debe ser al menos 1."}'::jsonb);
  end if;
  update public.service_days set capacity = set_capacity.capacity, updated_at = now() where id = v_day.id;
  insert into public.audit_log (
    actor_type, actor_user_id, action, entity_type, entity_id, before, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, 'service_day.capacity_changed', 'service_day', v_day.id,
    jsonb_build_object('capacity', v_day.capacity),
    jsonb_build_object('capacity', capacity),
    'admin_app', device_id, client_timestamp, idempotency_key
  );
  v_body := jsonb_build_object('service_date', service_date, 'capacity', capacity);
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

notify pgrst, 'reload schema';
