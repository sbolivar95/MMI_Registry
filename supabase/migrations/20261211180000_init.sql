-- MMI Registry v1. Browser roles cannot read or write these tables.
-- Mutations go through the functions below.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault cascade;
create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to postgres;

create table public.staff_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  disabled_at timestamptz
);

create table public.permissions (
  key text primary key,
  description text not null
);

create table public.user_permissions (
  user_id uuid not null references public.staff_profiles (id) on delete cascade,
  permission_key text not null references public.permissions (key),
  granted_by uuid not null references public.staff_profiles (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, permission_key)
);

create table public.staff_devices (
  id uuid primary key,
  user_id uuid not null references public.staff_profiles (id),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  last_snapshot_at timestamptz
);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  given_names text not null,
  first_surname text not null,
  second_surname text,
  identifier_type text not null default 'cedula',
  identifier_value text not null,
  identifier_complement text not null default '',
  email text,
  secret_code_hash text not null,
  secret_code_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (identifier_type, identifier_value, identifier_complement)
);

create table public.service_days (
  id uuid primary key default gen_random_uuid(),
  service_date date not null unique,
  capacity integer not null check (capacity >= 0),
  status text not null check (status in ('open', 'closed')),
  created_by uuid not null references public.staff_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  service_day_id uuid not null references public.service_days (id),
  status text not null check (status in ('active', 'cancelled')),
  ticket_number integer,
  version integer not null default 1,
  source text not null check (source in ('patient_web', 'admin_app')),
  registered_by_user_id uuid references public.staff_profiles (id),
  device_id uuid,
  idempotency_key uuid not null unique,
  client_created_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (service_day_id, ticket_number)
);

create unique index registrations_one_active_per_patient
  on public.registrations (patient_id)
  where status = 'active';

-- Ticket numbers are insert-only so a moved or cancelled number is never issued again.
create table public.ticket_numbers (
  service_day_id uuid not null references public.service_days (id),
  ticket_number integer not null,
  registration_id uuid not null references public.registrations (id),
  created_at timestamptz not null default now(),
  primary key (service_day_id, ticket_number)
);

create table public.idempotency_keys (
  key uuid primary key,
  request_hash text not null,
  response_body jsonb not null,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('staff', 'patient', 'system')),
  actor_user_id uuid,
  patient_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  before jsonb,
  after jsonb,
  source text not null check (source in ('patient_web', 'admin_app', 'system')),
  device_id uuid,
  client_timestamp timestamptz,
  server_timestamp timestamptz not null default now(),
  idempotency_key uuid unique
);

create table public.patient_documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  storage_key text not null,
  file_name text not null,
  media_type text not null,
  byte_size bigint not null,
  uploaded_by uuid not null references public.staff_profiles (id),
  uploaded_at timestamptz not null default now()
);

create table public.patient_attempt_buckets (
  bucket_key text primary key,
  attempts integer not null,
  window_start timestamptz not null
);

create or replace function private.reject_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log is append-only';
end;
$$;

create trigger audit_log_no_update
  before update or delete on public.audit_log
  for each row execute function private.reject_audit_mutation();

insert into public.permissions (key, description) values
  ('days.manage', 'Open a day, close a day'),
  ('capacity.manage', 'Raise or lower a day capacity'),
  ('patients.register', 'Register, cancel, and reissue a secret code'),
  ('patients.search', 'Search and open a patient without the secret code'),
  ('patients.print', 'Print the sheet'),
  ('patients.activity.read', 'Read a patient audit history while online');

alter table public.staff_profiles enable row level security;
alter table public.permissions enable row level security;
alter table public.user_permissions enable row level security;
alter table public.staff_devices enable row level security;
alter table public.patients enable row level security;
alter table public.service_days enable row level security;
alter table public.registrations enable row level security;
alter table public.ticket_numbers enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.audit_log enable row level security;
alter table public.patient_documents enable row level security;
alter table public.patient_attempt_buckets enable row level security;

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

create or replace function private.fail(p_body jsonb)
returns void
language plpgsql
as $$
begin
  raise exception '%', p_body::text using errcode = 'P0001';
end;
$$;

create or replace function private.normalize_value(p_value text)
returns text
language sql
immutable
as $$
  select regexp_replace(btrim(coalesce(p_value, '')), '\s+', '', 'g');
$$;

create or replace function private.normalize_complement(p_value text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(btrim(coalesce(p_value, '')), '\s+', '', 'g'));
$$;

create or replace function private.normalize_code(p_value text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_value, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create or replace function private.today_la_paz()
returns date
language sql
stable
as $$
  select (timezone('America/La_Paz', now()))::date;
$$;

create or replace function private.app_pepper()
returns text
language plpgsql
stable
security definer
set search_path = vault, private, pg_temp
as $$
declare
  pepper text;
begin
  select decrypted_secret into pepper
  from vault.decrypted_secrets
  where name = 'code_pepper'
  limit 1;
  if pepper is null or length(pepper) < 16 then
    perform private.fail('{"code":"config","message":"Falta la configuración del código."}'::jsonb);
  end if;
  return pepper;
end;
$$;

create or replace function private.generate_secret_code()
returns text
language plpgsql
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw text := '';
  i int;
  bytes bytea := extensions.gen_random_bytes(9);
begin
  for i in 0..8 loop
    raw := raw || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return substr(raw, 1, 3) || '-' || substr(raw, 4, 3) || '-' || substr(raw, 7, 3);
end;
$$;

create or replace function private.hash_code(p_code text)
returns text
language plpgsql
as $$
declare
  normalized text := private.normalize_code(p_code);
begin
  if length(normalized) <> 9 then
    perform private.fail('{"code":"invalid_code","message":"El código debe tener 9 caracteres."}'::jsonb);
  end if;
  return extensions.crypt(private.app_pepper() || normalized, extensions.gen_salt('bf'));
end;
$$;

create or replace function private.code_matches(p_hash text, p_code text)
returns boolean
language plpgsql
as $$
declare
  normalized text := private.normalize_code(p_code);
begin
  if length(normalized) <> 9 then
    return false;
  end if;
  return p_hash = extensions.crypt(private.app_pepper() || normalized, p_hash);
end;
$$;

create or replace function private.bump_attempts(p_action text, p_identifier text)
returns boolean
language plpgsql
as $$
declare
  bucket text;
  current_attempts int;
begin
  bucket := md5(p_action || '|' || p_identifier || '|' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24') || '|' || floor(extract(minute from now()) / 15)::text);
  insert into public.patient_attempt_buckets (bucket_key, attempts, window_start)
  values (bucket, 1, now())
  on conflict (bucket_key) do update
    set attempts = public.patient_attempt_buckets.attempts + 1
  returning attempts into current_attempts;
  return current_attempts <= 8;
end;
$$;

create or replace function public.has_permission(uid uuid, key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_permissions up
    join public.staff_profiles sp on sp.id = up.user_id
    where up.user_id = uid
      and up.permission_key = key
      and sp.disabled_at is null
  );
$$;

create or replace function private.assert_staff(p_key text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not public.has_permission(uid, p_key) then
    perform private.fail('{"code":"forbidden","message":"No tiene permiso para esta acción."}'::jsonb);
  end if;
  return uid;
end;
$$;

create or replace function private.assert_super_admin()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  allowed boolean;
begin
  select is_super_admin and disabled_at is null into allowed
  from public.staff_profiles
  where id = uid;
  if uid is null or allowed is distinct from true then
    perform private.fail('{"code":"forbidden","message":"No tiene permiso para esta acción."}'::jsonb);
  end if;
  return uid;
end;
$$;

create or replace function private.stored_result(p_key uuid, p_hash text)
returns jsonb
language plpgsql
as $$
declare
  existing_hash text;
  existing_body jsonb;
begin
  select request_hash, response_body into existing_hash, existing_body
  from public.idempotency_keys
  where key = p_key;
  if not found then
    return null;
  end if;
  if existing_hash is distinct from p_hash then
    perform private.fail('{"code":"idempotency_mismatch","message":"Esta acción no coincide con el intento anterior."}'::jsonb);
  end if;
  return existing_body;
end;
$$;

create or replace function private.remember(p_key uuid, p_hash text, p_body jsonb)
returns void
language plpgsql
as $$
begin
  insert into public.idempotency_keys (key, request_hash, response_body)
  values (p_key, p_hash, p_body);
end;
$$;

create or replace function private.next_ticket(p_day uuid, p_registration uuid)
returns integer
language plpgsql
as $$
declare
  next_number integer;
begin
  select coalesce(max(ticket_number), 0) + 1 into next_number
  from public.ticket_numbers
  where service_day_id = p_day;
  insert into public.ticket_numbers (service_day_id, ticket_number, registration_id)
  values (p_day, next_number, p_registration);
  return next_number;
end;
$$;

create or replace function private.active_count(p_day uuid)
returns integer
language sql
as $$
  select count(*)::integer from public.registrations
  where service_day_id = p_day and status = 'active';
$$;

create or replace function private.lock_day(p_date date)
returns public.service_days
language plpgsql
as $$
declare
  found_day public.service_days;
begin
  select * into found_day from public.service_days where service_date = p_date for update;
  return found_day;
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
      greatest(d.capacity - private.active_count(d.id), 0) as remaining
    from public.service_days d
    where d.status = 'open'
      and d.service_date >= private.today_la_paz()
      and private.active_count(d.id) < d.capacity
  ) rows;
  return result;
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
  p_service_date date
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
    'email', coalesce(v_email, '')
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
      identifier_value, identifier_complement, email, secret_code_hash
    ) values (
      btrim(p_given_names), btrim(p_first_surname), v_second, 'cedula',
      v_value, v_complement, v_email, private.hash_code(v_code)
    ) returning * into v_patient;
  else
    update public.patients
    set given_names = btrim(p_given_names),
        first_surname = btrim(p_first_surname),
        second_surname = v_second,
        email = coalesce(v_email, email),
        secret_code_hash = private.hash_code(v_code),
        secret_code_updated_at = now(),
        updated_at = now()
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
    jsonb_build_object('service_date', p_service_date, 'ticket_number', v_ticket, 'source', p_source),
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
    identifier_value, identifier_complement, email, service_date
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
    identifier_value, identifier_complement, email, service_date
  );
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
  v_registration public.registrations;
  v_date date;
begin
  if not private.bump_attempts('lookup', v_value || '|' || v_complement) then
    perform private.fail('{"code":"not_found","message":"No encontramos un registro con esos datos."}'::jsonb);
  end if;

  select * into v_patient
  from public.patients
  where identifier_type = 'cedula'
    and identifier_value = v_value
    and identifier_complement = v_complement;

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
        version = version + 1,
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
    'version', case when v_new_day.id <> v_old_day.id then version + 1 else version end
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
  set status = 'cancelled', version = version + 1, updated_at = now()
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

create or replace function public.reissue_secret_code(
  patient_id uuid,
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
  v_hash text := md5('reissue_secret_code' || patient_id::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_code text;
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  if not exists (select 1 from public.patients where id = patient_id) then
    perform private.fail('{"code":"not_found","message":"No encontramos a esa persona."}'::jsonb);
  end if;
  v_code := private.generate_secret_code();
  update public.patients
  set secret_code_hash = private.hash_code(v_code),
      secret_code_updated_at = now(),
      updated_at = now()
  where id = patient_id;
  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id,
    source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, patient_id, 'secret_code.reissued', 'patient', patient_id,
    'admin_app', device_id, client_timestamp, idempotency_key
  );
  v_body := jsonb_build_object('patient_id', patient_id, 'reissued', true);
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body || jsonb_build_object('secret_code', v_code);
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
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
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

create or replace function public.close_service_day(
  service_date date,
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
  v_hash text := md5('close_service_day' || service_date::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_day public.service_days;
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  v_day := private.lock_day(service_date);
  if v_day.id is null then
    perform private.fail('{"code":"day_missing","message":"Ese día no está disponible."}'::jsonb);
  end if;
  update public.service_days set status = 'closed', updated_at = now() where id = v_day.id;
  insert into public.audit_log (
    actor_type, actor_user_id, action, entity_type, entity_id, before, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, 'service_day.closed', 'service_day', v_day.id,
    jsonb_build_object('status', v_day.status),
    jsonb_build_object('status', 'closed'),
    'admin_app', device_id, client_timestamp, idempotency_key
  );
  v_body := jsonb_build_object('service_date', service_date, 'status', 'closed');
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

create or replace function public.set_capacity(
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
  uid uuid := private.assert_staff('capacity.manage');
  v_hash text := md5('set_capacity' || jsonb_build_object('service_date', service_date, 'capacity', capacity)::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_day public.service_days;
  v_active integer;
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  v_day := private.lock_day(service_date);
  if v_day.id is null then
    perform private.fail('{"code":"day_missing","message":"Ese día no está disponible."}'::jsonb);
  end if;
  v_active := private.active_count(v_day.id);
  if capacity < v_active then
    perform private.fail('{"code":"capacity_too_low","message":"La capacidad no puede ser menor que los registros ya guardados."}'::jsonb);
  end if;
  update public.service_days set capacity = set_capacity.capacity, updated_at = now() where id = v_day.id;
  insert into public.audit_log (
    actor_type, actor_user_id, action, entity_type, entity_id, before, after, source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, 'service_day.capacity_changed', 'service_day', v_day.id,
    jsonb_build_object('capacity', v_day.capacity),
    jsonb_build_object('capacity', capacity),
    'admin_app', device_id, client_timestamp, idempotency_key
  );
  v_body := jsonb_build_object('service_date', service_date, 'capacity', capacity);
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

create or replace function public.record_patient_view(
  patient_id uuid,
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
  uid uuid := private.assert_staff('patients.search');
  v_hash text := md5('record_patient_view' || idempotency_key::text);
  v_existing jsonb := private.stored_result(idempotency_key, v_hash);
  v_body jsonb;
begin
  if v_existing is not null then
    return v_existing;
  end if;
  if not exists (select 1 from public.patients where id = patient_id) then
    perform private.fail('{"code":"not_found","message":"No encontramos a esa persona."}'::jsonb);
  end if;
  insert into public.audit_log (
    actor_type, actor_user_id, patient_id, action, entity_type, entity_id,
    source, device_id, client_timestamp, idempotency_key
  ) values (
    'staff', uid, patient_id, 'patient.viewed', 'patient', patient_id,
    'admin_app', device_id, client_timestamp, idempotency_key
  );
  v_body := jsonb_build_object('patient_id', patient_id, 'viewed', true);
  perform private.remember(idempotency_key, v_hash, v_body);
  return v_body;
end;
$$;

create or replace function public.patient_activity(patient_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.assert_staff('patients.activity.read');
  result jsonb;
begin
  perform uid;
  select coalesce(jsonb_agg(row_to_json(rows)::jsonb order by rows.server_timestamp), '[]'::jsonb)
  into result
  from (
    select action, actor_type, actor_user_id, before, after, source, server_timestamp, client_timestamp
    from public.audit_log
    where audit_log.patient_id = patient_activity.patient_id
    order by server_timestamp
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
    'email', p.email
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

create or replace function public.grant_permission(target_user uuid, permission_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.assert_super_admin();
begin
  if not exists (select 1 from public.permissions where key = permission_key) then
    perform private.fail('{"code":"invalid","message":"Ese permiso no existe."}'::jsonb);
  end if;
  insert into public.user_permissions (user_id, permission_key, granted_by)
  values (target_user, permission_key, uid)
  on conflict do nothing;
  insert into public.audit_log (
    actor_type, actor_user_id, action, entity_type, entity_id, after, source
  ) values (
    'staff', uid, 'staff_permission.granted', 'staff_profile', target_user,
    jsonb_build_object('permission_key', permission_key), 'admin_app'
  );
  return jsonb_build_object('user_id', target_user, 'permission_key', permission_key, 'granted', true);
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

create or replace function public.list_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.assert_super_admin();
  result jsonb;
begin
  perform uid;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', sp.id,
    'email', sp.email,
    'display_name', sp.display_name,
    'is_super_admin', sp.is_super_admin,
    'disabled_at', sp.disabled_at,
    'permissions', (
      select coalesce(jsonb_agg(permission_key), '[]'::jsonb)
      from public.user_permissions up where up.user_id = sp.id
    )
  ) order by sp.display_name), '[]'::jsonb) into result
  from public.staff_profiles sp;
  return result;
end;
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on all tables in schema public to service_role;
    grant all on all sequences in schema public to service_role;
  end if;
end $$;

revoke all on all functions in schema public from public;
grant execute on function public.list_open_days() to anon, authenticated;
grant execute on function public.register_self(text, text, text, text, text, text, date, uuid) to anon, authenticated;
grant execute on function public.lookup_registration(text, text, text) to anon, authenticated;
grant execute on function public.change_registration_day(text, text, text, date, integer, uuid) to anon, authenticated;

grant execute on function public.register_patient(text, text, text, text, text, text, date, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.cancel_registration(uuid, integer, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.reissue_secret_code(uuid, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.open_service_day(date, integer, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.close_service_day(date, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.set_capacity(date, integer, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.record_patient_view(uuid, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.patient_activity(uuid) to authenticated;
grant execute on function public.download_snapshot() to authenticated;
grant execute on function public.grant_permission(uuid, text) to authenticated;
grant execute on function public.revoke_permission(uuid, text) to authenticated;
grant execute on function public.list_staff() to authenticated;
grant execute on function public.has_permission(uuid, text) to authenticated;
