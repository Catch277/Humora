-- SCRUM-112: the platform's company list — every organization, its size and whether it is still active.
--
-- The app's tenant RLS answers "which rows may I see"; this script answers the other question, "which
-- companies exist at all", and it does so through two guarded `security definer` functions instead of a
-- widened policy on `organizations`/`users`. A policy would hand every platform admin the whole `users`
-- table; a function returns the dozen numbers the screen actually prints, and nothing else.
--
-- `status` is a column on `organizations` (ACTIVE / SUSPENDED / CLOSED). It is display-only in this
-- release: no policy reads it, so a suspended company keeps working until a follow-up decides what
-- suspension means (block sign-in? read-only?). Reporting a state is honest; pretending to enforce it
-- without deciding the semantics would not be.
--
-- Run this after SCRUM-111.

-- ── 1. The status column ────────────────────────────────────────────────────────────────────────
-- Additive with a default, so no existing select can answer `42703` and every organization starts ACTIVE.
alter table public.organizations
  add column if not exists status text not null default 'ACTIVE';

alter table public.organizations
  add column if not exists status_note text;

alter table public.organizations
  add column if not exists status_changed_at timestamptz;

-- ── 2. The list ─────────────────────────────────────────────────────────────────────────────────
drop function if exists public.platform_company_overview(text, text);

create or replace function public.platform_company_overview(
  p_search text default null,
  p_status text default null
)
returns table (
  id uuid,
  name text,
  status text,
  status_note text,
  created_at timestamptz,
  owner_name text,
  owner_email text,
  employees integer,
  managers integer,
  owners integer,
  leads integer,
  open_support integer,
  last_activity_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_status text := upper(nullif(btrim(coalesce(p_status, '')), ''));
begin
  -- The whole authorization of this function. Never remove it: as a definer function it reads every tenant.
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  return query
    select
      o.id,
      o.name,
      o.status,
      o.status_note,
      o.created_at,
      (
        select u.full_name
        from public.users u
        where u.organization_id = o.id
          and public.normalized_role(u.role) = 'OWNER'
        order by u.created_at
        limit 1
      ) as owner_name,
      (
        select au.email::text
        from public.users u
        join auth.users au on au.id = u.id
        where u.organization_id = o.id
          and public.normalized_role(u.role) = 'OWNER'
        order by u.created_at
        limit 1
      ) as owner_email,
      (
        select count(*)::int
        from public.users u
        where u.organization_id = o.id
          and coalesce(u.is_active, true)
      ) as employees,
      (
        select count(*)::int
        from public.users u
        where u.organization_id = o.id
          and public.normalized_role(u.role) = 'MANAGER'
          and coalesce(u.is_active, true)
      ) as managers,
      (
        select count(*)::int
        from public.users u
        where u.organization_id = o.id
          and public.normalized_role(u.role) = 'OWNER'
          and coalesce(u.is_active, true)
      ) as owners,
      (
        select count(*)::int
        from public.customer_leads l
        where l.organization_id = o.id
      ) as leads,
      (
        select count(*)::int
        from public.platform_support_requests s
        where s.organization_id = o.id
          and s.status <> 'CLOSED'
      ) as open_support,
      (
        select max(a.check_in_at)
        from public.attendance a
        where a.organization_id = o.id
      ) as last_activity_at
    from public.organizations o
    where (v_search is null or o.name ilike '%' || v_search || '%')
      and (v_status is null or o.status = v_status)
    order by o.created_at desc;
end;
$$;

-- ── 3. Changing a company's state ──────────────────────────────────────────────────────────────
-- Definer, guarded, logged and announced: the owner of that organization hears about it, because a state
-- they did not ask for and cannot see would be a support ticket of its own.
create or replace function public.platform_set_organization_status(
  p_organization_id uuid,
  p_status text,
  p_note text default null
)
returns public.organizations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := upper(nullif(btrim(coalesce(p_status, '')), ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row public.organizations;
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  if v_status is null or v_status not in ('ACTIVE', 'SUSPENDED', 'CLOSED') then
    raise exception 'PLATFORM_COMPANY_STATUS_INVALID' using errcode = '22023';
  end if;

  update public.organizations o
     set status = v_status,
         status_note = coalesce(v_note, o.status_note),
         status_changed_at = now(),
         updated_at = now()
   where o.id = p_organization_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'PLATFORM_COMPANY_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.platform_log_action(
    'SET_COMPANY_STATUS',
    'organization',
    v_row.id::text,
    v_row.name,
    jsonb_build_object('status', v_row.status, 'note', v_row.status_note)
  );

  if to_regprocedure('public.organization_owner_ids(uuid)') is not null
     and to_regprocedure('public.notify_users(uuid[],text,text,text,text,uuid,interval)') is not null then
    declare
      v_owners uuid[] := public.organization_owner_ids(v_row.id);
    begin
      if coalesce(array_length(v_owners, 1), 0) > 0 then
        begin
          perform public.notify_users(
            v_owners,
            'Trạng thái tổ chức đã thay đổi',
            v_row.name || ' — trạng thái mới: ' || v_row.status,
            'ORGANIZATION_STATUS_CHANGED',
            'organization',
            v_row.id
          );
        exception when others then
          raise warning 'platform_set_organization_status: could not notify the owners (% — %)', sqlstate, sqlerrm;
        end;
      end if;
    end;
  end if;

  return v_row;
end;
$$;

revoke all on function public.platform_company_overview(text, text) from public;
revoke all on function public.platform_set_organization_status(uuid, text, text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.platform_company_overview(text, text) from anon';
    execute 'revoke all on function public.platform_set_organization_status(uuid, text, text) from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.platform_company_overview(text, text) to authenticated';
    execute 'grant execute on function public.platform_set_organization_status(uuid, text, text) to authenticated';
  end if;
end $$;

-- ── 4. Verification ─────────────────────────────────────────────────────────────────────────────
-- (a) Both functions are definer functions and unreachable for `anon`.
select
  p.proname,
  p.prosecdef as is_security_definer,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('platform_company_overview', 'platform_set_organization_status')
order by p.proname;

-- (b) The new columns exist with the expected default.
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'organizations'
  and column_name in ('status', 'status_note', 'status_changed_at')
order by column_name;

-- (c) Every company, the numbers the `/admin/companies` screen prints.
select
  o.id,
  o.name,
  o.status,
  (select count(*) from public.users u where u.organization_id = o.id and coalesce(u.is_active, true)) as employees,
  (select count(*) from public.platform_support_requests s where s.organization_id = o.id and s.status <> 'CLOSED') as open_support,
  o.created_at
from public.organizations o
order by o.created_at;
