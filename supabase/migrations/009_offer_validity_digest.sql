-- termin ważności ofert, data odpowiedzi, codzienny raport zmian
alter table public.quote_requests add column if not exists valid_until date;
alter table public.quote_requests add column if not exists reply_at timestamptz;
alter table public.quote_rounds add column if not exists last_digest_at timestamptz;
update public.quote_requests set reply_at = updated_at where status = 'odpowiedz' and reply_at is null;
create or replace view public.quote_report with (security_invoker = true) as
select r.id as request_id, r.round_id, f.name, f.phone, f.email, f.website, f.address, f.rating,
       r.status, r.price_min, r.price_max, r.price_note, r.example_price, r.sent_at,
       case when r.price_min is not null then 0 else 1 end as sort_group,
       f.verification, r.valid_until, r.reply_at
from public.quote_requests r join public.firms f on f.id = r.firm_id
order by sort_group, r.price_min nulls last, f.name;
