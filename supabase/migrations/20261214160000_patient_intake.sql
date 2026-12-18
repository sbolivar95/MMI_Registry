-- Patient pre-registration from the ophthalmic chart, through "Have you had".
-- Exam measurements and the surgical report are not stored.

do $$
begin
  if exists (select 1 from public.patients) then
    raise exception 'patient intake migration expects an empty patients table';
  end if;
end $$;

alter table public.patients
  add column birth_date date not null,
  add column has_disability boolean not null,
  add column disability_detail text not null default '',
  add column address text not null,
  add column occupation text not null,
  add column has_glasses boolean not null,
  add column gender text not null,
  add column phone_primary text not null,
  add column phone_secondary text not null default '',
  add column has_allergies boolean not null,
  add column allergy_detail text not null default '',
  add column problem_poor_vision_far boolean not null,
  add column problem_poor_vision_near boolean not null,
  add column problem_blindness boolean not null,
  add column problem_pain boolean not null,
  add column history_eye_surgery boolean not null,
  add column history_eye_injury boolean not null,
  add column history_cataracts boolean not null,
  add column history_glaucoma boolean not null,
  add column history_diabetes boolean not null,
  add column history_high_blood_pressure boolean not null,
  add column history_other text not null default '',
  add constraint patients_gender_check check (gender in ('M', 'F')),
  add constraint patients_disability_detail_check check ((not has_disability) or disability_detail <> ''),
  add constraint patients_allergy_detail_check check ((not has_allergies) or allergy_detail <> ''),
  add constraint patients_problem_check check (
    problem_poor_vision_far or problem_poor_vision_near or problem_blindness or problem_pain
  ),
  add constraint patients_birth_date_check check (birth_date >= date '1900-01-01'),
  add constraint patients_address_check check (address <> ''),
  add constraint patients_occupation_check check (occupation <> ''),
  add constraint patients_phone_check check (phone_primary <> '');

drop function public.register_self(text, text, text, text, text, text, date, uuid);
drop function public.register_patient(text, text, text, text, text, text, date, uuid, uuid, timestamptz);
drop function private.create_registration(text, uuid, uuid, timestamptz, uuid, text, text, text, text, text, text, date);

create or replace function private.normalize_intake(
  p_birth_date date,
  p_has_disability boolean,
  p_disability_detail text,
  p_address text,
  p_occupation text,
  p_has_glasses boolean,
  p_gender text,
  p_phone_primary text,
  p_phone_secondary text,
  p_has_allergies boolean,
  p_allergy_detail text,
  p_main_problems text[],
  p_history text[],
  p_history_other text
)
returns jsonb
language plpgsql
as $$
declare
  v_disability text := btrim(coalesce(p_disability_detail, ''));
  v_allergy text := btrim(coalesce(p_allergy_detail, ''));
  v_other text := btrim(coalesce(p_history_other, ''));
  v_address text := btrim(coalesce(p_address, ''));
  v_occupation text := btrim(coalesce(p_occupation, ''));
  v_phone text := btrim(coalesce(p_phone_primary, ''));
  v_phone2 text := btrim(coalesce(p_phone_secondary, ''));
  v_gender text := upper(btrim(coalesce(p_gender, '')));
  v_problems text[] := coalesce(p_main_problems, '{}'::text[]);
  v_history text[] := coalesce(p_history, '{}'::text[]);
  v_allowed_problems text[] := array['poor_vision_far', 'poor_vision_near', 'blindness', 'pain'];
  v_allowed_history text[] := array[
    'eye_surgery', 'eye_injury', 'cataracts', 'glaucoma', 'diabetes', 'high_blood_pressure'
  ];
begin
  if p_birth_date is null
     or p_birth_date > private.today_la_paz()
     or p_birth_date < date '1900-01-01' then
    perform private.fail('{"code":"invalid","message":"Revise la fecha de nacimiento."}'::jsonb);
  end if;
  if v_gender not in ('M', 'F') then
    perform private.fail('{"code":"invalid","message":"Indique si es masculino o femenino."}'::jsonb);
  end if;
  if p_has_disability is null or p_has_glasses is null or p_has_allergies is null then
    perform private.fail('{"code":"invalid","message":"Complete las preguntas de sí o no."}'::jsonb);
  end if;
  if v_address = '' then
    perform private.fail('{"code":"invalid","message":"Escriba la dirección."}'::jsonb);
  end if;
  if char_length(v_address) > 240 then
    perform private.fail('{"code":"invalid","message":"La dirección es demasiado larga."}'::jsonb);
  end if;
  if v_occupation = '' then
    perform private.fail('{"code":"invalid","message":"Escriba la ocupación."}'::jsonb);
  end if;
  if char_length(v_occupation) > 120 then
    perform private.fail('{"code":"invalid","message":"La ocupación es demasiado larga."}'::jsonb);
  end if;
  if v_phone = '' then
    perform private.fail('{"code":"invalid","message":"Escriba un número de celular."}'::jsonb);
  end if;
  if char_length(v_phone) > 40 or char_length(v_phone2) > 40 then
    perform private.fail('{"code":"invalid","message":"El celular es demasiado largo."}'::jsonb);
  end if;
  if p_has_disability and v_disability = '' then
    perform private.fail('{"code":"invalid","message":"Escriba cuál discapacidad."}'::jsonb);
  end if;
  if not p_has_disability then
    v_disability := '';
  end if;
  if p_has_allergies and v_allergy = '' then
    perform private.fail('{"code":"invalid","message":"Escriba cuáles alergias."}'::jsonb);
  end if;
  if not p_has_allergies then
    v_allergy := '';
  end if;
  if char_length(v_disability) > 240 or char_length(v_allergy) > 240 or char_length(v_other) > 240 then
    perform private.fail('{"code":"invalid","message":"Ese texto es demasiado largo."}'::jsonb);
  end if;
  if exists (
    select 1 from unnest(v_problems) as item
    where item is null or item <> all (v_allowed_problems)
  ) then
    perform private.fail('{"code":"invalid","message":"Revise el problema principal."}'::jsonb);
  end if;
  if not exists (
    select 1 from unnest(v_problems) as item
    where item = any (v_allowed_problems)
  ) then
    perform private.fail('{"code":"invalid","message":"Marque al menos un problema principal."}'::jsonb);
  end if;
  if exists (
    select 1 from unnest(v_history) as item
    where item is null or item <> all (v_allowed_history)
  ) then
    perform private.fail('{"code":"invalid","message":"Revise los antecedentes."}'::jsonb);
  end if;

  return jsonb_build_object(
    'birth_date', p_birth_date,
    'has_disability', p_has_disability,
    'disability_detail', v_disability,
    'address', v_address,
    'occupation', v_occupation,
    'has_glasses', p_has_glasses,
    'gender', v_gender,
    'phone_primary', v_phone,
    'phone_secondary', v_phone2,
    'has_allergies', p_has_allergies,
    'allergy_detail', v_allergy,
    'problem_poor_vision_far', 'poor_vision_far' = any (v_problems),
    'problem_poor_vision_near', 'poor_vision_near' = any (v_problems),
    'problem_blindness', 'blindness' = any (v_problems),
    'problem_pain', 'pain' = any (v_problems),
    'history_eye_surgery', 'eye_surgery' = any (v_history),
    'history_eye_injury', 'eye_injury' = any (v_history),
    'history_cataracts', 'cataracts' = any (v_history),
    'history_glaucoma', 'glaucoma' = any (v_history),
    'history_diabetes', 'diabetes' = any (v_history),
    'history_high_blood_pressure', 'high_blood_pressure' = any (v_history),
    'history_other', v_other
  );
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
  v_body jsonb;
begin
  if p_intake is null then
    perform private.fail('{"code":"invalid","message":"Falta la ficha de pre-registro."}'::jsonb);
  end if;
  if v_value = '' or btrim(coalesce(p_given_names, '')) = '' or btrim(coalesce(p_first_surname, '')) = '' then
    perform private.fail('{"code":"invalid","message":"Complete el nombre, el apellido y la cédula."}'::jsonb);
  end if;

  v_hash := md5('create_registration' || jsonb_build_object(
    'source', p_source,
    'identifier_value', v_value,
    'identifier_complement', v_complement,
    'service_date', p_service_date,
    'given_names', btrim(p_given_names),
    'first_surname', btrim(p_first_surname),
    'second_surname', coalesce(v_second, ''),
    'email', coalesce(v_email, ''),
    'intake', p_intake
  )::text);

  v_existing := private.stored_result(p_idempotency, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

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

  select * into v_patient
  from public.patients
  where identifier_type = 'cedula'
    and identifier_value = v_value
    and identifier_complement = v_complement
  for update;

  if v_patient.id is not null and exists (
    select 1 from public.registrations
    where patient_id = v_patient.id and status = 'active'
  ) then
    perform private.fail('{"code":"already_registered","message":"Esta persona ya tiene un registro activo."}'::jsonb);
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
      btrim(p_given_names), btrim(p_first_surname), v_second, 'cedula',
      v_value, v_complement, v_email, private.hash_code(v_code),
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
    set given_names = btrim(p_given_names),
        first_surname = btrim(p_first_surname),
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

  v_registration_id := gen_random_uuid();
  insert into public.registrations (
    id, patient_id, service_day_id, status, source,
    registered_by_user_id, device_id, idempotency_key, client_created_at
  ) values (
    v_registration_id, v_patient.id, v_day.id, 'active', p_source,
    p_actor, p_device, p_idempotency, p_client_timestamp
  );
  v_ticket := private.next_ticket(v_day.id, v_registration_id);
  update public.registrations
  set ticket_number = v_ticket
  where id = v_registration_id;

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
begin
  if not private.bump_attempts('register', v_value) then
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

  select coalesce(jsonb_agg(permission_key), '[]'::jsonb) into keys
  from public.user_permissions where user_id = uid;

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
    'identifier_value', p.identifier_value,
    'identifier_complement', p.identifier_complement,
    'email', p.email,
    'chart', jsonb_build_object(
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
    )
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

grant execute on function public.register_self(
  text, text, text, text, text, text,
  date, boolean, text, text, text, boolean, text, text, text, boolean, text, text[], text[], text,
  date, uuid
) to anon, authenticated;

grant execute on function public.register_patient(
  text, text, text, text, text, text,
  date, boolean, text, text, text, boolean, text, text, text, boolean, text, text[], text[], text,
  date, uuid, uuid, timestamptz
) to authenticated;
