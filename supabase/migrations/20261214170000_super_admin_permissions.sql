-- An enabled super admin always has the six operational keys.
-- Ordinary staff still need a user_permissions row.

insert into public.user_permissions (user_id, permission_key, granted_by)
select sp.id, p.key, sp.id
from public.staff_profiles sp
cross join public.permissions p
where sp.is_super_admin
on conflict do nothing;

create or replace function public.has_permission(uid uuid, key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.staff_profiles sp
    where sp.id = uid
      and sp.disabled_at is null
      and (
        sp.is_super_admin
        or exists (
          select 1
          from public.user_permissions up
          where up.user_id = uid
            and up.permission_key = key
        )
      )
  );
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

create or replace function public.revoke_permission(target_user uuid, permission_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.assert_super_admin();
begin
  if exists (
    select 1 from public.staff_profiles
    where id = target_user and is_super_admin
  ) then
    perform private.fail('{"code":"forbidden","message":"No tiene permiso para esta acción."}'::jsonb);
  end if;
  delete from public.user_permissions
  where user_id = target_user and user_permissions.permission_key = revoke_permission.permission_key;
  insert into public.audit_log (
    actor_type, actor_user_id, action, entity_type, entity_id, after, source
  ) values (
    'staff', uid, 'staff_permission.revoked', 'staff_profile', target_user,
    jsonb_build_object('permission_key', permission_key), 'admin_app'
  );
  return jsonb_build_object('user_id', target_user, 'permission_key', permission_key, 'revoked', true);
end;
$$;
