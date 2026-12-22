-- Staff may only open a cupo day today or later in America/La_Paz.

create or replace function public.open_service_day(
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
  uid uuid := private.assert_staff('days.manage');
  v_hash text := md5('open_service_day' || jsonb_build_object('service_date', service_date, 'capacity', capacity)::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_day public.service_days;
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  if service_date < private.today_la_paz() then
    perform private.fail('{"code":"invalid","message":"Elija un día que no haya pasado."}'::jsonb);
  end if;
  if capacity < 1 then
    perform private.fail('{"code":"invalid","message":"La capacidad debe ser al menos 1."}'::jsonb);
  end if;
  v_day := private.lock_day(service_date);
  if v_day.id is null then
    insert into public.service_days (service_date, capacity, status, created_by)
    values (service_date, capacity, 'open', uid)
    returning * into v_day;
    insert into public.audit_log (
      actor_type, actor_user_id, action, entity_type, entity_id, after, source, device_id, client_timestamp, idempotency_key
    ) values (
      'staff', uid, 'service_day.opened', 'service_day', v_day.id,
      jsonb_build_object('service_date', service_date, 'capacity', capacity, 'status', 'open'),
      'admin_app', device_id, client_timestamp, idempotency_key
    );
  elsif v_day.status = 'closed' then
    update public.service_days set status = 'open', updated_at = now() where id = v_day.id;
    insert into public.audit_log (
      actor_type, actor_user_id, action, entity_type, entity_id, before, after, source, device_id, client_timestamp, idempotency_key
    ) values (
      'staff', uid, 'service_day.opened', 'service_day', v_day.id,
      jsonb_build_object('status', 'closed'),
      jsonb_build_object('status', 'open'),
      'admin_app', device_id, client_timestamp, idempotency_key
    );
  end if;
  v_body := jsonb_build_object('service_date', service_date, 'status', 'open', 'capacity', coalesce(v_day.capacity, capacity));
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

notify pgrst, 'reload schema';
