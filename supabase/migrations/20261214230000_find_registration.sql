-- Find a registration with the cédula alone. Printing and changing the day
-- still go through lookup_registration, which checks the secret code.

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
    'identifier_value', v_patient.identifier_value,
    'identifier_complement', v_patient.identifier_complement,
    'email', v_patient.email,
    'service_date', v_date,
    'version', v_registration.version,
    'chart', jsonb_build_object(
      'birth_date', v_patient.birth_date,
      'has_disability', v_patient.has_disability,
      'disability_detail', v_patient.disability_detail,
      'address', v_patient.address,
      'occupation', v_patient.occupation,
      'has_glasses', v_patient.has_glasses,
      'gender', v_patient.gender,
      'phone_primary', v_patient.phone_primary,
      'phone_secondary', v_patient.phone_secondary,
      'has_allergies', v_patient.has_allergies,
      'allergy_detail', v_patient.allergy_detail,
      'problem_poor_vision_far', v_patient.problem_poor_vision_far,
      'problem_poor_vision_near', v_patient.problem_poor_vision_near,
      'problem_blindness', v_patient.problem_blindness,
      'problem_pain', v_patient.problem_pain,
      'history_eye_surgery', v_patient.history_eye_surgery,
      'history_eye_injury', v_patient.history_eye_injury,
      'history_cataracts', v_patient.history_cataracts,
      'history_glaucoma', v_patient.history_glaucoma,
      'history_diabetes', v_patient.history_diabetes,
      'history_high_blood_pressure', v_patient.history_high_blood_pressure,
      'history_other', v_patient.history_other
    )
  );
end;
$$;

revoke all on function public.find_registration(text, text) from public;
grant execute on function public.find_registration(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
