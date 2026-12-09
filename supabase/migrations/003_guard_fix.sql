-- zmiana roli dozwolona z poziomu serwera (SQL / service role) i dla zarządu
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_staff() then
    raise exception 'Brak uprawnień do zmiany roli';
  end if;
  return new;
end $$;
