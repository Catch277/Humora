-- SCRUM-105 — Hồ sơ nhân sự (hợp đồng / thử việc) + một ảnh khuôn mặt dùng lại cho hồ sơ và chấm công.
-- Run this script in Supabase Dashboard → SQL Editor (there is no migration runner here), then ship the
-- build. It is purely additive: no column is added to a table the app already selects, so a database
-- without it cannot break `/staff`, `/schedules`, `/attendance` or the staff directory — only the new
-- endpoints answer `500` with their own sentence.
--
-- Why a table and not columns on `public.users`:
--   * `users_select_authenticated` (SCRUM-24) is `using (true)`, so every member of the organization reads
--     the whole table. A phone number, a date of birth and a probation end date are personal data and must
--     not be published to every colleague the way a name and a role are.
--   * `GET /api/auth/session` and `STAFF_COLUMNS` (SCRUM-63) select `users` on every screen. Adding a
--     column there would make every authenticated route answer `42703` on a database that has not run this
--     script — the same trap SCRUM-63 documented.
--
-- Why a second bucket instead of `attendance-photos`:
--   * An attendance photo is evidence behind one timesheet row and expires after 90 days
--     (`attendance_photo_retention_days()`). A profile photo belongs to the employment record and lives as
--     long as that record. One retention rule for two lifetimes would be wrong in both directions.
--
-- Prerequisites: SCRUM-51 (`organizations`), SCRUM-54 (`current_organization_id`), SCRUM-59
-- (`is_organization_manager` / `is_organization_owner`). Idempotent: safe to re-run.

-- ── 1. The record ────────────────────────────────────────────────────────────────────────────
-- `user_id` is the primary key: one employment record per account, created by this app, never by the
-- sign-up trigger (an account exists before anybody types a contract).
create table if not exists public.employee_profiles (
  user_id uuid primary key references public.users (id) on delete cascade,
  organization_id uuid not null default public.current_organization_id(),
  -- `PROBATION` = thử việc, `OFFICIAL` = chính thức. Deliberately **no CHECK constraint**: the vocabulary
  -- lives in `lib/domain/entities/EmployeeProfile.ts` and a stored value the app does not know renders
  -- itself (the SCRUM-103 lesson — a CHECK on a display vocabulary turns an unknown code into a rejected
  -- business write).
  employment_type text not null default 'OFFICIAL',
  job_title text,
  phone text,
  date_of_birth date,
  start_date date,
  probation_end_date date,
  contract_end_date date,
  -- The object path in the private bucket `employee-face-photos`, never a URL: the only reader is
  -- `GET /api/employee-profiles/{userId}/face-photo`, which mints a 60-second signed link after RLS let
  -- the caller read this row.
  face_photo_path text,
  face_photo_updated_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.employee_profiles is
  'Hồ sơ nhân sự (SCRUM-105): loại hình làm việc (thử việc/chính thức), chức danh, ngày vào làm, ngày kết thúc thử việc/hợp đồng, thông tin liên hệ và đường dẫn ảnh khuôn mặt dùng lại.';
comment on column public.employee_profiles.employment_type is
  'PROBATION (thử việc) hoặc OFFICIAL (chính thức). Không có CHECK: giá trị lạ vẫn hiển thị nguyên văn (SCRUM-103).';
comment on column public.employee_profiles.face_photo_path is
  'Đường dẫn object trong bucket private employee-face-photos (<org>/<user>/face-….jpg), không phải URL. Xem SCRUM-105.';

-- Real invariants only: an end date that precedes the start date is a typo, and the API answers `400`
-- first — the constraint is the backstop for a hand-written row.
alter table public.employee_profiles drop constraint if exists employee_profiles_dates_check;
alter table public.employee_profiles add constraint employee_profiles_dates_check
  check (
    (probation_end_date is null or start_date is null or probation_end_date >= start_date)
    and (contract_end_date is null or start_date is null or contract_end_date >= start_date)
  ) not valid;

create index if not exists employee_profiles_org_idx
  on public.employee_profiles (organization_id);

-- ── 2. updated_at ────────────────────────────────────────────────────────────────────────────
create or replace function public.employee_profiles_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists employee_profiles_touch_updated_at on public.employee_profiles;
create trigger employee_profiles_touch_updated_at
  before update on public.employee_profiles
  for each row execute function public.employee_profiles_touch_updated_at();


-- ── 3. RLS ───────────────────────────────────────────────────────────────────────────────────
-- Read: the employee sees their own record; the organization's owner sees the whole organization. A
-- manager reads **no** record here — contract and personal data is the owner's, which is also why
-- `/staff` is owner-only (`staff:manage`, SCRUM-24/59). The face photo is the one exception a manager
-- gets, and it is decided by the *storage* policy below, not by this table.
alter table public.employee_profiles enable row level security;

drop policy if exists employee_profiles_select_scope on public.employee_profiles;
create policy employee_profiles_select_scope on public.employee_profiles
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or (
      organization_id = public.current_organization_id()
      and public.is_organization_owner()
    )
  );

-- Write: the owner, inside their own organization. An employee never inserts this row and can update only
-- their own (the policy at the end of this section), where section 4's trigger leaves nothing but the face
-- photo writable.
drop policy if exists employee_profiles_insert_owner on public.employee_profiles;
create policy employee_profiles_insert_owner on public.employee_profiles
  for insert
  to authenticated
  with check (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  );

drop policy if exists employee_profiles_update_owner on public.employee_profiles;
create policy employee_profiles_update_owner on public.employee_profiles
  for update
  to authenticated
  using (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  )
  with check (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  );

-- The one write an employee may make on their own row: the face photo. RLS says "your own row"; section 4's
-- trigger says "and only the photo columns", so the two together are what makes `PUT /api/employee-profiles/
-- {me}/face-photo` reachable without handing out the contract fields.
drop policy if exists employee_profiles_update_self on public.employee_profiles;
create policy employee_profiles_update_self on public.employee_profiles
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and organization_id = public.current_organization_id()
  );

-- No DELETE policy: the row disappears with the account (`on delete cascade`). Removing a contract record
-- is not an operation the app offers, so it must not be reachable from a hand-written request either.

-- ── 4. Guard: a non-owner may only replace the face photo ───────────────────────────────────
-- This guard exists for the *self* case the product needs — "đổi ảnh khuôn mặt của tôi" — and it is the
-- `attendance_guard_self_update` (SCRUM-21) shape: the contract columns are copied back from the old row,
-- so a request that tried to move a probation end date changes the photo and nothing else. A non-owner who
-- is not the row's owner is stopped by RLS before this trigger ever runs; no session (SQL editor, service
-- role) is left alone.
create or replace function public.employee_profiles_guard_self()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_organization_owner() then
    return new;
  end if;

  new.user_id := old.user_id;
  new.organization_id := old.organization_id;
  new.employment_type := old.employment_type;
  new.job_title := old.job_title;
  new.phone := old.phone;
  new.date_of_birth := old.date_of_birth;
  new.start_date := old.start_date;
  new.probation_end_date := old.probation_end_date;
  new.contract_end_date := old.contract_end_date;
  new.note := old.note;
  new.created_at := old.created_at;

  -- The photo must stay inside the caller's own folder (<organization_id>/<auth.uid()>/face-…), which is
  -- also what the storage insert policy requires. Without this a hand-written request could point the row
  -- at a colleague's object — harmless for reading (the storage policy refuses to sign it) but wrong as
  -- data. `null` stays allowed: that is "xoá ảnh của tôi".
  if new.face_photo_path is not null and (
    split_part(new.face_photo_path, '/', 1) <> new.organization_id::text
    or split_part(new.face_photo_path, '/', 2) <> auth.uid()::text
  ) then
    raise exception 'Ảnh hồ sơ phải nằm trong thư mục của chính bạn.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists employee_profiles_guard_self on public.employee_profiles;
create trigger employee_profiles_guard_self
  before update on public.employee_profiles
  for each row execute function public.employee_profiles_guard_self();

-- ── 4b. The face path, without the record ───────────────────────────────────────────────────
-- A manager needs **one column** of this table (the face photo of somebody whose timesheet they review) and must
-- not read the rest of it (phone, date of birth, contract dates). RLS is row-level, so "only that column" cannot
-- be expressed as a policy; a narrow `security definer` function can, and it is a manager's only door here:
--   * the caller is the employee themselves, or
--   * the caller is a manager/owner of the same organization.
-- It answers the path and nothing else — never a row, never another column.
create or replace function public.employee_face_photo(p_user_id uuid)
returns table (face_photo_path text)
language sql
stable
security definer
set search_path = public
as $$
  select p.face_photo_path
  from public.employee_profiles p
  where p.user_id = p_user_id
    and (
      p.user_id = auth.uid()
      or (
        p.organization_id = public.current_organization_id()
        and public.is_organization_manager()
      )
    );
$$;

comment on function public.employee_face_photo(uuid) is
  'SCRUM-105: đường dẫn ảnh khuôn mặt của một nhân viên — chỉ trả cột face_photo_path, cho chính nhân viên đó hoặc quản lý/chủ sở hữu cùng tổ chức.';

-- `security definer` bypasses RLS, so the predicate above is the only gate: an anonymous caller must not even be
-- able to try it (the same revoke discipline as SCRUM-70's fan-out helpers).
revoke all on function public.employee_face_photo(uuid) from public, anon;
grant execute on function public.employee_face_photo(uuid) to authenticated;

-- ── 5. The face-photo bucket ─────────────────────────────────────────────────────────────────
-- `public = false` for the same reason as SCRUM-95: every read is a short-lived signed URL that
-- `GET /api/employee-profiles/{userId}/face-photo` mints only after RLS let the caller read the record.
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'employee-face-photos',
    'employee-face-photos',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
  )
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
exception
  when undefined_column then
    insert into storage.buckets (id, name, public)
    values ('employee-face-photos', 'employee-face-photos', false)
    on conflict (id) do update set public = false;
    raise notice 'storage.buckets has no file_size_limit/allowed_mime_types; the bucket was created without them.';
end;
$$;

-- Path convention, decided entirely by the folder names (the `storage` schema cannot join
-- `public.employee_profiles`):
--   <organization_id>/<user_id>/face-<yyyyMMddThhmmssZ>.jpg
--   (storage.foldername(name))[1] = the organization
--   (storage.foldername(name))[2] = the employee the face belongs to
--   storage.filename(name)        = face-<yyyyMMddThhmmssZ>.<ext>
drop policy if exists employee_face_photos_insert on storage.objects;
create policy employee_face_photos_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'employee-face-photos'
    and auth.uid() is not null
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = public.current_organization_id()::text
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or public.is_organization_owner()
    )
    and storage.filename(name) like 'face-%'
  );

-- Read: one's own face, or any face of the organization as a manager/owner. A manager needs this one
-- picture on `/attendance` (the reference photo beside the check-in photo) without reading anybody's
-- contract, which is why the exception lives here and not in the table's policy.
drop policy if exists employee_face_photos_select on storage.objects;
create policy employee_face_photos_select
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'employee-face-photos'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or (
        (storage.foldername(name))[1] = public.current_organization_id()::text
        and public.is_organization_manager()
      )
    )
  );

-- Delete: one's own object (a replacement removes the previous file) or the owner's, inside the
-- organization. Nothing else in the app deletes a profile photo.
drop policy if exists employee_face_photos_delete on storage.objects;
create policy employee_face_photos_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'employee-face-photos'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or (
        (storage.foldername(name))[1] = public.current_organization_id()::text
        and public.is_organization_owner()
      )
    )
  );

-- No UPDATE policy: an object is written once; a replacement is a new object, and the row points at the
-- new one.

-- ── 6. Verify ────────────────────────────────────────────────────────────────────────────────
-- 1. The table, its constraints and its policies.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'employee_profiles'
order by ordinal_position;

select polname as policy, polcmd as command
from pg_policy
where polrelid = 'public.employee_profiles'::regclass
order by polname;

-- 2. The bucket must exist and must not be public.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'employee-face-photos';

-- 3. Exactly the three policies this script owns for that bucket.
select policyname, cmd
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname like 'employee_face_photos_%'
order by policyname;

-- 3b. The one-column door a manager uses: callable by a signed-in member, never by `anon`.
select
  has_function_privilege(
    'authenticated',
    'public.employee_face_photo(uuid)',
    'execute'
  ) as authenticated_can_execute,  -- must be true
  has_function_privilege(
    'anon',
    'public.employee_face_photo(uuid)',
    'execute'
  ) as anon_can_execute;            -- must be false

-- 4. End-to-end, while signed in as the owner in the app:
--      PUT    /api/employee-profiles/<employee-id>                     → 200 (creates the record)
--      GET    /api/employee-profiles                                   → 200, the record is listed
--      POST   /api/employee-profiles/<employee-id>/face-photo (file)    → 200
--      GET    /api/employee-profiles/<employee-id>/face-photo           → 200, a 60-second URL
--      the same calls as an EMPLOYEE on somebody else's id              → 403
--      GET /api/employee-profiles as an EMPLOYEE                        → 403 (owner-only list)
-- 5. As an employee on their own row, a hand-written update of `probation_end_date` must change nothing
--    (the trigger copies the contract columns back):
--      update public.employee_profiles set probation_end_date = current_date
--      where user_id = auth.uid();

