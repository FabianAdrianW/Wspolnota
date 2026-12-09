-- rejestracja tylko z kodem wspólnoty (sprawdzane w bazie; pierwsze konto = admin, bez kodu)
insert into public.settings(key, value)
values ('invite_code', 'FIOLKOWA-' || upper(substr(md5(random()::text), 1, 4)))
on conflict (key) do nothing;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_first boolean := not exists(select 1 from profiles);
begin
  if not v_first then
    select upper(trim(value)) into v_code from settings where key = 'invite_code';
    if v_code is null or v_code = '' or upper(trim(coalesce(new.raw_user_meta_data->>'invite_code', ''))) <> v_code then
      raise exception 'INVALID_INVITE_CODE' using errcode = 'P0001';
    end if;
  end if;
  insert into profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''),
          case when v_first then 'admin' else 'oczekujacy' end);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
