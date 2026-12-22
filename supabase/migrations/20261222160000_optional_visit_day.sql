-- Registration may save the chart with no visit day.
-- Staff later assign the first open cupo day from the patient file.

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

  if p_service_date is not null then
    v_day := private.lock_open_day(p_service_date);
  end if;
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

  if v_day.id is not null then
    v_registration_id := private.insert_active_registration(
      v_patient.id, v_day.id, p_source, p_actor, p_device, p_idempotency, p_client_timestamp
    );
    select ticket_number into v_ticket from public.registrations where id = v_registration_id;
  end if;

  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id,
    after, source, device_id, client_timestamp, idempotency_key
  ) values (
    case when p_actor is null then 'patient' else 'staff' end,
    p_actor,
    v_patient.id,
    'patient.registered',
    case when v_registration_id is null then 'patient' else 'registration' end,
    coalesce(v_registration_id, v_patient.id),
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
    'version', case when v_registration_id is null then null else 1 end
  );
  perform private.remember(p_idempotency, v_hash, v_body);
  return v_body || jsonb_build_object('secret_code', v_code);
end;
$$;

create or replace function public.assign_visit_day(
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
  v_day public.service_days;
  v_registration_id uuid;
  v_ticket integer;
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  v_hash := md5('assign_visit_day' || jsonb_build_object(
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

  perform private.complete_if_past(v_patient.id);
  perform set_config('mmi.enforce_online_cupo', 'off', true);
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
    jsonb_build_object('service_date', service_date, 'ticket_number', v_ticket, 'source', 'admin_app', 'assigned', true),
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
    if exists (select 1 from public.registrations where patient_id = v_patient.id) then
      perform private.fail('{"code":"visit_passed","message":"Ese registro ya pasó. Cree un cupo nuevo para otro día."}'::jsonb);
    end if;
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

revoke all on function public.assign_visit_day(uuid, date, uuid, uuid, timestamptz) from public;
grant execute on function public.assign_visit_day(uuid, date, uuid, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
