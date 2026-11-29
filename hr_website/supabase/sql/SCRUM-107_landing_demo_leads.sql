-- SCRUM-107: form "Đặt lịch Demo" ở landing site ghi thẳng vào hàng đợi của `/customers` → Yêu cầu demo.
--
-- The gap this closes: the landing form posts to `NEXT_PUBLIC_LEAD_ENDPOINT`, which was never set, so a
-- submit reached nothing and `customer_leads` only ever received rows an owner typed by hand. The queue, its
-- API (`GET|POST /api/leads`) and the screen already exist (SCRUM-101) — what was missing is a way for a
-- *visitor without a session* to append one row, and nothing more.
--
-- Why a `security definer` function and not an INSERT policy for `anon`:
--   * `customer_leads` is granted to `authenticated` only and its one policy is
--     `organization_id = current_organization_id() and is_organization_owner()`. An anonymous visitor
--     satisfies neither — `current_organization_id()` reads `auth.uid()`, which is null on the landing site.
--   * A policy would hand *every column* to whoever holds the public anon key: `status`, `organization_id`,
--     `converted_customer_id`, `note`. A stranger could then file a lead already marked `CONVERTED`, or into
--     another tenant's queue. The function fixes every value a visitor must not choose and is the only door.
--
-- Run this before deploying the landing site. It adds no column and changes no policy the app already reads,
-- so the dashboard keeps working either way — without it the landing endpoint answers 503 and nothing else
-- changes.

do $$
begin
  if to_regclass('public.customer_leads') is null then
    raise exception 'SCRUM-107: run SCRUM-101_customers_contracts.sql first (customer_leads).';
  end if;
end $$;

-- ── 1. "Tên doanh nghiệp" is optional on the landing form ────────────────────────────────────────────
-- SCRUM-101 required 2–160 characters, which is right for a row an owner files by hand and wrong for a
-- visitor who filled "Câu hỏi khác" on their own. Rather than invent a company name inside the function,
-- the constraint now allows an empty value and the screen renders "—": what is stored is what was sent.
-- `assertLeadInput` still demands 2 characters from `POST /api/leads`, so the owner's own dialog is unchanged.
alter table public.customer_leads
  drop constraint if exists customer_leads_company_check;

alter table public.customer_leads
  add constraint customer_leads_company_check
  check (char_length(btrim(company_name)) <= 160);

-- ── 2. The public intake ─────────────────────────────────────────────────────────────────────────────
-- `p_intent` is the landing form's topic (`demo` / `trial` / `quote` / `other`), stored in `source` — a
-- column that already means "where did this come from" and carries no CHECK. It is what tells the owner
-- whether to book a demo, start a trial or send a quote, and `lib/i18n/labels.ts` owns its label.
create or replace function public.submit_demo_lead(
  p_name text,
  p_email text,
  p_phone text default null,
  p_company text default null,
  p_employee_count integer default null,
  p_plan text default null,
  p_message text default null,
  p_intent text default 'LANDING'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_organization uuid;
  v_organization_count int;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_email text := lower(nullif(btrim(coalesce(p_email, '')), ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_company text := btrim(coalesce(p_company, ''));
  v_plan text := nullif(btrim(coalesce(p_plan, '')), '');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_intent text := upper(nullif(btrim(coalesce(p_intent, '')), ''));
  v_existing uuid;
  v_id uuid;
begin
  -- Every token below is a machine code the landing route turns into one Vietnamese sentence
  -- (`landing_website/app/api/lead/route.ts`). The limits mirror the CHECKs of SCRUM-101, so a body this
  -- function accepts is a row the table accepts: a 400 naming the field, never a 23514 dressed as a 500.
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'DEMO_LEAD_INVALID_NAME' using errcode = '22023';
  end if;

  if char_length(v_name) > 120 then
    raise exception 'DEMO_LEAD_NAME_TOO_LONG' using errcode = '22023';
  end if;

  if v_email is null or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'DEMO_LEAD_INVALID_EMAIL' using errcode = '22023';
  end if;

  if char_length(v_email) > 200 then
    raise exception 'DEMO_LEAD_EMAIL_TOO_LONG' using errcode = '22023';
  end if;

  if v_phone is not null and char_length(v_phone) > 40 then
    raise exception 'DEMO_LEAD_PHONE_TOO_LONG' using errcode = '22023';
  end if;

  if char_length(v_company) > 160 then
    raise exception 'DEMO_LEAD_COMPANY_TOO_LONG' using errcode = '22023';
  end if;

  if v_plan is not null and char_length(v_plan) > 40 then
    raise exception 'DEMO_LEAD_PLAN_TOO_LONG' using errcode = '22023';
  end if;

  if v_message is not null and char_length(v_message) > 2000 then
    raise exception 'DEMO_LEAD_MESSAGE_TOO_LONG' using errcode = '22023';
  end if;

  if p_employee_count is not null
     and (p_employee_count < 1 or p_employee_count > 100000) then
    raise exception 'DEMO_LEAD_INVALID_HEADCOUNT' using errcode = '22023';
  end if;

  -- The intent must be one of the codes this release knows; anything else becomes plain `LANDING`, so a
  -- stranger cannot write free text into a column the owner's screen renders.
  if v_intent is null
     or v_intent not in ('LANDING', 'LANDING_DEMO', 'LANDING_TRIAL', 'LANDING_QUOTE', 'LANDING_OTHER') then
    v_intent := 'LANDING';
  end if;

  -- Which organization receives the lead is this function's decision, never the caller's. This project
  -- sells one product (Humora), so a single organization is the only unambiguous answer; a multi-tenant
  -- deployment needs a public per-tenant code here, not an id in the request body.
  select count(*) into v_organization_count from public.organizations;

  if v_organization_count = 0 then
    raise exception 'DEMO_LEAD_NO_ORGANIZATION' using errcode = 'P0001';
  end if;

  if v_organization_count > 1 then
    raise exception 'DEMO_LEAD_ORGANIZATION_AMBIGUOUS' using errcode = 'P0001';
  end if;

  select id into v_organization from public.organizations;

  -- Double submit, a retry after a timeout, or the same visitor pressing twice: one address writing twice
  -- within ten minutes is one request in the queue, and the form still answers "đã nhận".
  select l.id
    into v_existing
  from public.customer_leads l
  where l.organization_id = v_organization
    and lower(btrim(l.contact_email)) = v_email
    and l.received_at > now() - interval '10 minutes'
  order by l.received_at desc
  limit 1;

  if v_existing is not null then
    return v_existing;
  end if;

  insert into public.customer_leads (
    organization_id,
    company_name,
    contact_name,
    contact_email,
    contact_phone,
    employee_count,
    plan_interest,
    message,
    source,
    status
  ) values (
    v_organization,
    v_company,
    v_name,
    v_email,
    v_phone,
    p_employee_count,
    v_plan,
    v_message,
    v_intent,
    'NEW'
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- ── 3. Who may call it ───────────────────────────────────────────────────────────────────────────────
-- Postgres grants EXECUTE to PUBLIC on every new function and PostgREST exposes `public` functions as RPCs
-- (the SCRUM-70 lesson, in the other direction). The revoke is what keeps this to the one door the landing
-- site needs, and the anon grant is what opens it — `authenticated` gets nothing, because the dashboard
-- writes through `POST /api/leads`, which carries the caller's role.
revoke all on function public.submit_demo_lead(text, text, text, text, integer, text, text, text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.submit_demo_lead(text, text, text, text, integer, text, text, text) from anon';
    execute 'grant execute on function public.submit_demo_lead(text, text, text, text, integer, text, text, text) to anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.submit_demo_lead(text, text, text, text, integer, text, text, text) from authenticated';
  end if;
end $$;

-- ── 4. Tell the owner ────────────────────────────────────────────────────────────────────────────────
-- A lead nobody notices is worse than no lead: the bell is how "/customers → Yêu cầu demo" gets opened.
-- The database is the producer for the reason SCRUM-70 gives — the landing site has no session and could
-- never insert another member's notification row — and the call is guarded by `to_regprocedure` so a
-- project without SCRUM-70 still stores the lead instead of answering 500.
create or replace function public.notify_demo_lead_received()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text;
begin
  begin
    if to_regprocedure('public.notify_users(uuid[],text,text,text,text,uuid,interval)') is not null
       and to_regprocedure('public.organization_owner_ids(uuid)') is not null then
      v_body := format(
        '%s — %s. Nhu cầu: %s.',
        coalesce(nullif(btrim(coalesce(new.contact_name, '')), ''), new.contact_email),
        coalesce(nullif(btrim(coalesce(new.contact_phone, '')), ''), 'chưa để lại số điện thoại'),
        coalesce(nullif(btrim(coalesce(new.plan_interest, '')), ''), 'chưa chọn gói')
      );

      perform public.notify_users(
        public.organization_owner_ids(new.organization_id),
        'Yêu cầu demo mới',
        v_body,
        'DEMO_LEAD_RECEIVED',
        'customer_lead',
        new.id
      );
    end if;
  exception when others then
    -- Same rule as SCRUM-73/76: a notification must never be able to refuse the lead itself.
    raise warning 'notify_demo_lead_received: could not store the notice for %: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists customer_leads_notify on public.customer_leads;
create trigger customer_leads_notify
  after insert on public.customer_leads
  for each row
  execute function public.notify_demo_lead_received();

revoke all on function public.notify_demo_lead_received() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.notify_demo_lead_received() from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.notify_demo_lead_received() from authenticated';
  end if;
end $$;

-- ── 5. Verification ──────────────────────────────────────────────────────────────────────────────────
-- (a) The door and its locks: `anon_can_execute = t`, `authenticated_can_execute = f`.
select
  p.proname,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('submit_demo_lead', 'notify_demo_lead_received');

-- (b) The relaxed rule as the database now holds it: `CHECK ((char_length(btrim(company_name)) <= 160))`.
select pg_get_constraintdef(oid) as company_check
from pg_constraint
where conrelid = 'public.customer_leads'::regclass
  and conname = 'customer_leads_company_check';

-- (c) An end-to-end proof that deletes itself: file a lead through the public door, count the owner bells,
-- then remove both. One statement, so a failure leaves no `SCRUM-107 Self Check` row in the queue.
do $$
declare
  v_organization_count int;
  v_id uuid;
  v_notified int;
begin
  select count(*) into v_organization_count from public.organizations;

  if v_organization_count <> 1 then
    raise notice 'SCRUM-107: the project has % organizations — submit_demo_lead refuses to guess (DEMO_LEAD_ORGANIZATION_AMBIGUOUS). Nothing was written.', v_organization_count;
  else
    v_id := public.submit_demo_lead(
      'SCRUM-107 Self Check',
      'self-check@example.invalid',
      '0900000000',
      'Humora',
      12,
      'basic',
      'Dòng tự kiểm, sẽ bị xoá.',
      'LANDING_DEMO'
    );

    select count(*)
      into v_notified
    from public.notifications n
    where n.related_entity_id = v_id
      and n.type = 'DEMO_LEAD_RECEIVED';

    delete from public.notifications n where n.related_entity_id = v_id;
    delete from public.customer_leads l where l.id = v_id;

    if v_notified > 0 then
      raise notice 'SCRUM-107: OK — the lead was stored, % owner bell(s) rang, and both test rows were deleted.', v_notified;
    else
      raise warning 'SCRUM-107: the lead was stored but no bell rang. Check that SCRUM-70 is applied and that this organization has an active OWNER.';
    end if;
  end if;
exception when others then
  raise warning 'SCRUM-107: the self-check could not run (% — %). Nothing was left behind.', sqlstate, sqlerrm;
end $$;
