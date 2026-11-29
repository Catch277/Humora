-- SCRUM-108: which organization receives a landing lead.
--
-- `submit_demo_lead` (SCRUM-107) demanded exactly one row in `public.organizations` and refused anything else.
-- On this project that is never true: `TRIAL_mode.sql` seeds a sandbox tenant
-- `00000000-0000-4000-a000-000000000001` ("Humora Demo Coffee (Dùng thử)") beside the real organization, so
-- every landing submit answered `DEMO_LEAD_ORGANIZATION_AMBIGUOUS` and no row ever reached
-- `/customers → Yêu cầu demo`.
--
-- The rule now, in order:
--   1. `p_organization_id` — the landing site may pin it (`DEMO_LEAD_ORGANIZATION_ID` in its environment).
--   2. Otherwise the single organization that is **not** the trial sandbox.
--   3. Otherwise raise, and §2 below prints every organization so the operator can paste the right id.
--
-- A visitor still cannot choose the tenant: the id comes from the server environment, never from the form.
-- Run this after SCRUM-107; the function keeps its validation, its 10-minute de-duplication and its insert.

-- ── 1. Re-create (a new parameter makes a new overload, so the old signature goes first) ─────────────
drop function if exists public.submit_demo_lead(text, text, text, text, integer, text, text, text);

create or replace function public.submit_demo_lead(
  p_name text,
  p_email text,
  p_phone text default null,
  p_company text default null,
  p_employee_count integer default null,
  p_plan text default null,
  p_message text default null,
  p_intent text default 'LANDING',
  p_organization_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  -- The sandbox tenant TRIAL_mode.sql seeds. It is a demo playground, so a lead filed on the marketing site
  -- belongs to the business organization, not to it.
  c_trial_organization constant uuid := '00000000-0000-4000-a000-000000000001';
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
  -- Validation identical to SCRUM-107: one body the function accepts is one row the table accepts.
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

  if v_intent is null
     or v_intent not in ('LANDING', 'LANDING_DEMO', 'LANDING_TRIAL', 'LANDING_QUOTE', 'LANDING_OTHER') then
    v_intent := 'LANDING';
  end if;

  -- ── The organization ──────────────────────────────────────────────────────────────────────────
  if p_organization_id is not null then
    select o.id into v_organization from public.organizations o where o.id = p_organization_id;

    if v_organization is null then
      raise exception 'DEMO_LEAD_ORGANIZATION_NOT_FOUND' using errcode = 'P0001';
    end if;
  else
    -- Prefer the one real tenant that somebody actually owns: a left-over empty organization from testing
    -- should not make every submit ambiguous.
    select count(*) into v_organization_count
    from public.organizations o
    where o.id <> c_trial_organization
      and exists (
        select 1 from public.users u
        where u.organization_id = o.id
          and public.normalized_role(u.role) = 'OWNER'
          and coalesce(u.is_active, true)
      );

    if v_organization_count = 1 then
      select o.id into v_organization
      from public.organizations o
      where o.id <> c_trial_organization
        and exists (
          select 1 from public.users u
          where u.organization_id = o.id
            and public.normalized_role(u.role) = 'OWNER'
            and coalesce(u.is_active, true)
        );
    else
      select count(*) into v_organization_count
      from public.organizations o
      where o.id <> c_trial_organization;

      if v_organization_count = 0 then
        raise exception 'DEMO_LEAD_NO_ORGANIZATION' using errcode = 'P0001';
      end if;

      if v_organization_count > 1 then
        -- Two real organizations cannot be told apart from a marketing form; §3(b) of this script lists them so
        -- the operator can pin `DEMO_LEAD_ORGANIZATION_ID` in the landing site's environment.
        raise exception 'DEMO_LEAD_ORGANIZATION_AMBIGUOUS' using errcode = 'P0001';
      end if;

      select o.id into v_organization
      from public.organizations o
      where o.id <> c_trial_organization;
    end if;
  end if;

  -- The same address writing twice within ten minutes is one request in the queue, and the form still answers
  -- "đã nhận". Unchanged from SCRUM-107.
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

-- ── 2. Who may call it ───────────────────────────────────────────────────────────────────────────────
revoke all on function
  public.submit_demo_lead(text, text, text, text, integer, text, text, text, uuid)
  from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.submit_demo_lead(text, text, text, text, integer, text, text, text, uuid) from anon';
    execute 'grant execute on function public.submit_demo_lead(text, text, text, text, integer, text, text, text, uuid) to anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.submit_demo_lead(text, text, text, text, integer, text, text, text, uuid) from authenticated';
  end if;
end $$;

-- ── 3. Verification ──────────────────────────────────────────────────────────────────────────────────
-- (a) Only one signature, and `anon` is the only role that may call it.
select
  p.oid::regprocedure as signature,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'submit_demo_lead';

-- (b) Every organization, so an ambiguous project can pin the right one. The real tenant is the row that is
-- not `00000000-0000-4000-a000-000000000001`; copy its id into the landing site's
-- `DEMO_LEAD_ORGANIZATION_ID` if step (c) below reports ambiguity.
select
  o.id,
  o.name,
  (o.id = '00000000-0000-4000-a000-000000000001'::uuid) as is_trial_sandbox,
  (select count(*) from public.users u
    where u.organization_id = o.id
      and public.normalized_role(u.role) = 'OWNER'
      and coalesce(u.is_active, true)) as owners,
  (select count(*) from public.customer_leads l where l.organization_id = o.id) as leads
from public.organizations o
order by o.created_at;

-- (c) An end-to-end proof that deletes itself: file a lead exactly the way the landing route does, count the
-- owner bells, then remove both rows.
do $$
declare
  v_id uuid;
  v_notified int;
begin
  v_id := public.submit_demo_lead(
    'SCRUM-108 Self Check',
    'self-check-108@example.invalid',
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

  raise notice 'SCRUM-108: OK — the lead was stored, % owner bell(s) rang, and both test rows were deleted.', v_notified;
exception when others then
  raise warning 'SCRUM-108: the self-check could not run (% — %). If that is DEMO_LEAD_ORGANIZATION_AMBIGUOUS, pin DEMO_LEAD_ORGANIZATION_ID in the landing site to the id printed by (b).', sqlstate, sqlerrm;
end $$;
