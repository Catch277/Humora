-- SCRUM-113: bring the landing form's history into the platform inbox.
--
-- Before SCRUM-110 the contact form wrote `trial_leads` (and, when a tenant could be resolved, a row in
-- `customer_leads`), so every submission that "disappeared" is still in the database — just in a table no
-- screen reads. This script copies those rows into `platform_inquiries` once:
--
--   * `legacy_source` / `legacy_id` record which row it came from, and a unique index on that pair makes a
--     second run a no-op (the app never writes those two columns, so nothing else can collide);
--   * `received_at` keeps the original submission time, so the queue sorts chronologically;
--   * `source = 'legacy-trial-leads'` says where it came from (the app does not display it);
--   * the fan-out trigger is disabled for the insert: importing history must not ring one bell per row.
--
-- Run it after SCRUM-110 (and after SCRUM-109 — the SELECT policy needs `is_platform_admin()`).

-- ── 1. Provenance columns ────────────────────────────────────────────────────────────────────────
-- Gap-filled rather than assumed: `create table if not exists` is a no-op on a pre-existing table (SCRUM-109 §1).
alter table public.platform_inquiries
  add column if not exists legacy_source text;

alter table public.platform_inquiries
  add column if not exists legacy_id uuid;

-- NULLs are distinct in Postgres, so rows written by the app (both columns null) never collide with each other.
create unique index if not exists platform_inquiries_legacy_key
  on public.platform_inquiries (legacy_source, legacy_id);

-- ── 2. Quiet the bell for the import ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (
    select 1
    from pg_trigger
    where tgname = 'platform_inquiries_notify'
      and tgrelid = 'public.platform_inquiries'::regclass
  ) then
    execute 'alter table public.platform_inquiries disable trigger platform_inquiries_notify';
    raise notice 'SCRUM-113: platform_inquiries_notify disabled for the import.';
  end if;
end $$;

-- ── 3. Import `trial_leads` (the form's own ledger) ───────────────────────────────────────────────
insert into public.platform_inquiries (
  name, email, phone, company_name, message, topic, status, source,
  received_at, legacy_source, legacy_id
)
select
  btrim(t.full_name),
  lower(btrim(t.email)),
  nullif(btrim(coalesce(t.phone, '')), ''),
  nullif(btrim(coalesce(t.company, '')), ''),
  nullif(btrim(coalesce(t.message, '')), ''),
  case lower(btrim(coalesce(t.topic, '')))
    when 'demo' then 'DEMO'
    when 'trial' then 'TRIAL'
    when 'quote' then 'QUOTE'
    else 'OTHER'
  end,
  'NEW',
  'legacy-trial-leads',
  coalesce(t.created_at, now()),
  'trial_leads',
  t.id
from public.trial_leads t
where char_length(btrim(coalesce(t.full_name, ''))) >= 2
  and btrim(coalesce(t.email, '')) <> ''
on conflict (legacy_source, legacy_id) do nothing;

-- ── 4. Re-arm the trigger ────────────────────────────────────────────────────────────────────────
do $$
begin
  if exists (
    select 1
    from pg_trigger
    where tgname = 'platform_inquiries_notify'
      and tgrelid = 'public.platform_inquiries'::regclass
  ) then
    execute 'alter table public.platform_inquiries enable trigger platform_inquiries_notify';
    raise notice 'SCRUM-113: platform_inquiries_notify enabled again.';
  end if;
end $$;

-- ── 5. Verification ─────────────────────────────────────────────────────────────────────────────
-- (a) What the inbox now holds, by origin and status.
select
  source,
  status,
  count(*) as rows,
  min(received_at) as oldest,
  max(received_at) as newest
from public.platform_inquiries
group by source, status
order by source, status;

-- (b) How many rows were imported versus already present.
select
  count(*) filter (where legacy_source = 'trial_leads') as imported,
  count(*) filter (where legacy_source is null) as written_by_the_app,
  (select count(*) from public.trial_leads) as trial_leads_total
from public.platform_inquiries;

-- (c) The imported history, newest first — the same order `/admin` shows.
select
  received_at at time zone 'Asia/Bangkok' as received,
  name,
  email,
  coalesce(company_name, '—') as company,
  topic
from public.platform_inquiries
where legacy_source = 'trial_leads'
order by received_at desc
limit 20;
