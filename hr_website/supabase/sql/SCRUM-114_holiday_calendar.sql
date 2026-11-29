-- SCRUM-114: Lịch ngày lễ Việt Nam (cấu hình được theo năm) + hệ số lương ngày lễ.
-- Run this script in Supabase Dashboard > SQL Editor, AFTER SCRUM-51 (organizations), SCRUM-59
-- (is_organization_owner) and SCRUM-90/94 (payroll_work_lines).
--
-- What this adds:
--   * `public.holidays` — the holiday calendar of one organization: one row per day, with the name, a
--     kind (`STATUTORY` / `TRADITIONAL` / `COMPANY`) and the salary coefficient that day pays.
--   * `public.vietnam_holidays(year)` — the standard Vietnamese calendar as data (Tết Dương lịch, Tết
--     Nguyên Đán, Giỗ Tổ Hùng Vương, 30/4, 1/5, Quốc khánh), one literal list so the seed and the screen
--     cannot disagree. Lunar dates change every year, which is exactly why the calendar is editable
--     instead of computed: the operator adjusts the days the Government announces.
--   * `public.holidays_seed_year(org, year)` / `public.seed_vietnam_holidays(year)` — "Tạo lịch chuẩn"
--     from the app, plus an `after insert` trigger so a new tenant starts with its own calendar.
--   * `public.payroll_work_lines(...)` — re-created with the holiday join, so a ca worked on a holiday is
--     paid ×3 (and ×3 × 1,5 for a Tăng ca on that day).
--
-- Money is still computed in exactly one place: this script only feeds the coefficient to the function
-- that turns hours into money. Nothing writes `check_out_at`, and no scheduled job is needed.
--
-- Applied by hand; idempotent: safe to re-run.

-- ── 0. Preconditions ─────────────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.organizations') is null
    or to_regprocedure('public.current_organization_id()') is null
    or to_regprocedure('public.is_organization_owner()') is null then
    raise exception 'SCRUM-114: run SCRUM-51_organizations.sql and SCRUM-59_role_model.sql first.';
  end if;

  if to_regprocedure('public.payroll_work_lines(uuid, date, date)') is null then
    raise exception 'SCRUM-114: run SCRUM-90_payroll.sql (and SCRUM-94) first (payroll_work_lines).';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attendance' and column_name = 'organization_id'
  ) then
    raise exception 'SCRUM-114: run SCRUM-53_tenant_scope.sql first (attendance.organization_id).';
  end if;
end $$;

-- ── 1. The calendar table ────────────────────────────────────────────────────────────────
-- `kind` deliberately carries **no** CHECK constraint (the SCRUM-103 lesson): the vocabulary lives in
-- `lib/domain/entities/Holiday.ts` and a value this build does not know must still render instead of
-- rejecting the row. `coefficient` is the salary multiplier of that day — 3.00 is the statutory rate for
-- working on a Vietnamese public holiday, and an operator may set another figure for a single day.
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_organization_id()
    references public.organizations (id) on delete cascade,
  holiday_date date not null,
  name text not null,
  kind text not null default 'STATUTORY',
  coefficient numeric(3, 2) not null default 3.00,
  note text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint holidays_name_check check (char_length(btrim(name)) between 2 and 120),
  constraint holidays_note_check check (note is null or char_length(btrim(note)) <= 300),
  constraint holidays_coefficient_check check (coefficient >= 1.00 and coefficient <= 10.00),
  constraint holidays_date_check check (
    holiday_date between date '2000-01-01' and date '2100-12-31'
  )
);

create unique index if not exists holidays_organization_date_key
  on public.holidays (organization_id, holiday_date);

create index if not exists holidays_organization_date_idx
  on public.holidays (organization_id, holiday_date);

create or replace function public.holidays_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists holidays_touch_updated_at on public.holidays;
create trigger holidays_touch_updated_at
  before update on public.holidays
  for each row execute function public.holidays_touch_updated_at();

-- ── 2. RLS: the whole organization reads the calendar, only the owner writes it ──────────
alter table public.holidays enable row level security;

-- Every member reads it: a holiday is public information (and a new screen may name the day a ca was paid
-- at ×3). Reading is not managing.
drop policy if exists holidays_select_members on public.holidays;
create policy holidays_select_members on public.holidays
  for select using (organization_id = public.current_organization_id());

-- Writing changes what a payslip pays, so it is the owner's decision — the same rule as the rates.
drop policy if exists holidays_insert_owner on public.holidays;
create policy holidays_insert_owner on public.holidays
  for insert with check (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  );

drop policy if exists holidays_update_owner on public.holidays;
create policy holidays_update_owner on public.holidays
  for update using (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  ) with check (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  );

drop policy if exists holidays_delete_owner on public.holidays;
create policy holidays_delete_owner on public.holidays
  for delete using (
    organization_id = public.current_organization_id()
    and public.is_organization_owner()
  );

revoke all on public.holidays from anon;

-- ── 3. The standard Vietnamese calendar, as data ────────────────────────────────────────
-- One literal list. Lunar dates (Tết Nguyên Đán, and Giỗ Tổ Hùng Vương on 10/3 âm lịch) change every year
-- and are announced by the Government, so they are written out for the years below and left to the
-- operator for any other year — `seed_vietnam_holidays` reports that gap instead of inventing a date.
-- 2026 and 2027 are the published calendars (Tết Bính Ngọ 16–20/02/2026, Tết Đinh Mùi 05–09/02/2027,
-- Giỗ Tổ 26/04/2026 and 16/04/2027). A Saturday/Sunday the company still works is exactly the kind of day
-- an operator adds or removes on the screen.
create or replace function public.vietnam_holidays(p_year integer)
returns table (holiday_date date, name text, kind text, coefficient numeric)
language sql
immutable
set search_path = public
as $$
  select c.holiday_date, c.name, c.kind, c.coefficient
  from (values
    -- 2025
    (date '2025-01-01', 'Tết Dương lịch', 'STATUTORY', 3.00),
    (date '2025-01-28', 'Tết Nguyên Đán Ất Tỵ (30 tháng Chạp)', 'TRADITIONAL', 3.00),
    (date '2025-01-29', 'Tết Nguyên Đán (Mùng 1)', 'TRADITIONAL', 3.00),
    (date '2025-01-30', 'Tết Nguyên Đán (Mùng 2)', 'TRADITIONAL', 3.00),
    (date '2025-01-31', 'Tết Nguyên Đán (Mùng 3)', 'TRADITIONAL', 3.00),
    (date '2025-02-01', 'Tết Nguyên Đán (Mùng 4)', 'TRADITIONAL', 3.00),
    (date '2025-04-07', 'Giỗ Tổ Hùng Vương (10 tháng 3 âm lịch)', 'TRADITIONAL', 3.00),
    (date '2025-04-30', 'Ngày Giải phóng miền Nam', 'STATUTORY', 3.00),
    (date '2025-05-01', 'Ngày Quốc tế Lao động', 'STATUTORY', 3.00),
    (date '2025-09-01', 'Quốc khánh (ngày nghỉ thứ nhất)', 'STATUTORY', 3.00),
    (date '2025-09-02', 'Quốc khánh', 'STATUTORY', 3.00),
    -- 2026
    (date '2026-01-01', 'Tết Dương lịch', 'STATUTORY', 3.00),
    (date '2026-02-16', 'Tết Nguyên Đán Bính Ngọ (30 tháng Chạp)', 'TRADITIONAL', 3.00),
    (date '2026-02-17', 'Tết Nguyên Đán (Mùng 1)', 'TRADITIONAL', 3.00),
    (date '2026-02-18', 'Tết Nguyên Đán (Mùng 2)', 'TRADITIONAL', 3.00),
    (date '2026-02-19', 'Tết Nguyên Đán (Mùng 3)', 'TRADITIONAL', 3.00),
    (date '2026-02-20', 'Tết Nguyên Đán (Mùng 4)', 'TRADITIONAL', 3.00),
    (date '2026-04-26', 'Giỗ Tổ Hùng Vương (10 tháng 3 âm lịch)', 'TRADITIONAL', 3.00),
    (date '2026-04-30', 'Ngày Giải phóng miền Nam', 'STATUTORY', 3.00),
    (date '2026-05-01', 'Ngày Quốc tế Lao động', 'STATUTORY', 3.00),
    (date '2026-09-01', 'Quốc khánh (ngày nghỉ thứ nhất)', 'STATUTORY', 3.00),
    (date '2026-09-02', 'Quốc khánh', 'STATUTORY', 3.00),
    -- 2027
    (date '2027-01-01', 'Tết Dương lịch', 'STATUTORY', 3.00),
    (date '2027-02-05', 'Tết Nguyên Đán Đinh Mùi (30 tháng Chạp)', 'TRADITIONAL', 3.00),
    (date '2027-02-06', 'Tết Nguyên Đán (Mùng 1)', 'TRADITIONAL', 3.00),
    (date '2027-02-07', 'Tết Nguyên Đán (Mùng 2)', 'TRADITIONAL', 3.00),
    (date '2027-02-08', 'Tết Nguyên Đán (Mùng 3)', 'TRADITIONAL', 3.00),
    (date '2027-02-09', 'Tết Nguyên Đán (Mùng 4)', 'TRADITIONAL', 3.00),
    (date '2027-04-16', 'Giỗ Tổ Hùng Vương (10 tháng 3 âm lịch)', 'TRADITIONAL', 3.00),
    (date '2027-04-30', 'Ngày Giải phóng miền Nam', 'STATUTORY', 3.00),
    (date '2027-05-01', 'Ngày Quốc tế Lao động', 'STATUTORY', 3.00),
    (date '2027-09-02', 'Quốc khánh', 'STATUTORY', 3.00),
    (date '2027-09-03', 'Quốc khánh (ngày nghỉ thứ hai)', 'STATUTORY', 3.00),
    -- 2028–2030: fixed-date holidays only; the lunar days are for the operator to add once the Government
    -- publishes them (`hasLunar` in the seed answer is false for these years).
    (date '2028-01-01', 'Tết Dương lịch', 'STATUTORY', 3.00),
    (date '2028-04-30', 'Ngày Giải phóng miền Nam', 'STATUTORY', 3.00),
    (date '2028-05-01', 'Ngày Quốc tế Lao động', 'STATUTORY', 3.00),
    (date '2028-09-02', 'Quốc khánh', 'STATUTORY', 3.00),
    (date '2029-01-01', 'Tết Dương lịch', 'STATUTORY', 3.00),
    (date '2029-04-30', 'Ngày Giải phóng miền Nam', 'STATUTORY', 3.00),
    (date '2029-05-01', 'Ngày Quốc tế Lao động', 'STATUTORY', 3.00),
    (date '2029-09-02', 'Quốc khánh', 'STATUTORY', 3.00),
    (date '2030-01-01', 'Tết Dương lịch', 'STATUTORY', 3.00),
    (date '2030-04-30', 'Ngày Giải phóng miền Nam', 'STATUTORY', 3.00),
    (date '2030-05-01', 'Ngày Quốc tế Lao động', 'STATUTORY', 3.00),
    (date '2030-09-02', 'Quốc khánh', 'STATUTORY', 3.00)
  ) as c (holiday_date, name, kind, coefficient)
  where c.holiday_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
  order by c.holiday_date;
$$;

-- A static list: it is data, not a door. Only the definer functions below call it.
revoke all on function public.vietnam_holidays(integer) from public, anon, authenticated;

-- ── 4. Seeding one year for one organization ───────────────────────────────────────────
-- Split in two on purpose: this half takes the organization as a parameter and is therefore **not**
-- callable from a client (revoked below) — it writes rows for the tenant it is given, which is what the
-- trigger needs and what no member may ask for. `seed_vietnam_holidays(year)` is the guarded door.
create or replace function public.holidays_seed_year(p_organization_id uuid, p_year integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created integer;
begin
  if p_organization_id is null then
    raise exception 'HOLIDAY_NO_ORGANIZATION';
  end if;

  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'HOLIDAY_YEAR_OUT_OF_RANGE';
  end if;

  -- `on conflict do nothing` makes the call idempotent, and it is what preserves an operator's edit: a day
  -- already in the calendar (with their own name or coefficient) is never overwritten by the seed.
  insert into public.holidays (organization_id, holiday_date, name, kind, coefficient)
  select p_organization_id, v.holiday_date, v.name, v.kind, v.coefficient
  from public.vietnam_holidays(p_year) v
  on conflict (organization_id, holiday_date) do nothing;

  get diagnostics v_created = row_count;

  return v_created;
end $$;

revoke all on function public.holidays_seed_year(uuid, integer) from public, anon, authenticated;

-- The door the app calls (`POST /api/holidays/seed`). Owner-only, and it resolves the organization from the
-- session, so the caller cannot name another tenant.
create or replace function public.seed_vietnam_holidays(p_year integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_organization_id();
  v_created integer;
  v_total integer;
  v_lunar boolean;
begin
  if not public.is_organization_owner() then
    raise exception 'HOLIDAY_OWNER_ONLY';
  end if;

  if v_org is null then
    raise exception 'HOLIDAY_NO_ORGANIZATION';
  end if;

  v_created := public.holidays_seed_year(v_org, p_year);

  select count(*) into v_total
  from public.holidays
  where organization_id = v_org
    and holiday_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31);

  -- False on a year whose lunar days this script does not know: the screen then tells the operator to add
  -- Tết and Giỗ Tổ by hand rather than the calendar quietly missing the two days that matter most.
  select exists (
    select 1 from public.vietnam_holidays(p_year) v where v.kind = 'TRADITIONAL'
  ) into v_lunar;

  return jsonb_build_object(
    'year', p_year,
    'created', v_created,
    'skipped', greatest(v_total - v_created, 0),
    'hasLunar', v_lunar
  );
end $$;

revoke all on function public.seed_vietnam_holidays(integer) from public, anon;
grant execute on function public.seed_vietnam_holidays(integer) to authenticated;

-- A new tenant starts with this year and the next one, so `/holidays` is never empty for a fresh
-- organization — the same shape SCRUM-58 uses for the shift catalogue. Guarded by `to_regprocedure` so a
-- project that has not run this script cannot fail an organization insert.
create or replace function public.organizations_seed_holidays()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year integer := extract(year from (now() at time zone 'Asia/Bangkok'))::integer;
begin
  if to_regclass('public.holidays') is null
    or to_regprocedure('public.holidays_seed_year(uuid, integer)') is null then
    return new;
  end if;

  perform public.holidays_seed_year(new.id, v_year);
  perform public.holidays_seed_year(new.id, v_year + 1);

  return new;
end $$;

drop trigger if exists organizations_seed_holidays on public.organizations;
create trigger organizations_seed_holidays
  after insert on public.organizations
  for each row execute function public.organizations_seed_holidays();

-- Backfill: every organization that already exists gets the current and the next year. Re-running this
-- script is a no-op on the rows it already wrote.
do $$
declare
  v_org record;
  v_year integer := extract(year from (now() at time zone 'Asia/Bangkok'))::integer;
begin
  for v_org in select id from public.organizations loop
    perform public.holidays_seed_year(v_org.id, v_year);
    perform public.holidays_seed_year(v_org.id, v_year + 1);
  end loop;
end $$;

-- ── 5. Ngày lễ trong công thức lương ────────────────────────────────────────────────────
-- First the column that stores the multiplier: `payslip_work_lines.multiplier` was `numeric(3,2)` — sized
-- for the overtime rate alone (1.00–5.00). A holiday product can exceed 9.99 (×3 with a 1,5 Tăng ca is 4.50 on
-- a default profile, but ×4 with a 5,00 overtime profile is 20.00), and a value that does not fit answers
-- `22003 numeric field overflow` **inside `generate_payslips`** — the whole month would fail to build a draft.
-- Widening the precision changes no reader: the app shows the figure, it never sends one.
alter table public.payslip_work_lines
  alter column multiplier type numeric(5, 2);

-- Then the function. Re-created from SCRUM-94 verbatim in signature and result shape (the generator,
-- `my_pay_estimate` and `payroll_reconcile` all call it, and one of them is a SQL function — so the return
-- type must not change and `create or replace` is the only option). Two additions:
--
--   * `left join public.holidays` on the row's own organization and business day. The organization test is
--     mandatory, not decoration: this function is `security definer`, so RLS is bypassed inside it and an
--     unqualified join would read another tenant's calendar.
--   * the multiplier compounds — a holiday is paid ×3, and a Tăng ca worked on that holiday is ×3 × 1,5 (the
--     overtime multiplier stored on the pay profile). Work on a normal day is exactly what it was.
--
-- A holiday is a *read-time* lookup, like the inferred check-out: nothing is copied onto the attendance row,
-- so removing a wrongly added holiday corrects the next draft instead of leaving a trace in the timesheet.
create or replace function public.payroll_work_lines(p_employee_id uuid, p_start date, p_end date)
returns table (
  attendance_id uuid,
  work_date date,
  shift_name text,
  minutes integer,
  is_overtime boolean,
  hourly_rate bigint,
  multiplier numeric,
  amount bigint,
  counted boolean,
  skip_reason text
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select
      a.id as attendance_id,
      a.work_date,
      s.name as shift_name,
      a.status,
      a.worked_seconds,
      a.check_in_at,
      a.check_out_at,
      (coalesce(s.is_overtime, false) or s.name like 'Tăng ca%' or s.name like 'tăng ca%') as is_overtime,
      case
        when s.id is null or s.start_time is null or s.end_time is null then null
        else greatest(0, extract(epoch from (
          case when s.end_time >= s.start_time
            then s.end_time - s.start_time
            else s.end_time - s.start_time + interval '24 hours'
          end
        ))::integer)
      end as cap_seconds,
      case
        when s.id is null or s.start_time is null or s.end_time is null then null
        when s.end_time = s.start_time then null
        else ((a.work_date + s.end_time) at time zone 'Asia/Bangkok')
          + case when s.end_time < s.start_time then interval '24 hours' else interval '0' end
      end as shift_end_at,
      coalesce(a.resumed_at, a.check_in_at) as segment_start,
      p.hourly_rate,
      p.overtime_multiplier,
      h.coefficient as holiday_coefficient
    from public.attendance a
    left join public.shifts s on s.id = a.shift_id
    left join public.holidays h
      on h.organization_id = a.organization_id
     and h.holiday_date = a.work_date
    left join lateral (
      select pp.hourly_rate, pp.overtime_multiplier
      from public.pay_profiles pp
      where pp.employee_id = a.employee_id and pp.effective_from <= a.work_date
      order by pp.effective_from desc
      limit 1
    ) p on true
    where a.employee_id = p_employee_id
      and a.work_date between p_start and p_end
      and a.check_in_at is not null
  ),
  timed as (
    select b.*,
      case
        when b.check_out_at is not null then b.worked_seconds
        when b.shift_end_at is not null
          and b.shift_end_at <= now()
          and b.shift_end_at > b.segment_start
          then b.worked_seconds
            + greatest(0, floor(extract(epoch from (b.shift_end_at - b.segment_start))))::integer
        else b.worked_seconds
      end as effective_seconds
    from base b
  ),
  judged as (
    select t.*,
      case
        when t.status = 'ABSENT' then 'ABSENT'
        when t.cap_seconds is null then 'NO_SHIFT'
        when t.hourly_rate is null then 'NO_PAY_PROFILE'
        when least(t.effective_seconds, t.cap_seconds) >= 60 then null
        when t.check_out_at is null and t.shift_end_at is not null and t.shift_end_at > now()
          then 'OPEN_SHIFT'
        else 'NO_TIME'
      end as skip_reason
    from timed t
  )
  select
    j.attendance_id,
    j.work_date,
    j.shift_name,
    case when j.skip_reason is null then least(j.effective_seconds, j.cap_seconds) / 60 else 0 end,
    j.is_overtime,
    coalesce(j.hourly_rate, 0)::bigint,
    (
      coalesce(j.holiday_coefficient, 1)
      * case when j.is_overtime then coalesce(j.overtime_multiplier, 1) else 1 end
    )::numeric,
    case when j.skip_reason is null
      then round(
        (least(j.effective_seconds, j.cap_seconds) / 60)::numeric
        * j.hourly_rate
        * coalesce(j.holiday_coefficient, 1)
        * (case when j.is_overtime then j.overtime_multiplier else 1 end)
        / 60
      )::bigint
      else 0
    end,
    (j.skip_reason is null),
    j.skip_reason
  from judged j
  order by j.work_date, j.shift_name;
$$;

-- ── 6. Function privileges ───────────────────────────────────────────────────────────────
-- Unchanged from SCRUM-90/94: an internal helper, callable only from the definer functions.
revoke all on function public.payroll_work_lines(uuid, date, date) from public, anon, authenticated;

-- ── 7. Verification (read-only) ─────────────────────────────────────────────────────────
-- (a) The three doors: `seed_door` must be true, the internal seeder and the anonymous door must be false.
select
  has_function_privilege('authenticated', 'public.seed_vietnam_holidays(integer)', 'execute') as seed_door,
  has_function_privilege('authenticated', 'public.holidays_seed_year(uuid, integer)', 'execute') as internal_door_must_be_false,
  has_function_privilege('anon', 'public.seed_vietnam_holidays(integer)', 'execute') as anon_door_must_be_false;

-- (b) One SELECT policy plus three owner policies, and no policy for `anon`.
select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'holidays'
order by policyname;

-- (c) Each tenant has its own calendar (the backfill above ran for every organization). Two organizations
--     must show their own counts, and no row may carry a null `organization_id`.
-- select organization_id, count(*) as days,
--        min(holiday_date) as first_day, max(holiday_date) as last_day
-- from public.holidays
-- group by organization_id
-- order by organization_id;

-- (d) The calendar of one organization, current year:
-- select h.holiday_date, h.name, h.kind, h.coefficient
-- from public.holidays h
-- where h.organization_id = '<organization uuid>'
--   and h.holiday_date between make_date(extract(year from (now() at time zone 'Asia/Bangkok'))::integer, 1, 1)
--                          and make_date(extract(year from (now() at time zone 'Asia/Bangkok'))::integer, 12, 31)
-- order by h.holiday_date;

-- (e) The money: a ca on a holiday must read ×3, and a Tăng ca on that day ×4,5. Replace the id, and compare
--     a holiday row against a normal one.
-- select work_date, shift_name, minutes, hourly_rate, multiplier, amount, counted, skip_reason
-- from public.payroll_work_lines('<employee uuid>', date '2026-09-01', date '2026-09-30');

-- (f) The multiplier column must have room for the product (expect `numeric(5,2)`).
select attname, format_type(atttypid, atttypmod) as data_type
from pg_attribute
where attrelid = 'public.payslip_work_lines'::regclass
  and attname = 'multiplier';
--
-- After applying this script, open /payroll and press "Tạo bản nháp" again for the affected month: the
-- coefficient is applied when a payslip is built, so an existing DRAFT keeps the old figures until it is
-- rebuilt and a PUBLISHED payslip never changes (void it and generate again). The "Đối soát" tab
-- (SCRUM-99) reports the difference as STALE.




