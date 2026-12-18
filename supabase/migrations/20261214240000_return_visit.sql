-- Returning visits: complete a past cupo, book a later one, and allow
-- a person with no cédula. The public form does not overwrite a chart.

alter table public.registrations drop constraint if exists registrations_status_check;
alter table public.registrations
  add constraint registrations_status_check check (status in ('active', 'cancelled', 'completed'));

alter table public.patients drop constraint if exists patients_identifier_type_check;
alter table public.patients
  add constraint patients_identifier_type_check check (identifier_type in ('cedula', 'none'));

create or replace function private.normalize_person_name(p_value text)
returns text
language sql
immutable
as $$
  select lower(btrim(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g')));
$$;

create or replace function private.chart_json(p public.patients)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'birth_date', p.birth_date,
    'has_disability', p.has_disability,
    'disability_detail', p.disability_detail,
    'address', p.address,
    'occupation', p.occupation,
    'has_glasses', p.has_glasses,
    'gender', p.gender,
    'phone_primary', p.phone_primary,
    'phone_secondary', p.phone_secondary,
    'has_allergies', p.has_allergies,
    'allergy_detail', p.allergy_detail,
    'problem_poor_vision_far', p.problem_poor_vision_far,
    'problem_poor_vision_near', p.problem_poor_vision_near,
    'problem_blindness', p.problem_blindness,
    'problem_pain', p.problem_pain,
    'history_eye_surgery', p.history_eye_surgery,
    'history_eye_injury', p.history_eye_injury,
    'history_cataracts', p.history_cataracts,
    'history_glaucoma', p.history_glaucoma,
    'history_diabetes', p.history_diabetes,
    'history_high_blood_pressure', p.history_high_blood_pressure,
    'history_other', p.history_other
  );
$$;

create or replace function private.match_none_ids(
  p_given_names text,
  p_first_surname text,
  p_second_surname text,
  p_birth_date date
)
returns uuid[]
language sql
stable
as $$
  select coalesce(array_agg(p.id), '{}'::uuid[])
  from public.patients p
  where p.identifier_type = 'none'
    and p.birth_date = p_birth_date
    and private.normalize_person_name(p.given_names) = private.normalize_person_name(p_given_names)
    and private.normalize_person_name(p.first_surname) = private.normalize_person_name(p_first_surname)
    and private.normalize_person_name(coalesce(p.second_surname, '')) = private.normalize_person_name(coalesce(p_second_surname, ''));
$$;

create or replace function private.active_visit_kind(p_patient uuid)
returns text
language plpgsql
stable
as $$
declare
  v_date date;
begin
  select d.service_date into v_date
  from public.registrations r
  join public.service_days d on d.id = r.service_day_id
  where r.patient_id = p_patient and r.status = 'active';
  if v_date is null then
    return null;
  end if;
  if v_date >= private.today_la_paz() then
    return 'upcoming';
  end if;
  return 'past';
end;
$$;

create or replace function private.complete_if_past(p_patient uuid)
returns void
language plpgsql
as $$
begin
  if private.active_visit_kind(p_patient) = 'upcoming' then
    perform private.fail('{"code":"already_registered","message":"Esta persona ya tiene un registro activo."}'::jsonb);
  end if;
  if private.active_visit_kind(p_patient) = 'past' then
    update public.registrations
    set status = 'completed', version = version + 1, updated_at = now()
    where patient_id = p_patient and status = 'active';
  end if;
end;
$$;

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
  if private.active_count(v_day.id) >= v_day.capacity then
    perform private.fail('{"code":"day_full","message":"Este día ya no tiene lugares."}'::jsonb);
  end if;
  return v_day;
end;
$$;

create or replace function private.insert_active_registration(
  p_patient uuid,
  p_day uuid,
  p_source text,
  p_actor uuid,
  p_device uuid,
  p_idempotency uuid,
  p_client_timestamp timestamptz
)
returns uuid
language plpgsql
as $$
declare
  v_registration_id uuid := gen_random_uuid();
  v_ticket integer;
begin
  insert into public.registrations (
    id, patient_id, service_day_id, status, source,
    registered_by_user_id, device_id, idempotency_key, client_created_at
  ) values (
    v_registration_id, p_patient, p_day, 'active', p_source,
    p_actor, p_device, p_idempotency, p_client_timestamp
  );
  v_ticket := private.next_ticket(p_day, v_registration_id);
  update public.registrations
  set ticket_number = v_ticket
  where id = v_registration_id;
  return v_registration_id;
end;
$$;

create or replace function private.create_registration(
  p_source text,
  p_actor uuid,
  p_device uuid,
  p_client_timestamp timestamptz,
  p_idempotency uuid,
  p_given_names text,
  p_first_surname text,
  p_second_surname text,
  p_identifier_value text,
  p_identifier_complement text,
  p_email text,
  p_service_date date,
  p_intake jsonb
)
returns jsonb
language plpgsql
as $$
declare
  v_hash text;
  v_existing jsonb;
  v_day public.service_days;
  v_patient public.patients;
  v_registration_id uuid;
  v_ticket integer;
  v_code text;
  v_value text := private.normalize_value(p_identifier_value);
  v_complement text := private.normalize_complement(p_identifier_complement);
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_second text := nullif(btrim(coalesce(p_second_surname, '')), '');
  v_given text := btrim(coalesce(p_given_names, ''));
  v_first text := btrim(coalesce(p_first_surname, ''));
  v_none boolean := v_value = '';
  v_ids uuid[];
  v_body jsonb;
begin
  if p_intake is null then
    perform private.fail('{"code":"invalid","message":"Falta la ficha de pre-registro."}'::jsonb);
  end if;
  if v_given = '' or v_first = '' then
    perform private.fail('{"code":"invalid","message":"Complete el nombre y el apellido."}'::jsonb);
  end if;
  if not v_none and v_value = '' then
    perform private.fail('{"code":"invalid","message":"Complete el nombre, el apellido y la cédula."}'::jsonb);
  end if;
  if v_none then
    v_complement := '';
  end if;

  v_hash := md5('create_registration' || jsonb_build_object(
    'source', p_source,
    'identifier_value', v_value,
    'identifier_complement', v_complement,
    'service_date', p_service_date,
    'given_names', v_given,
    'first_surname', v_first,
    'second_surname', coalesce(v_second, ''),
    'email', coalesce(v_email, ''),
    'intake', p_intake
  )::text);

  v_existing := private.stored_result(p_idempotency, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  if v_none then
    v_ids := private.match_none_ids(v_given, v_first, v_second, (p_intake->>'birth_date')::date);
    if cardinality(v_ids) > 1 then
      perform private.fail('{"code":"ambiguous","message":"No pudimos identificar un registro. Pida ayuda en el hospital."}'::jsonb);
    end if;
    if cardinality(v_ids) = 1 then
      select * into v_patient from public.patients where id = v_ids[1] for update;
    end if;
  else
    select * into v_patient
    from public.patients
    where identifier_type = 'cedula'
      and identifier_value = v_value
      and identifier_complement = v_complement
    for update;
  end if;

  if v_patient.id is not null then
    if p_source = 'patient_web' then
      perform private.fail('{"code":"already_exists","message":"Ya tiene un registro. Vuelva al paso de la cédula."}'::jsonb);
    end if;
    perform private.complete_if_past(v_patient.id);
  end if;

  v_day := private.lock_open_day(p_service_date);
  v_code := private.generate_secret_code();

  if v_patient.id is null then
    insert into public.patients (
      given_names, first_surname, second_surname, identifier_type,
      identifier_value, identifier_complement, email, secret_code_hash,
      birth_date, has_disability, disability_detail, address, occupation,
      has_glasses, gender, phone_primary, phone_secondary,
      has_allergies, allergy_detail,
      problem_poor_vision_far, problem_poor_vision_near, problem_blindness, problem_pain,
      history_eye_surgery, history_eye_injury, history_cataracts, history_glaucoma,
      history_diabetes, history_high_blood_pressure, history_other
    ) values (
      v_given, v_first, v_second,
      case when v_none then 'none' else 'cedula' end,
      case when v_none then gen_random_uuid()::text else v_value end,
      v_complement, v_email, private.hash_code(v_code),
      (p_intake->>'birth_date')::date,
      (p_intake->>'has_disability')::boolean,
      p_intake->>'disability_detail',
      p_intake->>'address',
      p_intake->>'occupation',
      (p_intake->>'has_glasses')::boolean,
      p_intake->>'gender',
      p_intake->>'phone_primary',
      coalesce(p_intake->>'phone_secondary', ''),
      (p_intake->>'has_allergies')::boolean,
      p_intake->>'allergy_detail',
      (p_intake->>'problem_poor_vision_far')::boolean,
      (p_intake->>'problem_poor_vision_near')::boolean,
      (p_intake->>'problem_blindness')::boolean,
      (p_intake->>'problem_pain')::boolean,
      (p_intake->>'history_eye_surgery')::boolean,
      (p_intake->>'history_eye_injury')::boolean,
      (p_intake->>'history_cataracts')::boolean,
      (p_intake->>'history_glaucoma')::boolean,
      (p_intake->>'history_diabetes')::boolean,
      (p_intake->>'history_high_blood_pressure')::boolean,
      coalesce(p_intake->>'history_other', '')
    ) returning * into v_patient;
  else
    update public.patients
    set given_names = v_given,
        first_surname = v_first,
        second_surname = v_second,
        email = coalesce(v_email, email),
        secret_code_hash = private.hash_code(v_code),
        secret_code_updated_at = now(),
        updated_at = now(),
        birth_date = (p_intake->>'birth_date')::date,
        has_disability = (p_intake->>'has_disability')::boolean,
        disability_detail = p_intake->>'disability_detail',
        address = p_intake->>'address',
        occupation = p_intake->>'occupation',
        has_glasses = (p_intake->>'has_glasses')::boolean,
        gender = p_intake->>'gender',
        phone_primary = p_intake->>'phone_primary',
        phone_secondary = coalesce(p_intake->>'phone_secondary', ''),
        has_allergies = (p_intake->>'has_allergies')::boolean,
        allergy_detail = p_intake->>'allergy_detail',
        problem_poor_vision_far = (p_intake->>'problem_poor_vision_far')::boolean,
        problem_poor_vision_near = (p_intake->>'problem_poor_vision_near')::boolean,
        problem_blindness = (p_intake->>'problem_blindness')::boolean,
        problem_pain = (p_intake->>'problem_pain')::boolean,
        history_eye_surgery = (p_intake->>'history_eye_surgery')::boolean,
        history_eye_injury = (p_intake->>'history_eye_injury')::boolean,
        history_cataracts = (p_intake->>'history_cataracts')::boolean,
        history_glaucoma = (p_intake->>'history_glaucoma')::boolean,
        history_diabetes = (p_intake->>'history_diabetes')::boolean,
        history_high_blood_pressure = (p_intake->>'history_high_blood_pressure')::boolean,
        history_other = coalesce(p_intake->>'history_other', '')
    where id = v_patient.id
    returning * into v_patient;
  end if;

  v_registration_id := private.insert_active_registration(
    v_patient.id, v_day.id, p_source, p_actor, p_device, p_idempotency, p_client_timestamp
  );
  select ticket_number into v_ticket from public.registrations where id = v_registration_id;

  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id,
    after, source, device_id, client_timestamp, idempotency_key
  ) values (
    case when p_actor is null then 'patient' else 'staff' end,
    p_actor,
    v_patient.id,
    'patient.registered',
    'registration',
    v_registration_id,
    jsonb_build_object(
      'service_date', p_service_date,
      'ticket_number', v_ticket,
      'source', p_source,
      'intake', p_intake
    ),
    p_source,
    p_device,
    p_client_timestamp,
    p_idempotency
  );

  v_body := jsonb_build_object(
    'patient_id', v_patient.id,
    'registration_id', v_registration_id,
    'service_date', p_service_date,
    'ticket_number', v_ticket,
    'version', 1
  );
  perform private.remember(p_idempotency, v_hash, v_body);
  return v_body || jsonb_build_object('secret_code', v_code);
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
  v_registration public.registrations;
  v_date date;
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

  v_kind := private.active_visit_kind(v_patient.id);
  select * into v_registration
  from public.registrations
  where patient_id = v_patient.id and status = 'active';
  if v_registration.id is not null then
    select service_date into v_date from public.service_days where id = v_registration.service_day_id;
  end if;

  return jsonb_build_object(
    'status', case when v_kind = 'upcoming' then 'upcoming' else 'returning' end,
    'patient_id', v_patient.id,
    'registration_id', v_registration.id,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'identifier_value', v_patient.identifier_value,
    'identifier_complement', v_patient.identifier_complement,
    'email', v_patient.email,
    'service_date', v_date,
    'version', v_registration.version,
    'chart', private.chart_json(v_patient)
  );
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
  v_date date;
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
  v_kind := private.active_visit_kind(v_patient.id);
  if v_kind = 'upcoming' then
    select d.service_date into v_date
    from public.registrations r
    join public.service_days d on d.id = r.service_day_id
    where r.patient_id = v_patient.id and r.status = 'active';
  end if;

  return jsonb_build_object(
    'status', case when v_kind = 'upcoming' then 'upcoming' else 'returning' end,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'birth_date', v_patient.birth_date,
    'service_date', v_date
  );
end;
$$;

create or replace function public.book_return_visit(
  identifier_value text,
  identifier_complement text,
  given_names text,
  first_surname text,
  second_surname text,
  birth_date date,
  service_date date,
  idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_value text := private.normalize_value(identifier_value);
  v_complement text := private.normalize_complement(identifier_complement);
  v_given text := btrim(coalesce(given_names, ''));
  v_first text := btrim(coalesce(first_surname, ''));
  v_second text := nullif(btrim(coalesce(second_surname, '')), '');
  v_ids uuid[];
  v_patient public.patients;
  v_hash text;
  v_existing jsonb;
  v_day public.service_days;
  v_registration_id uuid;
  v_ticket integer;
  v_code text;
  v_body jsonb;
begin
  if v_value <> '' then
    if not private.bump_attempts('book', v_value || '|' || v_complement) then
      perform private.fail('{"code":"rate_limited","message":"Demasiados intentos. Espere un momento e intente de nuevo."}'::jsonb);
    end if;
    select * into v_patient
    from public.patients
    where identifier_type = 'cedula'
      and identifier_value = v_value
      and identifier_complement = v_complement
    for update;
    if v_patient.id is null then
      perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
    end if;
  else
    if v_given = '' or v_first = '' or birth_date is null then
      perform private.fail('{"code":"invalid","message":"Escriba el nombre completo y la fecha de nacimiento."}'::jsonb);
    end if;
    if not private.bump_attempts(
      'book_name',
      private.normalize_person_name(v_given) || '|' || private.normalize_person_name(v_first) || '|' || birth_date::text
    ) then
      perform private.fail('{"code":"ambiguous","message":"No pudimos identificar un registro. Pida ayuda en el hospital."}'::jsonb);
    end if;
    v_ids := private.match_none_ids(v_given, v_first, v_second, birth_date);
    if cardinality(v_ids) <> 1 then
      perform private.fail('{"code":"ambiguous","message":"No pudimos identificar un registro. Pida ayuda en el hospital."}'::jsonb);
    end if;
    select * into v_patient from public.patients where id = v_ids[1] for update;
  end if;

  v_hash := md5('book_return_visit' || jsonb_build_object(
    'patient_id', v_patient.id,
    'service_date', service_date
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  perform private.complete_if_past(v_patient.id);
  v_day := private.lock_open_day(service_date);
  v_code := private.generate_secret_code();
  update public.patients
  set secret_code_hash = private.hash_code(v_code),
      secret_code_updated_at = now(),
      updated_at = now()
  where id = v_patient.id;

  v_registration_id := private.insert_active_registration(
    v_patient.id, v_day.id, 'patient_web', null, null, idempotency_key, null
  );
  select ticket_number into v_ticket from public.registrations where id = v_registration_id;

  insert into public.audit_log (
    actor_type, patient_id, action, entity_type, entity_id, after, source, idempotency_key
  ) values (
    'patient',
    v_patient.id,
    'patient.registered',
    'registration',
    v_registration_id,
    jsonb_build_object('service_date', service_date, 'ticket_number', v_ticket, 'source', 'patient_web'),
    'patient_web',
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
  return v_body || jsonb_build_object('secret_code', v_code);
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
  v_registration public.registrations;
  v_date date;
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

  v_kind := private.active_visit_kind(v_patient.id);
  if v_kind is distinct from 'upcoming' then
    perform private.fail('{"code":"visit_passed","message":"Ese registro ya pasó. Cree un cupo nuevo para otro día."}'::jsonb);
  end if;

  select * into v_registration
  from public.registrations
  where patient_id = v_patient.id and status = 'active';
  select service_date into v_date from public.service_days where id = v_registration.service_day_id;

  return jsonb_build_object(
    'patient_id', v_patient.id,
    'registration_id', v_registration.id,
    'given_names', v_patient.given_names,
    'first_surname', v_patient.first_surname,
    'second_surname', v_patient.second_surname,
    'identifier_value', v_patient.identifier_value,
    'identifier_complement', v_patient.identifier_complement,
    'email', v_patient.email,
    'service_date', v_date,
    'version', v_registration.version,
    'chart', private.chart_json(v_patient)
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
    'source', r.source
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

create or replace function public.register_self(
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
  idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions, pg_temp
as $$
declare
  v_value text := private.normalize_value(identifier_value);
  v_key text := v_value;
begin
  if v_key = '' then
    v_key := private.normalize_person_name(given_names) || '|' || private.normalize_person_name(first_surname) || '|' || coalesce(birth_date::text, '');
  end if;
  if not private.bump_attempts('register', v_key) then
    perform private.fail('{"code":"rate_limited","message":"Demasiados intentos. Espere un momento e intente de nuevo."}'::jsonb);
  end if;
  return private.create_registration(
    'patient_web', null, null, null, idempotency_key,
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

revoke all on function public.identify_patient(text, text) from public;
revoke all on function public.identify_patient_by_name(text, text, text, date) from public;
revoke all on function public.book_return_visit(text, text, text, text, text, date, date, uuid) from public;
grant execute on function public.identify_patient(text, text) to anon, authenticated;
grant execute on function public.identify_patient_by_name(text, text, text, date) to anon, authenticated;
grant execute on function public.book_return_visit(text, text, text, text, text, date, date, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
