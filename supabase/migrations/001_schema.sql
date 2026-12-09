-- Wspólnota Fiołkowa 3A–3F — schemat (zastosowany jako migracja 001)
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ===== Profile i role =====
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  unit text,                          -- 3A..3F
  phone text,
  email text,
  role text not null default 'oczekujacy' check (role in ('admin','zarzad','mieszkaniec','oczekujacy')),
  created_at timestamptz not null default now()
);

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role in ('admin','zarzad','mieszkaniec'))
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role in ('admin','zarzad'))
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''),
          case when not exists(select 1 from profiles) then 'admin' else 'oczekujacy' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- użytkownik nie może sam zmienić sobie roli
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_staff() then
    raise exception 'Brak uprawnień do zmiany roli';
  end if;
  return new;
end $$;
create trigger guard_profile_role before update on public.profiles
  for each row execute function public.guard_profile_role();

-- ===== Ustawienia =====
create table public.settings (
  key text primary key,
  value text not null default ''
);
insert into public.settings(key, value) values
  ('community_name','Wspólnota Fiołkowa 3A–3F'),
  ('community_address','ul. Fiołkowa 3A–3F, Nadolice Wielkie'),
  ('quotes_search_area','Nadolice Wielkie, gmina Czernica, Wrocław wschód'),
  ('quotes_reply_days','10'),
  ('notify_email','');

-- ===== Ogłoszenia =====
create table public.announcements (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null default '',
  pinned boolean not null default false,
  author uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ===== Czat ogólny / kanały =====
create table public.messages (
  id bigint generated always as identity primary key,
  channel text not null default 'ogolny',
  author uuid references public.profiles on delete set null default auth.uid(),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.messages(channel, created_at desc);

-- ===== Wiadomości prywatne =====
create table public.direct_messages (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles on delete cascade default auth.uid(),
  recipient uuid not null references public.profiles on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.direct_messages(recipient, created_at desc);
create index on public.direct_messages(sender, created_at desc);

-- ===== Sprawy / usterki / propozycje =====
create table public.issues (
  id bigint generated always as identity primary key,
  title text not null,
  description text not null default '',
  category text not null default 'sprawa' check (category in ('sprawa','usterka','propozycja','rekojmia')),
  priority int not null default 2 check (priority between 1 and 4), -- 1 pilne .. 4 kiedyś
  status text not null default 'nowa' check (status in ('nowa','w_toku','zrobione','odrzucona')),
  author uuid references public.profiles on delete set null default auth.uid(),
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.issue_comments (
  id bigint generated always as identity primary key,
  issue_id bigint not null references public.issues on delete cascade,
  author uuid references public.profiles on delete set null default auth.uid(),
  body text not null,
  created_at timestamptz not null default now()
);
create table public.issue_supports (
  issue_id bigint references public.issues on delete cascade,
  user_id uuid references public.profiles on delete cascade default auth.uid(),
  primary key (issue_id, user_id)
);

-- ===== Kalendarz =====
create table public.events (
  id bigint generated always as identity primary key,
  title text not null,
  description text not null default '',
  starts_on date not null,
  start_time time,
  kind text not null default 'inne' check (kind in
    ('przeglad_kominiarski','przeglad_gazowy','przeglad_budowlany','przeglad_elektryczny','zebranie','dyzur','smieci','inne')),
  recurrence text not null default 'none' check (recurrence in ('none','yearly','5y')),
  auto_quotes boolean not null default false,
  remind_days int not null default 30,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  updated_by uuid references public.profiles on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create index on public.events(starts_on);

-- ===== Fundusz remontowy =====
create table public.fund_campaigns (
  id bigint generated always as identity primary key,
  title text not null,
  description text not null default '',
  target_amount numeric(12,2),
  per_unit_amount numeric(12,2),
  recipient_name text not null default '',
  account_number text not null default '',   -- 26 cyfr
  transfer_title text not null default '',
  blik_phone text,                            -- przelew na telefon BLIK
  deadline date,
  active boolean not null default true,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.payments (
  id bigint generated always as identity primary key,
  campaign_id bigint references public.fund_campaigns on delete set null,
  user_id uuid references public.profiles on delete set null default auth.uid(),
  unit text,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null default current_date,
  method text not null default 'przelew' check (method in ('przelew','blik','gotowka')),
  status text not null default 'zgloszona' check (status in ('zgloszona','potwierdzona','odrzucona')),
  confirmed_by uuid references public.profiles on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create table public.expenses (
  id bigint generated always as identity primary key,
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  spent_on date not null default current_date,
  campaign_id bigint references public.fund_campaigns on delete set null,
  doc_path text,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ===== Głosowania =====
create table public.polls (
  id bigint generated always as identity primary key,
  title text not null,
  description text not null default '',
  closes_at timestamptz,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.poll_options (
  id bigint generated always as identity primary key,
  poll_id bigint not null references public.polls on delete cascade,
  label text not null
);
create table public.poll_votes (
  poll_id bigint references public.polls on delete cascade,
  user_id uuid references public.profiles on delete cascade default auth.uid(),
  option_id bigint not null references public.poll_options on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

-- ===== Dokumenty i kontakty =====
create table public.documents (
  id bigint generated always as identity primary key,
  title text not null,
  category text not null default 'inne',
  path text not null,
  uploaded_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.contacts (
  id bigint generated always as identity primary key,
  name text not null,
  role text not null default '',
  phone text,
  email text,
  note text,
  emergency boolean not null default false
);
insert into public.contacts(name, role, phone, emergency) values
  ('Pogotowie gazowe','Ulatnianie gazu','992',true),
  ('Numer alarmowy','Policja / straż / pogotowie','112',true),
  ('Pogotowie energetyczne','Awaria prądu','991',true),
  ('Pogotowie wodno-kanalizacyjne','Awaria wody','994',true);

-- ===== Wyceny przeglądów =====
create table public.quote_rounds (
  id bigint generated always as identity primary key,
  event_id bigint references public.events on delete set null,
  service text not null,                        -- np. 'przegląd kominiarski'
  status text not null default 'szukanie' check (status in ('szukanie','wyslane','zebrane','zamkniete','blad')),
  log text not null default '',
  reply_deadline date,
  created_at timestamptz not null default now()
);
create table public.firms (
  id bigint generated always as identity primary key,
  name text not null,
  phone text,
  email text,
  website text,
  address text,
  place_id text unique,
  rating numeric(2,1),
  services text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.quote_requests (
  id bigint generated always as identity primary key,
  round_id bigint not null references public.quote_rounds on delete cascade,
  firm_id bigint not null references public.firms on delete cascade,
  token text not null unique default substr(md5(random()::text), 1, 8),
  status text not null default 'do_wyslania' check (status in
    ('do_wyslania','wyslane','odpowiedz','brak_odpowiedzi','brak_emaila','blad')),
  sent_at timestamptz,
  reply_text text,
  price_min numeric(10,2),
  price_max numeric(10,2),
  price_note text,
  example_price numeric(10,2),
  updated_at timestamptz not null default now(),
  unique (round_id, firm_id)
);

create view public.quote_report with (security_invoker = true) as
select r.id as request_id, r.round_id, f.name, f.phone, f.email, f.website, f.address, f.rating,
       r.status, r.price_min, r.price_max, r.price_note, r.example_price, r.sent_at,
       case when r.price_min is not null then 0 else 1 end as sort_group
from public.quote_requests r join public.firms f on f.id = r.firm_id
order by sort_group, r.price_min nulls last, f.name;

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.announcements enable row level security;
alter table public.messages enable row level security;
alter table public.direct_messages enable row level security;
alter table public.issues enable row level security;
alter table public.issue_comments enable row level security;
alter table public.issue_supports enable row level security;
alter table public.events enable row level security;
alter table public.fund_campaigns enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.documents enable row level security;
alter table public.contacts enable row level security;
alter table public.quote_rounds enable row level security;
alter table public.firms enable row level security;
alter table public.quote_requests enable row level security;

-- profile
create policy "profiles read" on public.profiles for select to authenticated using (is_member() or id = auth.uid());
create policy "profiles update self" on public.profiles for update to authenticated using (id = auth.uid() or is_staff());
create policy "profiles delete staff" on public.profiles for delete to authenticated using (is_staff());

-- ustawienia
create policy "settings read" on public.settings for select to authenticated using (is_member());
create policy "settings write" on public.settings for all to authenticated using (is_staff()) with check (is_staff());

-- ogłoszenia: czytają członkowie, piszą zarząd
create policy "ann read" on public.announcements for select to authenticated using (is_member());
create policy "ann write" on public.announcements for all to authenticated using (is_staff()) with check (is_staff());

-- czat
create policy "msg read" on public.messages for select to authenticated using (is_member());
create policy "msg insert" on public.messages for insert to authenticated with check (is_member() and author = auth.uid());
create policy "msg delete" on public.messages for delete to authenticated using (author = auth.uid() or is_staff());

-- DM: tylko nadawca i odbiorca
create policy "dm read" on public.direct_messages for select to authenticated using (sender = auth.uid() or recipient = auth.uid());
create policy "dm insert" on public.direct_messages for insert to authenticated with check (is_member() and sender = auth.uid());
create policy "dm mark read" on public.direct_messages for update to authenticated using (recipient = auth.uid());

-- sprawy: każdy członek czyta, dodaje, edytuje (priorytet/status); usuwa autor lub zarząd
create policy "issues read" on public.issues for select to authenticated using (is_member());
create policy "issues insert" on public.issues for insert to authenticated with check (is_member());
create policy "issues update" on public.issues for update to authenticated using (is_member());
create policy "issues delete" on public.issues for delete to authenticated using (author = auth.uid() or is_staff());
create policy "ic read" on public.issue_comments for select to authenticated using (is_member());
create policy "ic insert" on public.issue_comments for insert to authenticated with check (is_member() and author = auth.uid());
create policy "ic delete" on public.issue_comments for delete to authenticated using (author = auth.uid() or is_staff());
create policy "is read" on public.issue_supports for select to authenticated using (is_member());
create policy "is insert" on public.issue_supports for insert to authenticated with check (is_member() and user_id = auth.uid());
create policy "is delete" on public.issue_supports for delete to authenticated using (user_id = auth.uid());

-- kalendarz: wszyscy członkowie edytują
create policy "ev read" on public.events for select to authenticated using (is_member());
create policy "ev write" on public.events for all to authenticated using (is_member()) with check (is_member());

-- fundusz
create policy "fc read" on public.fund_campaigns for select to authenticated using (is_member());
create policy "fc write" on public.fund_campaigns for all to authenticated using (is_staff()) with check (is_staff());
create policy "pay read" on public.payments for select to authenticated using (is_member());
create policy "pay insert" on public.payments for insert to authenticated with check (is_member() and (user_id = auth.uid() or is_staff()) and (status = 'zgloszona' or is_staff()));
create policy "pay update" on public.payments for update to authenticated using (is_staff());
create policy "pay delete" on public.payments for delete to authenticated using (is_staff() or (user_id = auth.uid() and status = 'zgloszona'));
create policy "exp read" on public.expenses for select to authenticated using (is_member());
create policy "exp write" on public.expenses for all to authenticated using (is_staff()) with check (is_staff());

-- głosowania
create policy "poll read" on public.polls for select to authenticated using (is_member());
create policy "poll write" on public.polls for all to authenticated using (is_staff()) with check (is_staff());
create policy "po read" on public.poll_options for select to authenticated using (is_member());
create policy "po write" on public.poll_options for all to authenticated using (is_staff()) with check (is_staff());
create policy "pv read" on public.poll_votes for select to authenticated using (is_member());
create policy "pv insert" on public.poll_votes for insert to authenticated with check (
  is_member() and user_id = auth.uid()
  and exists(select 1 from polls p where p.id = poll_id and (p.closes_at is null or p.closes_at > now())));
create policy "pv delete" on public.poll_votes for delete to authenticated using (
  user_id = auth.uid() and exists(select 1 from polls p where p.id = poll_id and (p.closes_at is null or p.closes_at > now())));

-- dokumenty i kontakty
create policy "doc read" on public.documents for select to authenticated using (is_member());
create policy "doc insert" on public.documents for insert to authenticated with check (is_member());
create policy "doc delete" on public.documents for delete to authenticated using (uploaded_by = auth.uid() or is_staff());
create policy "ct read" on public.contacts for select to authenticated using (is_member());
create policy "ct write" on public.contacts for all to authenticated using (is_staff()) with check (is_staff());

-- wyceny: czytają członkowie, piszą zarząd (automat używa service role)
create policy "qr read" on public.quote_rounds for select to authenticated using (is_member());
create policy "qr write" on public.quote_rounds for all to authenticated using (is_staff()) with check (is_staff());
create policy "f read" on public.firms for select to authenticated using (is_member());
create policy "f write" on public.firms for all to authenticated using (is_staff()) with check (is_staff());
create policy "qreq read" on public.quote_requests for select to authenticated using (is_member());
create policy "qreq write" on public.quote_requests for all to authenticated using (is_staff()) with check (is_staff());

-- ===== Storage =====
insert into storage.buckets (id, name, public) values ('files', 'files', false) on conflict do nothing;
create policy "files read" on storage.objects for select to authenticated using (bucket_id = 'files' and public.is_member());
create policy "files insert" on storage.objects for insert to authenticated with check (bucket_id = 'files' and public.is_member());
create policy "files delete" on storage.objects for delete to authenticated using (bucket_id = 'files' and (owner = auth.uid() or public.is_staff()));

-- ===== Realtime =====
alter publication supabase_realtime add table public.messages, public.direct_messages, public.announcements;
