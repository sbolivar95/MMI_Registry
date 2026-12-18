-- New secret codes are six digits. Codes already issued (nine characters) still match until reissue.

create or replace function private.generate_secret_code()
returns text
language plpgsql
as $$
declare
  raw text := '';
  digit int;
begin
  while length(raw) < 6 loop
    digit := get_byte(extensions.gen_random_bytes(1), 0);
    if digit < 250 then
      raw := raw || (digit % 10)::text;
    end if;
  end loop;
  return raw;
end;
$$;

create or replace function private.hash_code(p_code text)
returns text
language plpgsql
as $$
declare
  normalized text := private.normalize_code(p_code);
begin
  if length(normalized) <> 6 then
    perform private.fail('{"code":"invalid_code","message":"El código debe tener 6 números."}'::jsonb);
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
  if length(normalized) <> 6 and length(normalized) <> 9 then
    return false;
  end if;
  return p_hash = extensions.crypt(private.app_pepper() || normalized, p_hash);
end;
$$;
