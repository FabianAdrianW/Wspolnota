insert into public.settings(key,value) values ('units_count','6') on conflict do nothing;

-- sekrety w Supabase Vault (bez ręcznego ustawiania)
select vault.create_secret(encode(extensions.gen_random_bytes(24),'hex'), 'cron_secret');
select vault.create_secret(encode(extensions.gen_random_bytes(24),'hex'), 'inbound_secret');

create or replace function public.check_secret(p_name text, p_value text) returns boolean
language sql stable security definer set search_path = public, vault as $$
  select exists(select 1 from vault.decrypted_secrets where name = p_name and decrypted_secret = p_value and p_value <> '')
$$;
revoke all on function public.check_secret(text,text) from public, anon, authenticated;
grant execute on function public.check_secret(text,text) to service_role;

-- codziennie 06:15 UTC
select cron.schedule('wspolnota-daily', '15 6 * * *', $$
  select net.http_post(
    url := 'https://drqctodgwtfphvjaunln.supabase.co/functions/v1/quotes-run',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"action":"daily"}'::jsonb,
    timeout_milliseconds := 150000);
$$);
