-- dziennik automatyzacji + diagnostyka dla administratora
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin')
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create table public.automation_log (
  id bigint generated always as identity primary key,
  kind text not null,            -- daily | quotes | email | inbound | test | assistant
  ok boolean not null default true,
  message text not null default '',
  details jsonb,
  user_id uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index on public.automation_log(created_at desc);
alter table public.automation_log enable row level security;
create policy "log read admin" on public.automation_log for select to authenticated using (is_admin());

create or replace function public.automation_cron_status() returns jsonb
language plpgsql stable security definer set search_path = public, cron as $$
begin
  if not public.is_admin() then raise exception 'Brak uprawnień'; end if;
  return jsonb_build_object(
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('name', jobname, 'schedule', schedule, 'active', active)), '[]') from cron.job),
    'runs', (select coalesce(jsonb_agg(r order by r->>'start_time' desc), '[]') from (
      select jsonb_build_object('status', d.status, 'start_time', d.start_time, 'end_time', d.end_time, 'message', left(d.return_message, 300)) r
      from cron.job_run_details d order by d.start_time desc limit 10) x)
  );
end $$;
revoke execute on function public.automation_cron_status() from public, anon;
grant execute on function public.automation_cron_status() to authenticated;

create or replace function public.inbound_webhook_url() returns text
language plpgsql stable security definer set search_path = public, vault as $$
begin
  if not public.is_admin() then raise exception 'Brak uprawnień'; end if;
  return 'https://drqctodgwtfphvjaunln.supabase.co/functions/v1/quote-inbound?secret='
    || (select decrypted_secret from vault.decrypted_secrets where name = 'inbound_secret');
end $$;
revoke execute on function public.inbound_webhook_url() from public, anon;
grant execute on function public.inbound_webhook_url() to authenticated;
