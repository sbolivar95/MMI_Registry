-- Events group visit days and list codes so later campaigns do not mix cupos.

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  registration_end_date date not null,
  registration_dates date[] not null,
  default_capacity integer not null check (default_capacity >= 1),
  created_by uuid not null references public.staff_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (registration_end_date >= start_date and registration_end_date <= end_date),
  check (cardinality(registration_dates) >= 1)
);

alter table public.events enable row level security;

create table public.event_list_numbers (
  event_id uuid not null references public.events (id),
  list_letter text not null,
  list_number integer not null,
  registration_id uuid not null references public.registrations (id),
  created_at timestamptz not null default now(),
  primary key (event_id, list_letter, list_number)
);

alter table public.event_list_numbers enable row level security;

alter table public.service_days
  add column event_id uuid references public.events (id);

alter table public.registrations
  add column event_id uuid references public.events (id),
  add column list_letter text,
  add column list_number integer;

insert into public.events (name, start_date, end_date, registration_end_date, registration_dates, default_capacity, created_by)
select
  'MMI',
  coalesce(min(service_date), private.today_la_paz()),
  coalesce(max(service_date), private.today_la_paz()),
  coalesce(max(service_date), private.today_la_paz()),
  coalesce(array_agg(service_date order by service_date), array[private.today_la_paz()]),
  20,
  (select id from public.staff_profiles order by is_super_admin desc, created_at limit 1)
from public.service_days
where exists (select 1 from public.service_days)
  and exists (select 1 from public.staff_profiles);

update public.service_days d
set event_id = e.id
from public.events e
where e.name = 'MMI' and d.event_id is null;

update public.registrations r
set event_id = d.event_id
from public.service_days d
where d.id = r.service_day_id and r.event_id is null;

create or replace function private.list_code_text(p_letter text, p_number integer)
returns text
language sql
immutable
as $$
  select case
    when p_letter is null or p_number is null then null
    else p_letter || '-' || lpad(p_number::text, 3, '0')
  end;
$$;

create or replace function private.event_register_dates(p_event public.events)
returns date[]
language sql
stable
as $$
  select coalesce(
    (select array_agg(day order by day) from unnest(p_event.registration_dates) as day),
    '{}'::date[]
  );
$$;

create or replace function private.event_letter_for(p_event public.events, p_on date)
returns text
language plpgsql
stable
as $$
declare
  v_dates date[] := private.event_register_dates(p_event);
  v_index integer;
  v_last date;
begin
  if v_dates is null or cardinality(v_dates) = 0 then
    return 'A';
  end if;
  v_index := array_position(v_dates, p_on);
  if v_index is not null then
    return chr(64 + least(v_index, 26));
  end if;
  select max(d) into v_last from unnest(v_dates) as d where d <= p_on;
  if v_last is not null then
    return chr(64 + least(array_position(v_dates, v_last), 26));
  end if;
  return 'A';
end;
$$;

create or replace function private.stamp_list_code()
returns trigger
language plpgsql
as $$
declare
  v_event public.events;
  v_day public.service_days;
  v_letter text;
  v_number integer;
  v_on date := private.today_la_paz();
begin
  if new.service_day_id is not null then
    select * into v_day from public.service_days where id = new.service_day_id;
    if v_day.event_id is not null then
      select * into v_event from public.events where id = v_day.event_id for update;
    end if;
  end if;
  if v_event.id is null then
    select * into v_event
    from public.events
    where start_date <= v_on and end_date >= v_on
    order by start_date
    limit 1
    for update;
  end if;
  if v_event.id is null then
    return new;
  end if;
  v_letter := private.event_letter_for(v_event, v_on);
  select coalesce(max(list_number), 0) + 1 into v_number
  from public.event_list_numbers
  where event_id = v_event.id and list_letter = v_letter;
  new.event_id := v_event.id;
  new.list_letter := v_letter;
  new.list_number := v_number;
  return new;
end;
$$;

create trigger registrations_stamp_list_code
before insert on public.registrations
for each row execute function private.stamp_list_code();

create or replace function private.after_stamp_list_code()
returns trigger
language plpgsql
as $$
begin
  if new.event_id is not null and new.list_letter is not null and new.list_number is not null then
    insert into public.event_list_numbers (event_id, list_letter, list_number, registration_id)
    values (new.event_id, new.list_letter, new.list_number, new.id);
  end if;
  return new;
end;
$$;

create trigger registrations_after_stamp_list_code
after insert on public.registrations
for each row execute function private.after_stamp_list_code();

insert into public.event_list_numbers (event_id, list_letter, list_number, registration_id)
select r.event_id, r.list_letter, r.list_number, r.id
from public.registrations r
where r.event_id is not null and r.list_letter is not null and r.list_number is not null
on conflict do nothing;

do $$
declare
  rec record;
  v_event public.events;
  v_letter text;
  v_number integer;
  v_on date;
begin
  for rec in
    select r.* from public.registrations r
    where r.event_id is not null and r.list_letter is null
    order by r.created_at, r.id
  loop
    select * into v_event from public.events where id = rec.event_id;
    v_on := (timezone('America/La_Paz', rec.created_at))::date;
    v_letter := private.event_letter_for(v_event, v_on);
    select coalesce(max(list_number), 0) + 1 into v_number
    from public.event_list_numbers
    where event_id = rec.event_id and list_letter = v_letter;
    update public.registrations
    set list_letter = v_letter, list_number = v_number
    where id = rec.id;
    insert into public.event_list_numbers (event_id, list_letter, list_number, registration_id)
    values (rec.event_id, v_letter, v_number, rec.id);
  end loop;
end;
$$;

create or replace function public.create_event(
  name text,
  start_date date,
  end_date date,
  registration_dates date[],
  default_capacity integer,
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
  v_hash text;
  v_existing jsonb;
  v_dates date[];
  v_event public.events;
  v_body jsonb;
  v_day date;
  v_end date;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();

  select coalesce(array_agg(distinct day order by day), '{}'::date[])
  into v_dates
  from unnest(coalesce(registration_dates, '{}'::date[])) as day;

  v_hash := md5('create_event' || jsonb_build_object(
    'name', btrim(name),
    'start_date', start_date,
    'end_date', end_date,
    'registration_dates', v_dates,
    'default_capacity', default_capacity
  )::text);
  v_existing := private.stored_result(idempotency_key, v_hash);
  if v_existing is not null then
    return v_existing;
  end if;

  if btrim(coalesce(name, '')) = '' then
    perform private.fail('{"code":"invalid","message":"Escriba el nombre del evento."}'::jsonb);
  end if;
  if end_date < start_date then
    perform private.fail('{"code":"invalid","message":"La fecha de fin debe ser posterior al inicio."}'::jsonb);
  end if;
  if cardinality(v_dates) = 0 then
    perform private.fail('{"code":"invalid","message":"Elija al menos un día de registro."}'::jsonb);
  end if;
  if exists (select 1 from unnest(v_dates) as day where day < start_date or day > end_date) then
    perform private.fail('{"code":"invalid","message":"Los días de registro deben quedar dentro del evento."}'::jsonb);
  end if;
  if default_capacity < 1 then
    perform private.fail('{"code":"invalid","message":"La capacidad debe ser al menos 1."}'::jsonb);
  end if;
  if exists (
    select 1 from public.events e
    where e.start_date <= end_date and e.end_date >= start_date
  ) then
    perform private.fail('{"code":"event_overlap","message":"Ese período se cruza con otro evento."}'::jsonb);
  end if;

  v_end := v_dates[cardinality(v_dates)];
  insert into public.events (
    name, start_date, end_date, registration_end_date, registration_dates, default_capacity, created_by
  ) values (
    btrim(name), start_date, end_date, v_end, v_dates, default_capacity, uid
  ) returning * into v_event;

  foreach v_day in array v_dates loop
    insert into public.service_days (service_date, capacity, status, created_by, event_id)
    values (
      v_day,
      default_capacity,
      case when v_day < private.today_la_paz() then 'closed' else 'open' end,
      uid,
      v_event.id
    )
    on conflict (service_date) do update
      set event_id = excluded.event_id,
          capacity = excluded.capacity,
          status = excluded.status,
          updated_at = now()
      where public.service_days.event_id is null;
  end loop;

  v_body := jsonb_build_object(
    'id', v_event.id,
    'name', v_event.name,
    'start_date', v_event.start_date,
    'end_date', v_event.end_date,
    'registration_end_date', v_event.registration_end_date,
    'registration_dates', to_jsonb(v_event.registration_dates)
  );
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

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
  v_event public.events;
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();
  if v_existing is not null then
    return v_existing;
  end if;
  if service_date < private.today_la_paz() then
    perform private.fail('{"code":"invalid","message":"Elija un día que no haya pasado."}'::jsonb);
  end if;
  if capacity < 1 then
    perform private.fail('{"code":"invalid","message":"La capacidad debe ser al menos 1."}'::jsonb);
  end if;
  perform private.lock_day(service_date);
  select * into v_event
  from public.events
  where start_date <= service_date and end_date >= service_date
  order by start_date
  limit 1;
  if v_event.id is null then
    perform private.fail('{"code":"event_missing","message":"Cree un evento antes de abrir un día."}'::jsonb);
  end if;
  insert into public.service_days (service_date, capacity, status, created_by, event_id)
  values (service_date, capacity, 'open', uid, v_event.id)
  on conflict (service_date) do update
    set status = 'open',
        event_id = coalesce(public.service_days.event_id, excluded.event_id),
        updated_at = now()
  returning * into v_day;
  v_body := jsonb_build_object('service_date', service_date, 'status', 'open', 'capacity', v_day.capacity, 'event_id', v_day.event_id);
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
  v_event_id uuid;
begin
  v_day := private.lock_day(p_service_date);
  if v_day.id is null then
    select e.id into v_event_id
    from public.events e
    where e.start_date <= p_service_date and e.end_date >= p_service_date
    order by e.start_date
    limit 1;
    if v_event_id is null then
      select e.id into v_event_id from public.events e order by e.end_date desc limit 1;
    end if;
    insert into public.service_days (service_date, capacity, status, created_by, event_id)
    values (p_service_date, 1, 'closed', p_uid, v_event_id)
    on conflict (service_date) do nothing;
    v_day := private.lock_day(p_service_date);
  end if;
  return v_day;
end;
$$;

create or replace function public.list_open_days()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  result jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(rows)::jsonb order by rows.service_date), '[]'::jsonb)
  into result
  from (
    select
      d.service_date,
      greatest(d.capacity - private.active_count(d.id), 0) as remaining,
      e.name as event_name
    from public.service_days d
    join public.events e on e.id = d.event_id
    where d.status = 'open'
      and d.service_date >= private.today_la_paz()
      and e.registration_end_date >= private.today_la_paz()
      and private.active_count(d.id) < d.capacity
  ) rows;
  return result;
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
  evts jsonb;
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
    'id', id,
    'name', name,
    'start_date', start_date,
    'end_date', end_date,
    'registration_end_date', registration_end_date,
    'registration_dates', to_jsonb(registration_dates),
    'default_capacity', default_capacity
  ) order by start_date), '[]'::jsonb) into evts
  from public.events
  where end_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'event_id', event_id, 'service_date', service_date, 'capacity', capacity, 'status', status
  ) order by service_date), '[]'::jsonb) into days
  from public.service_days
  where event_id in (select id from public.events where end_date >= private.today_la_paz())
     or service_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'patient_id', r.patient_id,
    'service_day_id', r.service_day_id,
    'event_id', r.event_id,
    'status', r.status,
    'ticket_number', r.ticket_number,
    'list_letter', r.list_letter,
    'list_number', r.list_number,
    'list_code', private.list_code_text(r.list_letter, r.list_number),
    'version', r.version,
    'source', r.source,
    'visit_reason', r.visit_reason,
    'attended_at', r.attended_at
  )), '[]'::jsonb) into regs
  from public.registrations r
  left join public.service_days d on d.id = r.service_day_id
  where r.event_id in (select id from public.events where end_date >= private.today_la_paz())
     or d.event_id in (select id from public.events where end_date >= private.today_la_paz())
     or d.service_date >= private.today_la_paz();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'given_names', p.given_names,
    'first_surname', p.first_surname,
    'second_surname', p.second_surname,
    'identifier_type', p.identifier_type,
    'identifier_value', p.identifier_value,
    'identifier_complement', p.identifier_complement,
    'email', p.email,
    'chart', private.chart_json(p)
  ) order by p.first_surname, p.given_names, p.id), '[]'::jsonb) into people
  from public.patients p;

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
    'events', evts,
    'service_days', days,
    'registrations', regs,
    'patients', people
  );
end;
$$;

create or replace function private.with_list_code(p_body jsonb, p_registration uuid)
returns jsonb
language plpgsql
stable
as $$
declare
  v_letter text;
  v_number integer;
begin
  if p_registration is null then
    return p_body;
  end if;
  select list_letter, list_number into v_letter, v_number
  from public.registrations
  where id = p_registration;
  return p_body || jsonb_build_object(
    'list_letter', v_letter,
    'list_number', v_number,
    'list_code', private.list_code_text(v_letter, v_number)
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
  v_body jsonb;
begin
  if v_key = '' then
    v_key := private.normalize_person_name(given_names) || '|' || private.normalize_person_name(first_surname) || '|' || coalesce(birth_date::text, '');
  end if;
  if not private.bump_attempts('register', v_key) then
    perform private.fail('{"code":"rate_limited","message":"Demasiados intentos. Espere un momento e intente de nuevo."}'::jsonb);
  end if;
  v_body := private.create_registration(
    'patient_web', null, null, null, idempotency_key,
    given_names, first_surname, second_surname,
    identifier_value, identifier_complement, email, service_date,
    private.normalize_intake(
      birth_date, has_disability, disability_detail, address, occupation,
      has_glasses, gender, phone_primary, phone_secondary,
      has_allergies, allergy_detail, main_problems, history, history_other
    )
  );
  return private.with_list_code(v_body, (v_body->>'registration_id')::uuid);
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
  v_body jsonb;
begin
  insert into public.staff_devices (id, user_id, last_seen_at)
  values (device_id, uid, now())
  on conflict (id) do update set last_seen_at = now();
  perform set_config('mmi.enforce_online_cupo', 'off', true);
  v_body := private.create_registration(
    'admin_app', uid, device_id, client_timestamp, idempotency_key,
    given_names, first_surname, second_surname,
    identifier_value, identifier_complement, email, service_date,
    private.normalize_intake(
      birth_date, has_disability, disability_detail, address, occupation,
      has_glasses, gender, phone_primary, phone_secondary,
      has_allergies, allergy_detail, main_problems, history, history_other
    )
  );
  return private.with_list_code(v_body, (v_body->>'registration_id')::uuid);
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
    return private.with_list_code(v_existing, (v_existing->>'registration_id')::uuid);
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
  return private.with_list_code(v_body, v_registration_id) || jsonb_build_object('secret_code', v_code);
end;
$$;

drop function if exists public.create_event(text, date, date, date, integer[], integer, uuid, uuid, timestamptz);
revoke all on function public.create_event(text, date, date, date[], integer, uuid, uuid, timestamptz) from public;
grant execute on function public.create_event(text, date, date, date[], integer, uuid, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
