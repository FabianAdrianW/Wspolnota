-- automatyczne wyceny: tylko przegląd kominiarski i gazowy, włącza tylko zarząd, jeden na rodzaj na rok
create or replace function public.guard_auto_quotes() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_other date;
begin
  if new.auto_quotes then
    if new.kind not in ('przeglad_kominiarski','przeglad_gazowy') then
      raise exception 'Automatyczne wyceny są dostępne tylko dla przeglądu kominiarskiego i gazowego.';
    end if;
    if auth.uid() is not null and not public.is_staff()
       and (tg_op = 'INSERT' or old.auto_quotes is distinct from new.auto_quotes or old.kind is distinct from new.kind or old.starts_on is distinct from new.starts_on) then
      raise exception 'Automatyczne wyceny może włączyć tylko zarząd.';
    end if;
    select starts_on into v_other from events
      where auto_quotes and kind = new.kind and id is distinct from new.id
        and abs(starts_on - new.starts_on) < 300 limit 1;
    if v_other is not null then
      raise exception 'Wyceny dla tego przeglądu są już ustawione (termin %). Jeden przegląd danego rodzaju na rok.', to_char(v_other, 'DD.MM.YYYY');
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_auto_quotes() from public, anon, authenticated;
drop trigger if exists guard_auto_quotes on public.events;
create trigger guard_auto_quotes before insert or update on public.events
  for each row execute function public.guard_auto_quotes();
