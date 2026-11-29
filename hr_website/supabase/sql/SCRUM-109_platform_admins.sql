-- SCRUM-109: platform administrators — the plane above organizations.
--
-- An organization's OWNER runs one tenant. A *platform* admin runs the product: they read every tenant's
-- company list, the questions sent through the landing form, the support inbox and the audit log.
--
-- That privilege is deliberately NOT a fourth value of `users.role`. `role` is read by
-- `ROLE_CAPABILITIES`, `is_organization_manager()`, `is_organization_owner()`, `heads_branch()` and every RLS
-- policy; adding ADMIN there would rewrite all of them and every screen that compares a role. Instead one
-- table lists who is an admin, and one `security definer` helper answers the question:
--
--     public.platform_admins  →  public.is_platform_admin()
--
-- The helper must stay `security definer`: the policy on `platform_admins` calls it, so as an invoker
-- function it would re-enter the same policy (the SCRUM-54 "stack depth limit exceeded" lesson), and it
-- also has to read `auth.users` for the list below, which no request-scoped client may do.
--
-- Run this script in Supabase Dashboard → SQL Editor, then SCRUM-110/111/112.

-- ── 1. The list ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.platform_admins (
  user_id uuid primary key references public.users (id) on delete cascade,
  note text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- `create table if not exists` is a **no-op** when the table already exists — and this project has a history of
-- hand-made tables that never received the columns a script declares (SCRUM-48 → SCRUM-55/77). A pre-existing
-- `platform_admins` therefore keeps its old shape, which is why §5 once answered
-- `42703: column "note" of relation "platform_admins" does not exist`. Fill the gaps explicitly.
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'platform_admins'
      and column_name = 'user_id'
  ) then
    raise exception 'SCRUM-109: public.platform_admins exists without a user_id column — drop that table (it holds nothing this app wrote) and re-run this script.';
  end if;
end $$;

alter table public.platform_admins
  add column if not exists note text;

alter table public.platform_admins
  add column if not exists created_by uuid references public.users (id) on delete set null;

alter table public.platform_admins
  add column if not exists created_at timestamptz not null default now();

-- `on conflict (user_id)` needs a unique constraint or index; a hand-made table may have neither.
create unique index if not exists platform_admins_user_id_key
  on public.platform_admins (user_id);

-- What the table really looks like now, printed before anything else so a shape mismatch is visible.
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'platform_admins'
order by ordinal_position;

alter table public.platform_admins enable row level security;

-- ── 2. The one question every policy and route asks ───────────────────────────────────────────────
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_admins a
    where a.user_id = auth.uid()
  )
$$;

revoke all on function public.is_platform_admin() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.is_platform_admin() to authenticated';
  end if;

  -- `anon` never needs it: a visitor has no session, so the answer could only be `false`.
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.is_platform_admin() from anon';
  end if;
end $$;

-- ── 3. Who may read the list ─────────────────────────────────────────────────────────────────────
-- An account may read its own row (that is what `/api/auth/session` needs for the sidebar link) and an
-- admin may read every row (that is `/admin/admins`). There is deliberately no INSERT/UPDATE/DELETE
-- policy: a client that could write this table could appoint itself, so every write goes through the
-- guarded functions in §4.
drop policy if exists platform_admins_select on public.platform_admins;
create policy platform_admins_select on public.platform_admins
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

grant select on public.platform_admins to authenticated;
revoke insert, update, delete on public.platform_admins from anon, authenticated;


-- ── 4. The operations ────────────────────────────────────────────────────────────────────────────

-- Every function below starts with `is_platform_admin()`. Keep that line first: it is the whole
-- authorization of this table, and it is the one thing a re-run of this script must never lose.
create or replace function public.grant_platform_admin(
  p_email text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(nullif(btrim(coalesce(p_email, '')), ''));
  v_user uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  if v_email is null or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'PLATFORM_ADMIN_EMAIL_INVALID' using errcode = '22023';
  end if;

  select u.id into v_user
  from auth.users u
  where lower(u.email) = v_email
  limit 1;

  if v_user is null then
    raise exception 'PLATFORM_ADMIN_ACCOUNT_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- `platform_admins.user_id` points at `public.users`, which the registration trigger creates. A missing
  -- profile means that trigger was never installed for this account (the SCRUM-106 symptom).
  if not exists (select 1 from public.users p where p.id = v_user) then
    raise exception 'PLATFORM_ADMIN_PROFILE_MISSING' using errcode = 'P0002';
  end if;

  insert into public.platform_admins (user_id, note, created_by)
  values (v_user, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  on conflict (user_id) do update
    set note = coalesce(excluded.note, public.platform_admins.note);

  return v_user;
end;
$$;

-- Refuses to remove the last admin: an empty list is a locked door with the key inside. Re-granting
-- yourself afterwards would need SQL Editor access, which is a different person's problem.
create or replace function public.revoke_platform_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admins int;
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  select count(*) into v_admins from public.platform_admins;

  if not exists (select 1 from public.platform_admins a where a.user_id = p_user_id) then
    raise exception 'PLATFORM_ADMIN_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_admins <= 1 then
    raise exception 'PLATFORM_ADMIN_LAST' using errcode = '23514';
  end if;

  delete from public.platform_admins a where a.user_id = p_user_id;
end;
$$;

-- The admin list with the account behind each row. A plain PostgREST embed cannot answer this: `users` RLS
-- is organization-scoped and `auth.users` is not exposed at all, so the join belongs in a definer function.
drop function if exists public.list_platform_admins();

create or replace function public.list_platform_admins()
returns table (
  user_id uuid,
  full_name text,
  email text,
  role text,
  organization_id uuid,
  organization_name text,
  note text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ONLY' using errcode = '42501';
  end if;

  return query
    select
      a.user_id,
      p.full_name,
      u.email::text,
      p.role,
      p.organization_id,
      o.name,
      a.note,
      a.created_at
    from public.platform_admins a
    left join public.users p on p.id = a.user_id
    left join auth.users u on u.id = a.user_id
    left join public.organizations o on o.id = p.organization_id
    order by a.created_at;
end;
$$;

revoke all on function public.grant_platform_admin(text, text) from public;
revoke all on function public.revoke_platform_admin(uuid) from public;
revoke all on function public.list_platform_admins() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.grant_platform_admin(text, text) from anon';
    execute 'revoke all on function public.revoke_platform_admin(uuid) from anon';
    execute 'revoke all on function public.list_platform_admins() from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.grant_platform_admin(text, text) to authenticated';
    execute 'grant execute on function public.revoke_platform_admin(uuid) to authenticated';
    execute 'grant execute on function public.list_platform_admins() to authenticated';
  end if;
end $$;


-- ── 5. The first admin ───────────────────────────────────────────────────────────────────────────
-- Edit the address below if the platform owner changes. `auth.users` is where the account lives; the row
-- is inserted with the SQL editor's own rights, which is why this is a script block and not an RPC —
-- an RPC that appoints the first admin would appoint anybody.
do $$
declare
  c_email constant text := 'crabpvp@gmail.com';
  v_user uuid;
begin
  select u.id into v_user
  from auth.users u
  where lower(u.email) = lower(c_email)
  limit 1;

  if v_user is null then
    raise warning 'SCRUM-109: no auth account for % — the platform admin list stays empty. Create the account, then re-run §5.', c_email;
    return;
  end if;

  if not exists (select 1 from public.users p where p.id = v_user) then
    raise warning 'SCRUM-109: % has an auth account but no public.users profile. Run SCRUM-50_user_registration.sql (or SCRUM-106) first, then re-run §5.', c_email;
    return;
  end if;

  insert into public.platform_admins (user_id, note)
  values (v_user, 'Quản trị nền tảng khởi tạo')
  on conflict (user_id) do nothing;

  raise notice 'SCRUM-109: % is a platform admin.', c_email;
end $$;

-- ── 6. Verification ─────────────────────────────────────────────────────────────────────────────
-- (a) The helper and the operations are definer functions, and `anon` cannot call them.
select
  p.proname,
  p.prosecdef as is_security_definer,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'is_platform_admin',
    'grant_platform_admin',
    'revoke_platform_admin',
    'list_platform_admins'
  )
order by p.proname;

-- (b) Every write policy is absent on purpose — this must return zero rows.
select policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename = 'platform_admins'
  and cmd <> 'SELECT';

-- (c) Who is an admin right now (reads `auth.users`, so it only works in the SQL editor).
select
  a.user_id,
  u.email,
  p.full_name,
  p.role,
  o.name as organization_name,
  a.note,
  a.created_at
from public.platform_admins a
left join auth.users u on u.id = a.user_id
left join public.users p on p.id = a.user_id
left join public.organizations o on o.id = p.organization_id
order by a.created_at;

