-- weryfikacja firm (czy istnieją i działają) + kolumna w raporcie
alter table public.firms add column if not exists verification text;
create or replace view public.quote_report with (security_invoker = true) as
select r.id as request_id, r.round_id, f.name, f.phone, f.email, f.website, f.address, f.rating,
       r.status, r.price_min, r.price_max, r.price_note, r.example_price, r.sent_at,
       case when r.price_min is not null then 0 else 1 end as sort_group,
       f.verification
from public.quote_requests r join public.firms f on f.id = r.firm_id
order by sort_group, r.price_min nulls last, f.name;
