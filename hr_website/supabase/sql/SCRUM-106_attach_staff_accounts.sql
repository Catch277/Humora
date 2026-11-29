-- SCRUM-106 — Đồng bộ tài khoản giữa app mobile và web.
--
-- The symptom: an employee signs in on the phone and works, but the owner's `/staff` does not list them.
-- The cause is not the mobile app — both clients read the same project — it is `organization_id`:
--
--   * `users_select_authenticated` (SCRUM-51) is `id = auth.uid() or organization_id = current_organization_id()`,
--     so an account whose `organization_id` is still null sees itself and is seen by nobody;
--   * the account itself keeps working on the phone for its *own* rows, which is why "it works in the app" and
--     "it is missing on the web" are both true at the same time.
--
-- Two ways an account ends up unattached, both repaired here:
--
--   1. no `public.users` row at all — the SCRUM-50 `on_auth_user_created` trigger was not installed when the
--      account was created (the account exists in `auth.users` and `GET /api/auth/session` answers `403`);
--   2. the row exists with `organization_id = null` — self-registration (`/register`) and every account the
--      `staff-account` function created before SCRUM-106, which only ever registered the address and left the
--      person to redeem the join code (an employee who only uses the phone never does).
--
-- Run this file in Supabase Dashboard → SQL Editor, read section 2, then run the generated statements of
-- section 4 (or `public.attach_staff_account('email')` for one person at a time). Idempotent: safe to re-run.
-- The `staff-account` Edge Function is patched in the same ticket so this cannot happen again — redeploy it.

-- ── 1. Every auth account gets a profile row (verbatim from SCRUM-50) ────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, full_name, role)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(new.email, '@', 1)
    ),
    'EMPLOYEE'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts created while the trigger was missing.
insert into public.users (id, full_name, role)
select
  u.id,
  coalesce(
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    split_part(u.email, '@', 1)
  ),
  'EMPLOYEE'
from auth.users u
left join public.users p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- ── 2. What is out of sync (read before doing anything) ─────────────────────────────────────
-- `missing_profile` = no row at all; `no_organization` = a row nobody else can see. Both are answered by
-- section 4; a person who belongs to *another* organization is deliberately not in this list (nothing here
-- may move an account between tenants).
select
  u.id,
  u.email,
  p.full_name,
  p.role,
  p.created_at,
  case when p.id is null then 'missing_profile' else 'no_organization' end as problem
from auth.users u
left join public.users p on p.id = u.id
where p.id is null or p.organization_id is null
order by p.created_at nulls first, u.email;

-- ── 3. Attaching one account, with one rule: the owner decides ───────────────────────────────
-- The account has a login but no organization, and RLS cannot let an owner *read* such a row (that is the point of
-- the tenant boundary) — so the attach is a `security definer` function that answers only what it did:
--
--   * owner only (`is_organization_owner()`), inside their own organization;
--   * the address must exist in `auth.users` — that is how an unaffiliated account is found, because
--     `public.users` carries no email column;
--   * an account that already belongs to another organization is refused, never moved: a tenant boundary is not
--     something an operator should cross by typing an address;
--   * the organization's register row is written and marked claimed, because the owner has already made the
--     decision the join code would otherwise ask the employee to confirm.
--
-- `p_role` is EMPLOYEE or MANAGER (`OWNER` is never handed out here — that is `PATCH /api/users/{id}` on an
-- account that is already a member, where `UpdateStaffUseCase` re-checks it).
create or replace function public.attach_staff_account(
  p_email text,
  p_role text default 'EMPLOYEE'
)
returns table (user_id uuid, full_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_role text := upper(btrim(coalesce(p_role, 'EMPLOYEE')));
  v_target record;
  v_other_org uuid;
begin
  if not public.is_organization_owner() then
    raise exception 'Chỉ chủ sở hữu tổ chức mới gắn được tài khoản nhân viên.'
      using errcode = '42501';
  end if;

  if v_org is null then
    raise exception 'Tài khoản của bạn chưa thuộc tổ chức nào.'
      using errcode = '42501';
  end if;

  if v_role not in ('EMPLOYEE', 'MANAGER') then
    raise exception 'Vai trò phải là EMPLOYEE hoặc MANAGER.';
  end if;

  if v_email = '' then
    raise exception 'Cần nhập email của tài khoản.';
  end if;

  select
    u.id as id,
    coalesce(nullif(p.full_name, ''), split_part(u.email, '@', 1)) as full_name,
    p.organization_id as organization_id
  into v_target
  from auth.users u
  left join public.users p on p.id = u.id
  where lower(u.email) = v_email
  limit 1;

  if v_target.id is null then
    raise exception 'Không tìm thấy tài khoản đăng nhập với email đó.'
      using errcode = 'P0002';
  end if;

  v_other_org := v_target.organization_id;

  if v_other_org is not null and v_other_org <> v_org then
    raise exception 'Tài khoản này đã thuộc một tổ chức khác.'
      using errcode = '42501';
  end if;

  update public.users
     set organization_id = v_org,
         -- An account that is somehow already an OWNER keeps that role; anything else takes the one asked for.
         role = case when upper(coalesce(role, '')) = 'OWNER' then role else v_role end,
         is_active = true
   where id = v_target.id;

  update public.organization_invites
     set full_name = coalesce(full_name, v_target.full_name),
         role = v_role,
         claimed_by = coalesce(claimed_by, v_target.id),
         claimed_at = coalesce(claimed_at, now())
   where organization_id = v_org
     and lower(email) = v_email;

  if not found then
    insert into public.organization_invites (
      organization_id,
      email,
      full_name,
      role,
      source,
      invited_by,
      claimed_by,
      claimed_at
    )
    values (
      v_org,
      v_email,
      v_target.full_name,
      v_role,
      'invite',
      auth.uid(),
      v_target.id,
      now()
    );
  end if;

  return query select v_target.id, v_target.full_name;
end;
$$;

comment on function public.attach_staff_account(text, text) is
  'SCRUM-106: gắn một tài khoản đã có (theo email trong auth.users) vào tổ chức của người gọi. Chỉ chủ sở hữu tổ chức; không bao giờ chuyển tài khoản từ tổ chức khác.';

-- `security definer` reads `auth.users` and writes `public.users`, so nobody outside a session may call it.
revoke all on function public.attach_staff_account(text, text) from public, anon;
grant execute on function public.attach_staff_account(text, text) to authenticated;

-- ── 4. Repairing the existing data ──────────────────────────────────────────────────────────
-- Pick **one** of the two ways.
--
--   (a) In the app: the owner opens `/staff` → "Gắn tài khoản" (top right of the table), types the employee's email
--       and picks a role. The screen calls `attach_staff_account` (section 3) with the owner's own session, which is
--       why the account appears in the directory immediately afterwards. Best for one or two people.
--   (b) Here, in the SQL editor: the editor has no session, so `is_organization_owner()` cannot pass; instead you
--       name the organization once and the block below attaches **every** unattached account to it. That is a
--       decision, which is why it is a literal you have to fill in yourself.
--
-- Find the id first:
--   select id, name from public.organizations order by name;
do $$
declare
  -- ← paste the organization id here (leave null to be refused, never to guess)
  v_org uuid := null;
  v_rows integer := 0;
begin
  if v_org is null then
    raise exception 'Điền ID tổ chức vào biến v_org rồi chạy lại khối này.';
  end if;

  if not exists (select 1 from public.organizations o where o.id = v_org) then
    raise exception 'Không có tổ chức với id %.', v_org;
  end if;

  update public.users u
     set organization_id = v_org,
         is_active = true
   where u.organization_id is null;

  get diagnostics v_rows = row_count;
  raise notice 'Đã gắn % tài khoản vào tổ chức %.', v_rows, v_org;
end;
$$;

-- ── 5. Verify ────────────────────────────────────────────────────────────────────────────────
-- Nothing unattached is left, and every account belongs to an organization.
select
  count(*) filter (where p.id is null) as missing_profile,
  count(*) filter (where p.id is not null and p.organization_id is null) as no_organization,
  count(*) as auth_accounts
from auth.users u
left join public.users p on p.id = u.id;

-- Per-organization counts: a second organization with members is the other explanation for "I do not see them".
select o.name, count(u.id) as members
from public.organizations o
left join public.users u on u.organization_id = o.id
group by o.name
order by o.name;

-- The function must be callable by a signed-in member and never by `anon`.
select
  has_function_privilege(
    'authenticated',
    'public.attach_staff_account(text, text)',
    'execute'
  ) as authenticated_can_execute,  -- must be true
  has_function_privilege(
    'anon',
    'public.attach_staff_account(text, text)',
    'execute'
  ) as anon_can_execute;            -- must be false

