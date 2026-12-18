-- Function arguments and table columns share names. Qualify the columns so lookup,
-- day change, and cancel do not raise "column reference is ambiguous".

create or replace function public.lookup_registration(
  identifier_value text,
  identifier_complement text,
  secret_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_value text := private.normalize_value(identifier_value);
  v_complement text := private.normalize_complement(identifier_complement);
  v_patient public.patients;
  v_registration public.registrations;
  v_date date;
begin
  if not private.bump_attempts('lookup', v_value || '|' || v_complement) then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  select * into v_patient
  from public.patients as p
  where p.identifier_type = 'cedula'
    and p.identifier_value = v_value
    and p.identifier_complement = v_complement;

  if v_patient.id is null or not private.code_matches(v_patient.secret_code_hash, secret_code) then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  select * into v_registration
  from public.registrations
  where patient_id = v_patient.id and status = 'active';

  if v_registration.id is null then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  select service_date into v_date from public.service_days where id = v_registration.service_day_id;

  return jsonb_build_object(
    'patient_id', v_patient.id,
    'registration_id', v_registration.id,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'service_date', v_date,
    'ticket_number', v_registration.ticket_number,
    'version', v_registration.version
  );
end;
$$;

create or replace function public.change_registration_day(
  identifier_value text,
  identifier_complement text,
  secret_code text,
  service_date date,
  version integer,
  idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_lookup jsonb;
  v_hash text;
  v_existing jsonb;
  v_registration public.registrations;
  v_old_day public.service_days;
  v_new_day public.service_days;
  v_ticket integer;
  v_body jsonb;
begin
  v_lookup := public.lookup_registration(identifier_value, identifier_complement, secret_code);
  v_hash := md5('change_registration_day' || jsonb_build_object(
    'registration_id', v_lookup->>'registration_id',
    'service_date', service_date,
    'version', version
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_registration
  from public.registrations
  where id = (v_lookup->>'registration_id')::uuid
  for update;

  select * into v_old_day from public.service_days where id = v_registration.service_day_id;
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

  if v_new_day.id <> v_old_day.id then
    v_ticket := private.next_ticket(v_new_day.id, v_registration.id);
    update public.registrations
    set service_day_id = v_new_day.id,
        ticket_number = v_ticket,
        version = change_registration_day.version + 1,
        updated_at = now()
    where id = v_registration.id;
  else
    v_ticket := v_registration.ticket_number;
  end if;

  insert into public.audit_log (
    actor_type, patient_id, action, entity_type, entity_id, before, after, source, idempotency_key
  ) values (
    'patient',
    v_registration.patient_id,
    'registration.day_changed',
    'registration',
    v_registration.id,
    jsonb_build_object('service_date', v_old_day.service_date, 'ticket_number', v_registration.ticket_number),
    jsonb_build_object('service_date', service_date, 'ticket_number', v_ticket),
    'patient_web',
    idempotency_key
  );

  v_body := jsonb_build_object(
    'registration_id', v_registration.id,
    'service_date', service_date,
    'ticket_number', v_ticket,
    'version', case when v_new_day.id <> v_old_day.id then change_registration_day.version + 1 else change_registration_day.version end
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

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
