-- SCRUM-111: the support inbox (owners ask, the platform answers) and the admin action log.
--
-- Two tables, both written only by guarded `security definer` functions:
--
--   platform_support_requests — one thread per question an organization's OWNER files from `/support`.
--                               It carries the company name as a snapshot, so the platform can tell who is
--                               asking even after a rename, and it is readable by that organization's
--                               owner as well as by every platform admin.
--   platform_admin_actions    — append-only: who viewed or changed which company's data. A log a client
--                               could edit is not a log, so there is no UPDATE/DELETE policy at all.
--
-- Run this after SCRUM-110.

-- ── 1. Tables ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.platform_support_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Snapshot of the company at submit time: this is what the platform reads in its queue.
  organization_name text not null,
  user_id uuid not null references public.users (id) on delete cascade,
  user_name text not null,
  user_email text,
  subject text not null,
  message text not null,
  -- `NEW` / `IN_PROGRESS` / `ANSWERED` / `CLOSED`, a vocabulary owned by the app
  -- (`lib/domain/entities/PlatformSupportRequest.ts`). No CHECK — an unknown code must render (SCRUM-103).
  status text not null default 'NEW',
  resolution text,
  handled_by uuid references public.users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists platform_support_requests_status_idx
  on public.platform_support_requests (status, created_at desc);

create index if not exists platform_support_requests_org_idx
  on public.platform_support_requests (organization_id, created_at desc);

create table if not exists public.platform_admin_actions (
  id bigserial primary key,
  admin_user_id uuid not null references public.users (id) on delete cascade,
  action text not null,
  entity_type text not null,
  entity_id text,
  entity_label text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

-- Gap-fill in case either table already exists (SCRUM-55/77 pattern).
alter table public.platform_support_requests
  add column if not exists organization_id uuid,
  add column if not exists organization_name text,
  add column if not exists user_id uuid,
  add column if not exists user_name text,
  add column if not exists user_email text,
  add column if not exists subject text,
  add column if not exists message text,
  add column if not exists status text not null default 'NEW',
  add column if not exists resolution text,
  add column if not exists handled_by uuid,
  add column if not exists handled_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.platform_admin_actions
  add column if not exists admin_user_id uuid,
  add column if not exists action text,
  add column if not exists entity_type text,
  add column if not exists entity_id text,
  add column if not exists entity_label text,
  add column if not exists metadata jsonb,
  add column if not exists created_at timestamptz not null default now();

create index if not exists platform_admin_actions_created_idx
  on public.platform_admin_actions (created_at desc);

alter table public.platform_support_requests enable row level security;
alter table public.platform_admin_actions enable row level security;

-- ── 2. Who may read ─────────────────────────────────────────────────────────────────────────────
-- A support thread belongs to the organization that filed it (its owner), and to the platform admins who
-- answer it. Nothing else: a manager or an employee reads neither.
drop policy if exists platform_support_requests_select on public.platform_support_requests;
create policy platform_support_requests_select on public.platform_support_requests
  for select
  to authenticated
  using (
    public.is_platform_admin()
    or (
      organization_id = public.current_organization_id()
      and public.is_organization_owner()
    )
  );

drop policy if exists platform_admin_actions_select on public.platform_admin_actions;
create policy platform_admin_actions_select on public.platform_admin_actions
  for select
  to authenticated
  using (public.is_platform_admin());

grant select on public.platform_support_requests to authenticated;
grant select on public.platform_admin_actions to authenticated;
revoke insert, update, delete on public.platform_support_requests from anon, authenticated;
revoke insert, update, delete on public.platform_admin_actions from anon, authenticated;
revoke all on public.platform_admin_actions from anon;

-- ── 3. The audit log ────────────────────────────────────────────────────────────────────────────
-- `p_action` is a machine code (`VIEW_COMPANY`, `SET_COMPANY_STATUS`, `UPDATE_INQUIRY`, …) whose label lives
-- in `lib/i18n/labels.ts`; a code this build does not know renders itself, so a newer script never breaks
-- the screen. The actor always comes from `auth.uid()` — never from a parameter a caller could fill in.
create or replace function public.platform_log_action(
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_entity_label text default null,
  p_metadata jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_action text := upper(nullif(btrim(coalesce(p_action, '')), ''));
  v_entity text := lower(nullif(btrim(coalesce(p_entity_type, '')), ''));
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  if v_action is null or v_entity is null then
    raise exception 'PLATFORM_ACTION_INVALID' using errcode = '22023';
  end if;

  insert into public.platform_admin_actions (
    admin_user_id, action, entity_type, entity_id, entity_label, metadata
  ) values (
    auth.uid(),
    v_action,
    v_entity,
    nullif(btrim(coalesce(p_entity_id, '')), ''),
    nullif(btrim(coalesce(p_entity_label, '')), ''),
    p_metadata
  );
end;
$$;

-- The audit screen needs the admin's name, which `platform_admin_actions` does not store (a rename would
-- otherwise rewrite history) — so the join happens here, at read time.
drop function if exists public.list_platform_actions(int);

create or replace function public.list_platform_actions(p_limit int default 200)
returns table (
  id bigint,
  admin_user_id uuid,
  admin_name text,
  admin_email text,
  action text,
  entity_type text,
  entity_id text,
  entity_label text,
  metadata jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 200), 1), 500);
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  return query
    select
      a.id,
      a.admin_user_id,
      p.full_name,
      u.email::text,
      a.action,
      a.entity_type,
      a.entity_id,
      a.entity_label,
      a.metadata,
      a.created_at
    from public.platform_admin_actions a
    left join public.users p on p.id = a.admin_user_id
    left join auth.users u on u.id = a.admin_user_id
    order by a.created_at desc
    limit v_limit;
end;
$$;


-- ── 4. An owner files a support request ────────────────────────────────────────────────────────
-- A definer function, because the company name, the requester's name and their e-mail come from tables the
-- request-scoped client cannot join (`users` RLS is organization-scoped, `auth.users` is not exposed). Taking
-- them from the session also means a caller cannot file on somebody else's behalf.
drop function if exists public.submit_platform_support(text, text);

create or replace function public.submit_platform_support(
  p_subject text,
  p_message text
)
returns public.platform_support_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_org uuid := public.current_organization_id();
  v_subject text := nullif(btrim(coalesce(p_subject, '')), '');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_row public.platform_support_requests;
  v_name text;
  v_email text;
  v_org_name text;
  v_admins uuid[];
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  -- The product's support thread belongs to the owner: a manager runs the operation, not the contract
  -- with the platform.
  if not public.is_organization_owner() then
    raise exception 'PLATFORM_SUPPORT_OWNER_ONLY' using errcode = '42501';
  end if;

  if v_org is null then
    raise exception 'PLATFORM_SUPPORT_NO_ORGANIZATION' using errcode = 'P0001';
  end if;

  if v_subject is null or char_length(v_subject) < 3 then
    raise exception 'PLATFORM_SUPPORT_SUBJECT_REQUIRED' using errcode = '22023';
  end if;

  if char_length(v_subject) > 160 then
    raise exception 'PLATFORM_SUPPORT_SUBJECT_TOO_LONG' using errcode = '22023';
  end if;

  if v_message is null or char_length(v_message) < 10 then
    raise exception 'PLATFORM_SUPPORT_MESSAGE_REQUIRED' using errcode = '22023';
  end if;

  if char_length(v_message) > 4000 then
    raise exception 'PLATFORM_SUPPORT_MESSAGE_TOO_LONG' using errcode = '22023';
  end if;

  select p.full_name into v_name from public.users p where p.id = v_user;
  select u.email::text into v_email from auth.users u where u.id = v_user;
  select o.name into v_org_name from public.organizations o where o.id = v_org;

  insert into public.platform_support_requests (
    organization_id, organization_name, user_id, user_name, user_email, subject, message, status
  ) values (
    v_org,
    coalesce(v_org_name, 'Tổ chức'),
    v_user,
    coalesce(v_name, 'Chủ sở hữu'),
    v_email,
    v_subject,
    v_message,
    'NEW'
  )
  returning * into v_row;

  if to_regprocedure('public.notify_users(uuid[],text,text,text,text,uuid,interval)') is not null then
    select coalesce(array_agg(a.user_id), '{}'::uuid[])
      into v_admins
    from public.platform_admins a;

    if coalesce(array_length(v_admins, 1), 0) > 0 then
      begin
        perform public.notify_users(
          v_admins,
          'Yêu cầu hỗ trợ mới',
          v_row.organization_name || ': ' || v_row.subject,
          'PLATFORM_SUPPORT_RECEIVED',
          'platform_support',
          v_row.id
        );
      exception when others then
        raise warning 'submit_platform_support: could not notify the admins (% — %)', sqlstate, sqlerrm;
      end;
    end if;
  end if;

  return v_row;
end;
$$;


-- The owner's own list. RLS already narrows the table to their organization, but a platform admin passes
-- that policy too — so the screen filters on the caller's organization here, and an employee (who may not
-- read the owner's threads) gets an empty set instead of somebody else's contract conversation.
create or replace function public.my_support_requests()
returns setof public.platform_support_requests
language sql
stable
security definer
set search_path = public
as $$
  select s.*
  from public.platform_support_requests s
  where s.organization_id = public.current_organization_id()
    and public.is_organization_owner()
  order by s.created_at desc
$$;

-- ── 5. An admin answers a support request ──────────────────────────────────────────────────────
create or replace function public.update_platform_support(
  p_id uuid,
  p_status text,
  p_resolution text default null
)
returns public.platform_support_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := upper(nullif(btrim(coalesce(p_status, '')), ''));
  v_resolution text := nullif(btrim(coalesce(p_resolution, '')), '');
  v_row public.platform_support_requests;
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  if v_status is null or v_status not in ('NEW', 'IN_PROGRESS', 'ANSWERED', 'CLOSED') then
    raise exception 'PLATFORM_SUPPORT_STATUS_INVALID' using errcode = '22023';
  end if;

  update public.platform_support_requests s
     set status = v_status,
         resolution = coalesce(v_resolution, s.resolution),
         handled_by = case when v_status = 'NEW' then null else auth.uid() end,
         handled_at = case when v_status = 'NEW' then null else now() end,
         updated_at = now()
   where s.id = p_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'PLATFORM_SUPPORT_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform public.platform_log_action(
    'UPDATE_SUPPORT',
    'platform_support',
    v_row.id::text,
    v_row.organization_name || ': ' || v_row.subject,
    jsonb_build_object('status', v_row.status)
  );

  -- Tell the owner their ticket moved. A `NEW` row is the admin re-opening it, which needs no bell. The
  -- entity type is `platform_support_reply` so the notification links to `/support` — the half of the
  -- conversation an owner may open — instead of the admin-only queue.
  if v_status in ('ANSWERED', 'CLOSED')
     and to_regprocedure('public.notify_user(uuid,text,text,text,text,uuid,interval)') is not null then
    begin
      perform public.notify_user(
        v_row.user_id,
        'Yêu cầu hỗ trợ đã được cập nhật',
        v_row.subject || ' — trạng thái: ' || v_status,
        'PLATFORM_SUPPORT_ANSWERED',
        'platform_support_reply',
        v_row.id
      );
    exception when others then
      raise warning 'update_platform_support: could not notify the owner (% — %)', sqlstate, sqlerrm;
    end;
  end if;

  return v_row;
end;
$$;

revoke all on function public.platform_log_action(text, text, text, text, jsonb) from public;
revoke all on function public.list_platform_actions(int) from public;
revoke all on function public.submit_platform_support(text, text) from public;
revoke all on function public.my_support_requests() from public;
revoke all on function public.update_platform_support(uuid, text, text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.platform_log_action(text, text, text, text, jsonb) from anon';
    execute 'revoke all on function public.list_platform_actions(int) from anon';
    execute 'revoke all on function public.submit_platform_support(text, text) from anon';
    execute 'revoke all on function public.my_support_requests() from anon';
    execute 'revoke all on function public.update_platform_support(uuid, text, text) from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.platform_log_action(text, text, text, text, jsonb) to authenticated';
    execute 'grant execute on function public.list_platform_actions(int) to authenticated';
    execute 'grant execute on function public.submit_platform_support(text, text) to authenticated';
    execute 'grant execute on function public.my_support_requests() to authenticated';
    execute 'grant execute on function public.update_platform_support(uuid, text, text) to authenticated';
  end if;
end $$;


-- ── 6. Verification ─────────────────────────────────────────────────────────────────────────────
-- (a) Every function is a definer function and `anon` can reach none of them.
select
  p.proname,
  p.prosecdef as is_security_definer,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'platform_log_action',
    'list_platform_actions',
    'submit_platform_support',
    'my_support_requests',
    'update_platform_support'
  )
order by p.proname;

-- (b) Both tables carry a SELECT policy only — this must return zero rows.
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('platform_support_requests', 'platform_admin_actions')
  and cmd <> 'SELECT';

-- (c) The log is append-only from the app's side (no INSERT grant, no policy).
select
  has_table_privilege('authenticated', 'public.platform_admin_actions', 'insert') as authenticated_can_insert,
  has_table_privilege('authenticated', 'public.platform_admin_actions', 'update') as authenticated_can_update,
  has_table_privilege('authenticated', 'public.platform_admin_actions', 'delete') as authenticated_can_delete;

-- (d) The queues as they stand.
select status, count(*) as requests
from public.platform_support_requests
group by status
order by status;

select action, count(*) as entries
from public.platform_admin_actions
group by action
order by action;

revoke all on public.platform_support_requests from anon;
