-- Directory date is the next visit they still have to attend, not an already-attended cupo.

create or replace function public.list_patients()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $function$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null or (
    not public.has_permission(uid, 'patients.search')
    and not public.has_permission(uid, 'patients.register')
  ) then
    perform private.fail('{"code":"forbidden","message":"No tiene permiso para esta acción."}'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(item order by item->>'first_surname', item->>'given_names', item->>'id'),
    '[]'::jsonb
  )
  into result
  from (
    select jsonb_build_object(
      'id', p.id,
      'given_names', p.given_names,
      'first_surname', p.first_surname,
      'second_surname', p.second_surname,
      'identifier_type', p.identifier_type,
      'identifier_value', case when p.identifier_type = 'none' then '' else p.identifier_value end,
      'identifier_complement', p.identifier_complement,
      'birth_date', p.birth_date,
      'service_date', (
        select d.service_date
        from public.registrations r
        join public.service_days d on d.id = r.service_day_id
        where r.patient_id = p.id
          and r.status = 'active'
          and r.attended_at is null
          and d.service_date >= private.today_la_paz()
        order by d.service_date
        limit 1
      )
    ) as item
    from public.patients p
  ) listed;
  return result;
end;
$function$;

notify pgrst, 'reload schema';
