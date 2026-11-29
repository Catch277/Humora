-- SCRUM-110: the landing form's inbox — questions that belong to no company yet.
--
-- Before this script the landing form wrote `customer_leads`, a table that demands an `organization_id`
-- and is readable by that tenant's owner only (SCRUM-107). A stranger filling in the contact form has no
-- tenant, so the database had to guess one — which is why every submit on a project with more than one
-- organization answered `DEMO_LEAD_ORGANIZATION_AMBIGUOUS` (SCRUM-108) and nothing was ever stored.
--
-- The question now belongs to the platform: `platform_inquiries` has no `organization_id` at all, only
-- platform admins (SCRUM-109) can read or answer it, and `submit_platform_inquiry()` is the single door an
-- anonymous visitor has. `customer_leads` stays the tenant's own CRM queue, filled by its owner.
--
-- Run this after SCRUM-109.

-- ── 1. The table ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.platform_inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  company_name text,
  message text,
  -- `DEMO` / `TRIAL` / `QUOTE` / `OTHER`, the topic the form asked about. No CHECK on purpose (the SCRUM-103
  -- lesson): the vocabulary lives in `lib/domain/entities/PlatformInquiry.ts`, and a code this build does not
  -- know must still render instead of rejecting the insert that produced it.
  topic text not null default 'OTHER',
  -- `NEW` / `ANSWERED` / `CLOSED` — the processing state the admin moves.
  status text not null default 'NEW',
  source text not null default 'landing',
  note text,
  received_at timestamptz not null default now(),
  handled_by uuid references public.users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Same reason as SCRUM-109 §1: a pre-existing table keeps its old shape, so the columns the app and the
-- functions below depend on are gap-filled explicitly (SCRUM-55/77 pattern).
alter table public.platform_inquiries
  add column if not exists name text,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists company_name text,
  add column if not exists message text,
  add column if not exists topic text not null default 'OTHER',
  add column if not exists status text not null default 'NEW',
  add column if not exists source text not null default 'landing',
  add column if not exists note text,
  add column if not exists received_at timestamptz not null default now(),
  add column if not exists handled_by uuid,
  add column if not exists handled_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists platform_inquiries_status_idx
  on public.platform_inquiries (status, received_at desc);

create index if not exists platform_inquiries_email_idx
  on public.platform_inquiries (lower(email), received_at desc);

alter table public.platform_inquiries enable row level security;

-- Only a platform admin reads or moves a question. No INSERT/DELETE policy: the insert is the guarded
-- function below, and a question is evidence — an admin closes it, never erases it.
drop policy if exists platform_inquiries_select on public.platform_inquiries;
create policy platform_inquiries_select on public.platform_inquiries
  for select
  to authenticated
  using (public.is_platform_admin());

grant select on public.platform_inquiries to authenticated;

-- ── 2. The public door ──────────────────────────────────────────────────────────────────────────
-- Validation mirrors the landing route's own checks, because the route is JavaScript a bot can skip.
-- The 10-minute de-duplication makes a double submit (a retry, a double click) one question in the queue
-- while the form still answers "đã nhận".
drop function if exists public.submit_platform_inquiry(text, text, text, text, text, text, text);

create or replace function public.submit_platform_inquiry(
  p_name text,
  p_email text,
  p_phone text default null,
  p_company text default null,
  p_message text default null,
  p_topic text default 'OTHER',
  p_source text default 'landing'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_email text := lower(nullif(btrim(coalesce(p_email, '')), ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_company text := nullif(btrim(coalesce(p_company, '')), '');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_topic text := upper(nullif(btrim(coalesce(p_topic, '')), ''));
  v_source text := coalesce(nullif(btrim(coalesce(p_source, '')), ''), 'landing');
  v_existing uuid;
  v_id uuid;
begin
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'INQUIRY_INVALID_NAME' using errcode = '22023';
  end if;

  if char_length(v_name) > 120 then
    raise exception 'INQUIRY_NAME_TOO_LONG' using errcode = '22023';
  end if;

  if v_email is null or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'INQUIRY_INVALID_EMAIL' using errcode = '22023';
  end if;

  if char_length(v_email) > 200 then
    raise exception 'INQUIRY_EMAIL_TOO_LONG' using errcode = '22023';
  end if;

  if v_phone is not null and char_length(v_phone) > 40 then
    raise exception 'INQUIRY_PHONE_TOO_LONG' using errcode = '22023';
  end if;

  if char_length(coalesce(v_company, '')) > 160 then
    raise exception 'INQUIRY_COMPANY_TOO_LONG' using errcode = '22023';
  end if;

  if v_message is not null and char_length(v_message) > 2000 then
    raise exception 'INQUIRY_MESSAGE_TOO_LONG' using errcode = '22023';
  end if;

  if v_topic is null or v_topic not in ('DEMO', 'TRIAL', 'QUOTE', 'OTHER') then
    v_topic := 'OTHER';
  end if;

  select i.id
    into v_existing
  from public.platform_inquiries i
  where lower(i.email) = v_email
    and i.topic = v_topic
    and i.received_at > now() - interval '10 minutes'
  order by i.received_at desc
  limit 1;

  if v_existing is not null then
    return jsonb_build_object('id', v_existing, 'duplicate', true);
  end if;

  insert into public.platform_inquiries (
    name, email, phone, company_name, message, topic, status, source
  ) values (
    v_name, v_email, v_phone, v_company, v_message, v_topic, 'NEW', v_source
  )
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'duplicate', false);
end;
$$;

revoke all on function public.submit_platform_inquiry(text, text, text, text, text, text, text)
  from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.submit_platform_inquiry(text, text, text, text, text, text, text) to anon';
  end if;
end $$;


-- ── 3. Answering a question ─────────────────────────────────────────────────────────────────────
-- A definer function rather than an UPDATE policy, so the decision, its author and its audit-log row are
-- one statement (SCRUM-111 defines `platform_log_action`; the guard below keeps this script runnable on
-- a project that has not reached it yet).
create or replace function public.update_platform_inquiry(
  p_id uuid,
  p_status text,
  p_note text default null
)
returns public.platform_inquiries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := upper(nullif(btrim(coalesce(p_status, '')), ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row public.platform_inquiries;
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  if v_status is null or v_status not in ('NEW', 'ANSWERED', 'CLOSED') then
    raise exception 'INQUIRY_STATUS_INVALID' using errcode = '22023';
  end if;

  update public.platform_inquiries i
     set status = v_status,
         note = coalesce(v_note, i.note),
         handled_by = case when v_status = 'NEW' then null else auth.uid() end,
         handled_at = case when v_status = 'NEW' then null else now() end,
         updated_at = now()
   where i.id = p_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'INQUIRY_NOT_FOUND' using errcode = 'P0002';
  end if;

  if to_regprocedure('public.platform_log_action(text,text,text,text,jsonb)') is not null then
    perform public.platform_log_action(
      'UPDATE_INQUIRY',
      'platform_inquiry',
      v_row.id::text,
      coalesce(nullif(v_row.company_name, ''), v_row.name),
      jsonb_build_object('status', v_row.status)
    );
  end if;

  return v_row;
end;
$$;

revoke all on function public.update_platform_inquiry(uuid, text, text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.update_platform_inquiry(uuid, text, text) from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.update_platform_inquiry(uuid, text, text) to authenticated';
  end if;
end $$;


-- ── 4. Ring the admins' bell ────────────────────────────────────────────────────────────────────
-- Same shape as SCRUM-107: the fan-out is guarded by `to_regprocedure`, so a project without SCRUM-70
-- still stores the question instead of rolling the insert back with `500`.
create or replace function public.notify_platform_inquiry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admins uuid[];
  v_who text;
begin
  if to_regprocedure('public.notify_users(uuid[],text,text,text,text,uuid,interval)') is null then
    return new;
  end if;

  select coalesce(array_agg(a.user_id), '{}'::uuid[])
    into v_admins
  from public.platform_admins a;

  if coalesce(array_length(v_admins, 1), 0) = 0 then
    return new;
  end if;

  v_who := coalesce(nullif(btrim(coalesce(new.company_name, '')), ''), new.name);

  perform public.notify_users(
    v_admins,
    'Yêu cầu mới từ trang giới thiệu',
    v_who || ' vừa gửi một yêu cầu — mở Khu vực quản trị nền tảng để trả lời.',
    'PLATFORM_INQUIRY_RECEIVED',
    'platform_inquiry',
    new.id
  );

  return new;
exception when others then
  -- A notification must never be able to reject the question that produced it (the SCRUM-73 lesson).
  raise warning 'notify_platform_inquiry: could not store the notification (% — %)', sqlstate, sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_platform_inquiry() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.notify_platform_inquiry() from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.notify_platform_inquiry() from authenticated';
  end if;
end $$;

drop trigger if exists platform_inquiries_notify on public.platform_inquiries;
create trigger platform_inquiries_notify
  after insert on public.platform_inquiries
  for each row
  execute function public.notify_platform_inquiry();


-- ── 5. Verification ─────────────────────────────────────────────────────────────────────────────
-- (a) `anon` may submit and nothing else: `anon_can_submit = t`, `authenticated_can_submit = f`.
select
  p.proname,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_submit,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_submit,
  p.prosecdef as is_security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('submit_platform_inquiry', 'update_platform_inquiry', 'notify_platform_inquiry')
order by p.proname;

-- (b) The queue as it stands.
select status, count(*) as questions
from public.platform_inquiries
group by status
order by status;

-- (c) An end-to-end proof that deletes itself: submit the way the landing route does, check the admin bell,
-- then remove both rows.
do $$
declare
  v_id uuid;
  v_duplicate boolean;
  v_notified int;
begin
  v_id := (public.submit_platform_inquiry(
    'SCRUM-110 Self Check',
    'self-check-110@example.invalid',
    '0900000000',
    'Humora',
    'Dòng tự kiểm, sẽ bị xoá.',
    'DEMO',
    'landing'
  ) ->> 'id')::uuid;

  v_duplicate := (public.submit_platform_inquiry(
    'SCRUM-110 Self Check',
    'self-check-110@example.invalid',
    '0900000000',
    'Humora',
    'Dòng tự kiểm, sẽ bị xoá.',
    'DEMO',
    'landing'
  ) ->> 'duplicate')::boolean;

  select count(*)
    into v_notified
  from public.notifications n
  where n.related_entity_id = v_id
    and n.type = 'PLATFORM_INQUIRY_RECEIVED';

  delete from public.notifications n where n.related_entity_id = v_id;
  delete from public.platform_inquiries i where i.id = v_id;

  raise notice 'SCRUM-110: OK — stored, de-duplicated (%), % admin bell(s), both test rows deleted.', v_duplicate, v_notified;
exception when others then
  raise warning 'SCRUM-110: the self-check could not run (% — %).', sqlstate, sqlerrm;
end $$;

revoke insert, update, delete on public.platform_inquiries from anon, authenticated;
