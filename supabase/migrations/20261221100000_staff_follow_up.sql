-- Staff may book one later cupo on the visit day. Today stays active.
-- The website still cannot take a second place.

drop index if exists public.registrations_one_active_per_patient;

create unique index registrations_one_active_per_patient_day
  on public.registrations (patient_id, service_day_id)
  where status = 'active';

create or replace function private.complete_leftover_past(p_patient uuid)
returns void
language plpgsql
as $$
begin
  if exists (
    select 1
    from public.registrations r
    join public.service_days d on d.id = r.service_day_id
    where r.patient_id = p_patient
      and r.status = 'active'
      and d.service_date >= private.today_la_paz()
  ) then
    update public.registrations r
    set status = 'completed', version = r.version + 1, updated_at = now()
    from public.service_days d
    where r.service_day_id = d.id
      and r.patient_id = p_patient
      and r.status = 'active'
      and d.service_date < private.today_la_paz();
  end if;
end;
$$;

create or replace function private.active_visit_kind(p_patient uuid)
returns text
language plpgsql
stable
as $$
begin
  if exists (
    select 1
    from public.registrations r
    join public.service_days d on d.id = r.service_day_id
    where r.patient_id = p_patient
      and r.status = 'active'
      and d.service_date >= private.today_la_paz()
  ) then
    return 'upcoming';
  end if;
  if exists (
    select 1
    from public.registrations r
    join public.service_days d on d.id = r.service_day_id
    where r.patient_id = p_patient
      and r.status = 'active'
      and d.service_date < private.today_la_paz()
  ) then
    return 'past';
  end if;
  return null;
end;
$$;

create or replace function private.complete_if_past(p_patient uuid)
returns void
language plpgsql
as $$
begin
  perform private.complete_leftover_past(p_patient);
  if private.active_visit_kind(p_patient) = 'upcoming' then
    perform private.fail('{"code":"already_registered","message":"Esta persona ya tiene un registro activo."}'::jsonb);
  end if;
  if private.active_visit_kind(p_patient) = 'past' then
    update public.registrations r
    set status = 'completed', version = r.version + 1, updated_at = now()
    from public.service_days d
    where r.service_day_id = d.id
      and r.patient_id = p_patient
      and r.status = 'active'
      and d.service_date < private.today_la_paz();
  end if;
end;
$$;

create or replace function private.current_registration(p_patient uuid)
returns public.registrations
language plpgsql
stable
as $$
declare
  v_row public.registrations;
begin
  select r.* into v_row
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient
    and r.status = 'active'
    and d.service_date = private.today_la_paz()
  limit 1;
  if v_row.id is not null then
    return v_row;
  end if;

  select r.* into v_row
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient
    and r.status = 'active'
    and d.service_date > private.today_la_paz()
  order by d.service_date
  limit 1;
  if v_row.id is not null then
    return v_row;
  end if;

  select r.* into v_row
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient
    and r.status = 'active'
    and d.service_date < private.today_la_paz()
  order by d.service_date desc
  limit 1;
  return v_row;
end;
$$;

create or replace function private.next_registration(p_patient uuid)
returns public.registrations
language plpgsql
stable
as $$
declare
  v_today public.registrations;
  v_row public.registrations;
begin
  select r.* into v_today
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient
    and r.status = 'active'
    and d.service_date = private.today_la_paz()
  limit 1;
  if v_today.id is null then
    return v_row;
  end if;

  select r.* into v_row
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient
    and r.status = 'active'
    and d.service_date > private.today_la_paz()
  order by d.service_date
  limit 1;
  return v_row;
end;
$$;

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
    'next_registration_id', v_next.id,
    'next_service_date', v_next_date,
    'next_version', v_next.version
  );
end;
$$;

create or replace function public.identify_patient(
  identifier_value text,
  identifier_complement text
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
  v_kind text;
begin
  if v_value = '' then
    perform private.fail('{"code":"invalid","message":"Escriba su cédula de identidad."}'::jsonb);
  end if;
  if not private.bump_attempts('identify', v_value || '|' || v_complement) then
    perform private.fail('{"code":"rate_limited","message":"Demasiados intentos. Espere un momento e intente de nuevo."}'::jsonb);
  end if;

  select * into v_patient
  from public.patients as p
  where p.identifier_type = 'cedula'
    and p.identifier_value = v_value
    and p.identifier_complement = v_complement;

  if v_patient.id is null then
    return jsonb_build_object('status', 'unknown');
  end if;

  perform private.complete_leftover_past(v_patient.id);
  v_kind := private.active_visit_kind(v_patient.id);

  return jsonb_build_object(
    'status', case when v_kind = 'upcoming' then 'upcoming' else 'returning' end,
    'patient_id', v_patient.id,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'identifier_value', v_patient.identifier_value,
    'identifier_complement', v_patient.identifier_complement,
    'email', v_patient.email,
    'chart', private.chart_json(v_patient)
  ) || private.visit_fields(v_patient.id);
end;
$$;

create or replace function public.identify_patient_by_name(
  given_names text,
  first_surname text,
  second_surname text,
  birth_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_given text := btrim(coalesce(given_names, ''));
  v_first text := btrim(coalesce(first_surname, ''));
  v_second text := nullif(btrim(coalesce(second_surname, '')), '');
  v_ids uuid[];
  v_patient public.patients;
  v_kind text;
begin
  if v_given = '' or v_first = '' or birth_date is null then
    perform private.fail('{"code":"invalid","message":"Escriba el nombre completo y la fecha de nacimiento."}'::jsonb);
  end if;
  if not private.bump_attempts(
    'identify_name',
    private.normalize_person_name(v_given) || '|' || private.normalize_person_name(v_first) || '|' || birth_date::text
  ) then
    perform private.fail('{"code":"ambiguous","message":"No pudimos identificar un registro. Pida ayuda en el hospital."}'::jsonb);
  end if;

  v_ids := private.match_none_ids(v_given, v_first, v_second, birth_date);
  if cardinality(v_ids) <> 1 then
    perform private.fail('{"code":"ambiguous","message":"No pudimos identificar un registro. Pida ayuda en el hospital."}'::jsonb);
  end if;

  select * into v_patient from public.patients where id = v_ids[1];
  perform private.complete_leftover_past(v_patient.id);
  v_kind := private.active_visit_kind(v_patient.id);

  return jsonb_build_object(
    'status', case when v_kind = 'upcoming' then 'upcoming' else 'returning' end,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'birth_date', v_patient.birth_date
  ) || private.visit_fields(v_patient.id);
end;
$$;

create or replace function public.find_registration(
  identifier_value text,
  identifier_complement text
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
  v_kind text;
begin
  if not private.bump_attempts('find', v_value || '|' || v_complement) then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  select * into v_patient
  from public.patients as p
  where p.identifier_type = 'cedula'
    and p.identifier_value = v_value
    and p.identifier_complement = v_complement;

  if v_patient.id is null then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  perform private.complete_leftover_past(v_patient.id);
  v_kind := private.active_visit_kind(v_patient.id);
  if v_kind is distinct from 'upcoming' then
    perform private.fail('{"code":"visit_passed","message":"Ese registro ya pasó. Cree un cupo nuevo para otro día."}'::jsonb);
  end if;

  return jsonb_build_object(
    'patient_id', v_patient.id,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'identifier_value', v_patient.identifier_value,
    'identifier_complement', v_patient.identifier_complement,
    'email', v_patient.email,
    'chart', private.chart_json(v_patient)
  ) || private.visit_fields(v_patient.id);
end;
$$;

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
  v_current public.registrations;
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

  perform private.complete_leftover_past(v_patient.id);
  v_current := private.current_registration(v_patient.id);
  if v_current.id is null then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  return jsonb_build_object(
    'patient_id', v_patient.id,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'identifier_value', v_patient.identifier_value,
    'identifier_complement', v_patient.identifier_complement,
    'email', v_patient.email,
    'chart', private.chart_json(v_patient)
  ) || private.visit_fields(v_patient.id);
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
  v_patient uuid;
  v_registration public.registrations;
  v_next public.registrations;
  v_old_day public.service_days;
  v_new_day public.service_days;
  v_ticket integer;
  v_body jsonb;
begin
  v_lookup := public.lookup_registration(identifier_value, identifier_complement, secret_code);
  v_patient := (v_lookup->>'patient_id')::uuid;
  v_next := private.next_registration(v_patient);
  if v_next.id is not null then
    v_registration := v_next;
  else
    select * into v_registration from public.registrations where id = (v_lookup->>'registration_id')::uuid;
  end if;

  v_hash := md5('change_registration_day' || jsonb_build_object(
    'registration_id', v_registration.id,
    'service_date', service_date,
    'version', version
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_registration
  from public.registrations
  where id = v_registration.id
  for update;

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

create or replace function public.book_follow_up(
  patient_id uuid,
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
  v_hash text;
  v_existing jsonb;
  v_patient public.patients;
  v_today public.registrations;
  v_next public.registrations;
  v_day public.service_days;
  v_registration_id uuid;
  v_ticket integer;
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  v_hash := md5('book_follow_up' || jsonb_build_object(
    'patient_id', patient_id,
    'service_date', service_date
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
    jsonb_build_object('service_date', service_date, 'ticket_number', v_ticket, 'source', 'admin_app', 'follow_up', true),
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
    'version', 1
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

revoke all on function public.book_follow_up(uuid, date, uuid, uuid, timestamptz) from public;
grant execute on function public.book_follow_up(uuid, date, uuid, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
