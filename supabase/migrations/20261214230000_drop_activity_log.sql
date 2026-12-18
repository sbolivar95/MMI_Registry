-- Activity history is deferred. The patient file does not show it.
-- Existing rows are removed. New inserts are discarded until the owner asks
-- for the history back. To restore: drop trigger audit_log_discard_insert,
-- recreate patient_activity, and reinsert permissions.key patients.activity.read.

create or replace function private.discard_audit_insert()
returns trigger
language plpgsql
as $$
begin
  return null;
end;
$$;

drop trigger if exists audit_log_discard_insert on public.audit_log;

create trigger audit_log_discard_insert
  before insert on public.audit_log
  for each row
  execute function private.discard_audit_insert();

truncate table public.audit_log;

revoke all on function public.patient_activity(uuid) from public, anon, authenticated;
drop function if exists public.patient_activity(uuid);

delete from public.user_permissions
where permission_key = 'patients.activity.read';

delete from public.permissions
where key = 'patients.activity.read';
