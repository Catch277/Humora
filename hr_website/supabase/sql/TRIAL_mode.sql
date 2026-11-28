-- ============================================================================
-- TRIAL_mode.sql — Chế độ dùng thử (Landing lead capture + Trial Sandbox Org)
-- ============================================================================
-- Chạy script này trong Supabase Dashboard > SQL Editor (sau các script SCRUM-21,
-- 30, 47, 50, 51, 53, 59, 63, 69, 84, 90).
-- Script hoàn toàn idempotent (an toàn để chạy lại nhiều lần).
--
-- Nội dung:
--   1. Bảng `public.trial_leads` + RPC `public.submit_trial_lead(...)` ghi nhận
--      người dùng thử từ Landing Website, tự động bỏ qua nếu email đã tồn tại.
--   2. Tạo tổ chức dùng thử riêng biệt (`Humora Demo Coffee (Dùng thử)`),
--      tài khoản chủ cửa hàng mặc định (`trial@humoraa.id.vn` / `HumoraTrial@2026`),
--      2 chi nhánh mẫu và 5 nhân viên mẫu.
--   3. Mở ngoại lệ có kiểm soát trong 3 trigger bất biến của payroll CHỈ dành cho
--      tổ chức dùng thử khi `app.trial_reset = 'on'`.
--   4. RPC `public.reset_trial_sandbox()` xóa sạch thao tác của phiên dùng thử trước
--      và khôi phục đúng bộ dữ liệu mẫu ban đầu (ca làm, lịch tuần, chấm công, mức lương).

create extension if not exists pgcrypto with schema extensions;

-- ── 1. Bảng ghi nhận người dùng thử & chống trùng Email ───────────────────────────────────
create table if not exists public.trial_leads (
  id uuid primary key default gen_random_uuid(),
  topic text not null default 'trial',
  full_name text not null,
  email text not null,
  phone text,
  company text,
  employees integer,
  plan text,
  message text,
  source text not null default 'landing',
  created_at timestamptz not null default now(),
  constraint trial_leads_email_check check (char_length(btrim(email)) >= 5),
  constraint trial_leads_name_check check (char_length(btrim(full_name)) >= 2)
);

-- Chống trùng email theo từng chủ đề (dùng thử lại cùng Gmail không lưu trùng,
-- nhưng khách đã dùng thử vẫn có thể gửi thêm yêu cầu Đặt lịch Demo / Nhận báo giá)
drop index if exists public.trial_leads_email_lower_idx;
create unique index if not exists trial_leads_email_topic_idx
  on public.trial_leads (lower(email), topic);

create index if not exists trial_leads_created_at_idx
  on public.trial_leads (created_at desc);

-- Bảo vệ PII: không cho anon/authenticated đọc trực tiếp danh sách email khách hàng
revoke all on table public.trial_leads from public, anon, authenticated;
alter table public.trial_leads enable row level security;

create or replace function public.submit_trial_lead(
  p_topic text default 'trial',
  p_name text default '',
  p_email text default '',
  p_phone text default null,
  p_company text default null,
  p_employees integer default null,
  p_plan text default null,
  p_message text default null,
  p_source text default 'landing'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_topic text := coalesce(nullif(btrim(p_topic), ''), 'trial');
  v_id uuid;
begin
  if char_length(v_name) < 2 then
    raise exception 'LEAD_NAME_REQUIRED' using errcode = '22023';
  end if;

  if v_email = '' or position('@' in v_email) <= 1 then
    raise exception 'LEAD_EMAIL_INVALID' using errcode = '22023';
  end if;

  insert into public.trial_leads (
    topic,
    full_name,
    email,
    phone,
    company,
    employees,
    plan,
    message,
    source
  )
  values (
    v_topic,
    v_name,
    v_email,
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_company, '')), ''),
    case when p_employees is not null and p_employees > 0 then p_employees else null end,
    nullif(btrim(coalesce(p_plan, '')), ''),
    nullif(btrim(coalesce(p_message, '')), ''),
    coalesce(nullif(btrim(p_source), ''), 'landing')
  )
  on conflict (lower(email), topic) do nothing
  returning id into v_id;

  return jsonb_build_object(
    'recorded', v_id is not null,
    'duplicate', v_id is null
  );
end;
$$;

revoke all on function public.submit_trial_lead(text, text, text, text, text, integer, text, text, text)
  from public;
grant execute on function public.submit_trial_lead(text, text, text, text, text, integer, text, text, text)
  to anon, authenticated;

-- ── 2. Ngoại lệ reset CHỈ cho tổ chức dùng thử trong các trigger payroll ──────────────────
create or replace function public.payslips_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Chỉ cho phép reset sạch dữ liệu trong đúng tổ chức dùng thử
  if tg_op = 'DELETE'
    and old.organization_id = '00000000-0000-4000-a000-000000000001'::uuid
    and current_setting('app.trial_reset', true) = 'on' then
    return old;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'DRAFT' then
      raise exception 'PAYSLIP_IMMUTABLE: only a DRAFT payslip can be deleted (void it instead).' using errcode = '42501';
    end if;
    return old;
  end if;

  new.updated_at := now();

  if old.status = 'DRAFT' then
    if new.status not in ('DRAFT', 'PUBLISHED', 'VOID') then
      raise exception 'PAYSLIP_BAD_STATUS' using errcode = '22023';
    end if;
    return new;
  end if;

  if new.organization_id is distinct from old.organization_id
    or new.employee_id is distinct from old.employee_id
    or new.branch_id is distinct from old.branch_id
    or new.period_start is distinct from old.period_start
    or new.period_end is distinct from old.period_end
    or new.regular_minutes is distinct from old.regular_minutes
    or new.overtime_minutes is distinct from old.overtime_minutes
    or new.shifts_counted is distinct from old.shifts_counted
    or new.shifts_skipped is distinct from old.shifts_skipped
    or new.work_amount is distinct from old.work_amount
    or new.other_earnings is distinct from old.other_earnings
    or new.gross_amount is distinct from old.gross_amount
    or new.deduction_amount is distinct from old.deduction_amount
    or new.net_amount is distinct from old.net_amount
    or new.published_at is distinct from old.published_at
    or new.published_by is distinct from old.published_by then
    raise exception 'PAYSLIP_IMMUTABLE: a published payslip cannot be changed (void it and generate again).' using errcode = '42501';
  end if;

  if old.status = 'VOID' and new.status <> 'VOID' then
    raise exception 'PAYSLIP_IMMUTABLE: a voided payslip stays void.' using errcode = '42501';
  end if;
  if old.status = 'PUBLISHED' and new.status not in ('PUBLISHED', 'VOID') then
    raise exception 'PAYSLIP_BAD_STATUS' using errcode = '22023';
  end if;

  return new;
end;
$$;

create or replace function public.payslip_children_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_status text;
  v_org uuid;
  v_payslip uuid := coalesce(new.payslip_id, old.payslip_id);
begin
  select status, organization_id into v_status, v_org
  from public.payslips
  where id = v_payslip;

  if tg_op = 'DELETE'
    and v_org = '00000000-0000-4000-a000-000000000001'::uuid
    and current_setting('app.trial_reset', true) = 'on' then
    return old;
  end if;

  if found and v_status <> 'DRAFT' then
    raise exception 'PAYSLIP_IMMUTABLE: the lines of a published payslip cannot change.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function public.payroll_audit_append_only()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE'
    and old.organization_id = '00000000-0000-4000-a000-000000000001'::uuid
    and current_setting('app.trial_reset', true) = 'on' then
    return old;
  end if;

  raise exception 'PAYROLL_AUDIT_APPEND_ONLY' using errcode = '42501';
end;
$$;

-- ── 3. Khởi tạo Tổ chức dùng thử + Tài khoản mặc định + 5 Nhân viên + 2 Chi nhánh ─────────
do $$
declare
  v_org_id     constant uuid := '00000000-0000-4000-a000-000000000001';
  v_owner_id   constant uuid := '00000000-0000-4000-a000-000000000010';
  v_emp1_id    constant uuid := '00000000-0000-4000-a000-000000000011';
  v_emp2_id    constant uuid := '00000000-0000-4000-a000-000000000012';
  v_emp3_id    constant uuid := '00000000-0000-4000-a000-000000000013';
  v_emp4_id    constant uuid := '00000000-0000-4000-a000-000000000014';
  v_emp5_id    constant uuid := '00000000-0000-4000-a000-000000000015';
  v_branch1_id constant uuid := '00000000-0000-4000-a000-000000000101';
  v_branch2_id constant uuid := '00000000-0000-4000-a000-000000000102';
  v_pw_hash    text := extensions.crypt('HumoraTrial@2026', extensions.gen_salt('bf'));
  v_rec        record;
begin
  -- Tạo tài khoản auth.users + auth.identities cho chủ cửa hàng dùng thử và 5 nhân viên mẫu
  for v_rec in
    select * from (values
      (v_owner_id, 'trial@humoraa.id.vn',         'Chủ cửa hàng (Dùng thử)', 'OWNER',    null::uuid),
      (v_emp1_id,  'minhanh.trial@humoraa.id.vn', 'Nguyễn Minh Anh',         'MANAGER',  v_branch1_id),
      (v_emp2_id,  'hoangnam.trial@humoraa.id.vn','Trần Hoàng Nam',          'EMPLOYEE', v_branch1_id),
      (v_emp3_id,  'thihuong.trial@humoraa.id.vn','Lê Thị Hương',            'EMPLOYEE', v_branch1_id),
      (v_emp4_id,  'quocbao.trial@humoraa.id.vn', 'Phạm Quốc Bảo',           'EMPLOYEE', v_branch2_id),
      (v_emp5_id,  'ngoclinh.trial@humoraa.id.vn','Võ Ngọc Linh',            'EMPLOYEE', v_branch2_id)
    ) as t(uid, email, full_name, role, branch_id)
  loop
    if not exists (select 1 from auth.users where id = v_rec.uid) then
      insert into auth.users (
        id,
        instance_id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at,
        confirmation_token,
        email_change,
        email_change_token_new,
        recovery_token,
        is_sso_user
      )
      values (
        v_rec.uid,
        '00000000-0000-0000-0000-000000000000'::uuid,
        'authenticated',
        'authenticated',
        v_rec.email,
        v_pw_hash,
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', v_rec.full_name),
        now(),
        now(),
        '',
        '',
        '',
        '',
        false
      );
    else
      -- Giữ mật khẩu tài khoản dùng thử luôn khớp cấu hình
      update auth.users
      set encrypted_password = v_pw_hash,
          email_confirmed_at = coalesce(email_confirmed_at, now()),
          updated_at = now()
      where id = v_rec.uid;
    end if;

    if not exists (
      select 1 from auth.identities
      where user_id = v_rec.uid and provider = 'email'
    ) then
      insert into auth.identities (
        id,
        user_id,
        provider_id,
        identity_data,
        provider,
        last_sign_in_at,
        created_at,
        updated_at
      )
      values (
        gen_random_uuid(),
        v_rec.uid,
        v_rec.uid::text,
        jsonb_build_object(
          'sub', v_rec.uid::text,
          'email', v_rec.email,
          'email_verified', true,
          'phone_verified', false
        ),
        'email',
        now(),
        now(),
        now()
      );
    end if;

    -- Đảm bảo có hồ sơ public.users (chưa gán org/branch để tránh FK trước khi tạo org/branch)
    insert into public.users (id, full_name, role, is_active, must_change_password)
    values (v_rec.uid, v_rec.full_name, v_rec.role, true, false)
    on conflict (id) do update
      set full_name = excluded.full_name,
          role = excluded.role,
          is_active = true,
          must_change_password = false;
  end loop;

  -- Tạo Tổ chức dùng thử riêng biệt
  insert into public.organizations (id, name, created_by)
  values (v_org_id, 'Humora Demo Coffee (Dùng thử)', v_owner_id)
  on conflict (id) do update
    set name = excluded.name;

  insert into public.organization_join_codes (organization_id, code, updated_by)
  values (v_org_id, 'DEMO2026', v_owner_id)
  on conflict (organization_id) do nothing;

  -- Đảm bảo danh mục ca làm chuẩn cho tổ chức dùng thử
  insert into public.shifts (name, branch_id, start_time, end_time, organization_id, is_overtime)
  select s.name, null, s.start_time::time, s.end_time::time, v_org_id, s.is_ot
  from (values
    ('Ca sáng',  '08:30', '12:30', false),
    ('Ca chiều', '13:30', '17:30', false),
    ('Tăng ca',  '18:00', '22:00', true),
    ('Nghỉ',     '00:00', '00:00', false)
  ) as s(name, start_time, end_time, is_ot)
  where not exists (
    select 1 from public.shifts existing
    where existing.organization_id = v_org_id
      and existing.name = s.name
      and existing.branch_id is null
  );

  update public.shifts
  set is_overtime = true
  where organization_id = v_org_id and name = 'Tăng ca';

  -- Tạo 2 chi nhánh mẫu thuộc tổ chức dùng thử
  insert into public.branches (id, organization_id, name, address, manager_id, latitude, longitude, attendance_radius)
  values
    (v_branch1_id, v_org_id, 'Chi nhánh Quận 1 (Demo)',  '123 Nguyễn Huệ, Quận 1, TP.HCM',       v_emp1_id, 10.7744, 106.7038, 100),
    (v_branch2_id, v_org_id, 'Chi nhánh Thủ Đức (Demo)', '240 Võ Văn Ngân, TP. Thủ Đức, TP.HCM', v_emp1_id, 10.8506, 106.7719, 100)
  on conflict (id) do update
    set organization_id = excluded.organization_id,
        name = excluded.name,
        address = excluded.address,
        manager_id = excluded.manager_id,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        attendance_radius = excluded.attendance_radius;

  -- Gắn organization_id và branch_id cho chủ cửa hàng và 5 nhân viên mẫu
  update public.users
  set organization_id = v_org_id,
      branch_id = case id
        when v_owner_id then null
        when v_emp1_id  then v_branch1_id
        when v_emp2_id  then v_branch1_id
        when v_emp3_id  then v_branch1_id
        when v_emp4_id  then v_branch2_id
        when v_emp5_id  then v_branch2_id
      end,
      is_active = true,
      must_change_password = false
  where id in (v_owner_id, v_emp1_id, v_emp2_id, v_emp3_id, v_emp4_id, v_emp5_id);
end;
$$;

-- ── 4. Hàm khôi phục dữ liệu mẫu dùng thử (reset về trạng thái ban đầu) ───────────────────
create or replace function public.reset_trial_sandbox()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id     constant uuid := '00000000-0000-4000-a000-000000000001';
  v_owner_id   constant uuid := '00000000-0000-4000-a000-000000000010';
  v_emp1_id    constant uuid := '00000000-0000-4000-a000-000000000011';
  v_emp2_id    constant uuid := '00000000-0000-4000-a000-000000000012';
  v_emp3_id    constant uuid := '00000000-0000-4000-a000-000000000013';
  v_emp4_id    constant uuid := '00000000-0000-4000-a000-000000000014';
  v_emp5_id    constant uuid := '00000000-0000-4000-a000-000000000015';
  v_branch1_id constant uuid := '00000000-0000-4000-a000-000000000101';
  v_branch2_id constant uuid := '00000000-0000-4000-a000-000000000102';

  v_shift_morning   uuid;
  v_shift_afternoon uuid;
  v_shift_overtime  uuid;
  v_shift_off       uuid;

  v_today       date := (now() at time zone 'Asia/Bangkok')::date;
  v_week_start  date := date_trunc('week', (now() at time zone 'Asia/Bangkok')::date)::date;
  v_month_start date := date_trunc('month', (now() at time zone 'Asia/Bangkok')::date)::date;
  v_day         date;
  v_idx         integer;
  v_att_id      uuid;
  v_cin         timestamptz;
  v_cout        timestamptz;
begin
  -- Chỉ tài khoản dùng thử (hoặc SQL Editor khi auth.uid() is null) được quyền gọi
  if auth.uid() is not null and auth.uid() <> v_owner_id then
    raise exception 'TRIAL_RESET_FORBIDDEN' using errcode = '42501';
  end if;

  -- Bật cờ transaction-local cho phép xóa dữ liệu payroll của riêng tổ chức dùng thử
  perform set_config('app.trial_reset', 'on', true);

  -- 1) Xóa toàn bộ dữ liệu phát sinh trong tổ chức dùng thử
  delete from public.payslip_work_lines
  where payslip_id in (select id from public.payslips where organization_id = v_org_id);

  delete from public.payslip_items
  where payslip_id in (select id from public.payslips where organization_id = v_org_id);

  delete from public.payslips where organization_id = v_org_id;
  delete from public.payroll_audit_log where organization_id = v_org_id;
  delete from public.pay_profiles where organization_id = v_org_id;

  if to_regclass('public.demo_pay_salaries') is not null then
    execute 'delete from public.demo_pay_salaries where organization_id = $1' using v_org_id;
  end if;

  delete from public.attendance where organization_id = v_org_id;
  delete from public.shift_assignments where organization_id = v_org_id;

  if to_regclass('public.notifications') is not null then
    delete from public.notifications
    where user_id in (v_owner_id, v_emp1_id, v_emp2_id, v_emp3_id, v_emp4_id, v_emp5_id);
  end if;

  -- 2) Lấy ID danh mục ca chuẩn của tổ chức dùng thử
  select id into v_shift_morning
  from public.shifts
  where organization_id = v_org_id and name = 'Ca sáng' and branch_id is null
  limit 1;

  select id into v_shift_afternoon
  from public.shifts
  where organization_id = v_org_id and name = 'Ca chiều' and branch_id is null
  limit 1;

  select id into v_shift_overtime
  from public.shifts
  where organization_id = v_org_id and name = 'Tăng ca' and branch_id is null
  limit 1;

  select id into v_shift_off
  from public.shifts
  where organization_id = v_org_id and name = 'Nghỉ' and branch_id is null
  limit 1;

  -- 3) Seed lịch làm việc tuần hiện tại (Thứ 2 -> Chủ nhật)
  for v_idx in 0..6 loop
    v_day := v_week_start + v_idx;

    -- Nguyễn Minh Anh (Quản lý CN Quận 1): Ca sáng T2-T7, CN nghỉ
    if v_idx < 6 then
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, note, created_by)
      values (v_org_id, v_emp1_id, v_branch1_id, v_shift_morning, v_day, 'SCHEDULED', 'Trực vận hành ca sáng', v_owner_id);
    else
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, note, created_by)
      values (v_org_id, v_emp1_id, v_branch1_id, v_shift_off, v_day, 'LEAVE', 'Nghỉ định kỳ cuối tuần', v_owner_id);
    end if;

    -- Trần Hoàng Nam (CN Quận 1): Ca sáng T2-T6, Tăng ca T4 & T6
    if v_idx < 5 then
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, created_by)
      values (v_org_id, v_emp2_id, v_branch1_id, v_shift_morning, v_day, 'SCHEDULED', v_owner_id);
    end if;
    if v_idx in (2, 4) then
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, note, created_by)
      values (v_org_id, v_emp2_id, v_branch1_id, v_shift_overtime, v_day, 'SCHEDULED', 'Hỗ trợ cao điểm tối', v_owner_id);
    end if;

    -- Lê Thị Hương (CN Quận 1): Ca chiều T2-T7
    if v_idx < 6 then
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, created_by)
      values (v_org_id, v_emp3_id, v_branch1_id, v_shift_afternoon, v_day, 'SCHEDULED', v_owner_id);
    end if;

    -- Phạm Quốc Bảo (CN Thủ Đức): Ca sáng T2-T6
    if v_idx < 5 then
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, created_by)
      values (v_org_id, v_emp4_id, v_branch2_id, v_shift_morning, v_day, 'SCHEDULED', v_owner_id);
    end if;

    -- Võ Ngọc Linh (CN Thủ Đức): Ca chiều T3-CN
    if v_idx >= 1 then
      insert into public.shift_assignments (organization_id, employee_id, branch_id, shift_id, work_date, status, created_by)
      values (v_org_id, v_emp5_id, v_branch2_id, v_shift_afternoon, v_day, 'SCHEDULED', v_owner_id);
    end if;
  end loop;

  -- 4) Seed dữ liệu chấm công trong tháng hiện tại (tối đa 8 ngày gần nhất trong tháng)
  -- Dùng INSERT (check_out_at = null) rồi UPDATE check_out_at để trigger `attendance_track_worked_time`
  -- tự động tính chính xác `worked_seconds` phục vụ tính lương.
  v_day := greatest(v_month_start, v_today - 7);
  while v_day <= v_today loop
    -- Bỏ qua Chủ nhật để dữ liệu tự nhiên (trừ khi hôm nay là ngày đầu tháng rơi vào CN)
    if extract(isodow from v_day) < 7 or v_day = v_today then
      -- NV1: Nguyễn Minh Anh — Ca sáng đúng giờ, đã duyệt
      v_cin  := (v_day::text || ' 08:25:00+07')::timestamptz;
      v_cout := (v_day::text || ' 12:32:00+07')::timestamptz;
      insert into public.attendance (
        organization_id, employee_id, branch_id, shift_id, work_date,
        check_in_at, check_out_at, check_in_latitude, check_in_longitude,
        status, verified_by, verified_at
      ) values (
        v_org_id, v_emp1_id, v_branch1_id, v_shift_morning, v_day,
        v_cin, null, 10.7745, 106.7039,
        'ON_TIME',
        case when v_day < v_today then v_owner_id else null end,
        case when v_day < v_today then v_cout + interval '15 minutes' else null end
      ) returning id into v_att_id;
      update public.attendance set check_out_at = v_cout where id = v_att_id;

      -- NV2: Trần Hoàng Nam — Ca sáng (đi trễ nhẹ ngày hôm qua kèm khiếu nại để dùng thử duyệt công)
      v_cin  := case when v_day = v_today - 1
                     then (v_day::text || ' 08:48:00+07')::timestamptz
                     else (v_day::text || ' 08:28:00+07')::timestamptz end;
      v_cout := (v_day::text || ' 12:30:00+07')::timestamptz;
      insert into public.attendance (
        organization_id, employee_id, branch_id, shift_id, work_date,
        check_in_at, check_out_at, check_in_latitude, check_in_longitude,
        status, complaint, complaint_at, verified_by, verified_at
      ) values (
        v_org_id, v_emp2_id, v_branch1_id, v_shift_morning, v_day,
        v_cin, null, 10.7743, 106.7037,
        case when v_day = v_today - 1 then 'LATE' else 'ON_TIME' end,
        case when v_day = v_today - 1 then 'Kẹt xe ngã tư Đồng Khởi, đã báo quản lý trước ca.' else null end,
        case when v_day = v_today - 1 then v_cin + interval '10 minutes' else null end,
        case when v_day < v_today - 1 then v_owner_id else null end,
        case when v_day < v_today - 1 then v_cout + interval '20 minutes' else null end
      ) returning id into v_att_id;
      update public.attendance set check_out_at = v_cout where id = v_att_id;

      -- NV3: Lê Thị Hương — Ca chiều đúng giờ
      v_cin  := (v_day::text || ' 13:26:00+07')::timestamptz;
      v_cout := (v_day::text || ' 17:34:00+07')::timestamptz;
      insert into public.attendance (
        organization_id, employee_id, branch_id, shift_id, work_date,
        check_in_at, check_out_at, check_in_latitude, check_in_longitude,
        status, verified_by, verified_at
      ) values (
        v_org_id, v_emp3_id, v_branch1_id, v_shift_afternoon, v_day,
        v_cin, null, 10.7746, 106.7040,
        'ON_TIME',
        case when v_day < v_today then v_owner_id else null end,
        case when v_day < v_today then v_cout + interval '10 minutes' else null end
      ) returning id into v_att_id;
      update public.attendance set check_out_at = v_cout where id = v_att_id;

      -- NV4: Phạm Quốc Bảo (CN Thủ Đức) — Ca sáng
      v_cin  := (v_day::text || ' 08:27:00+07')::timestamptz;
      v_cout := (v_day::text || ' 12:31:00+07')::timestamptz;
      insert into public.attendance (
        organization_id, employee_id, branch_id, shift_id, work_date,
        check_in_at, check_out_at, check_in_latitude, check_in_longitude,
        status, verified_by, verified_at
      ) values (
        v_org_id, v_emp4_id, v_branch2_id, v_shift_morning, v_day,
        v_cin, null, 10.8507, 106.7718,
        'ON_TIME',
        case when v_day < v_today then v_owner_id else null end,
        case when v_day < v_today then v_cout + interval '15 minutes' else null end
      ) returning id into v_att_id;
      update public.attendance set check_out_at = v_cout where id = v_att_id;

      -- NV5: Võ Ngọc Linh (CN Thủ Đức) — Ca chiều
      v_cin  := (v_day::text || ' 13:29:00+07')::timestamptz;
      v_cout := (v_day::text || ' 17:32:00+07')::timestamptz;
      insert into public.attendance (
        organization_id, employee_id, branch_id, shift_id, work_date,
        check_in_at, check_out_at, check_in_latitude, check_in_longitude,
        status, verified_by, verified_at
      ) values (
        v_org_id, v_emp5_id, v_branch2_id, v_shift_afternoon, v_day,
        v_cin, null, 10.8505, 106.7720,
        'ON_TIME',
        case when v_day < v_today then v_owner_id else null end,
        case when v_day < v_today then v_cout + interval '12 minutes' else null end
      ) returning id into v_att_id;
      update public.attendance set check_out_at = v_cout where id = v_att_id;
    end if;

    v_day := v_day + 1;
  end loop;

  -- 5) Seed mức lương (pay_profiles) để trang Tính lương hoạt động ngay lập tức
  insert into public.pay_profiles (
    organization_id, employee_id, hourly_rate, overtime_multiplier, fixed_allowance, effective_from, note, created_by
  ) values
    (v_org_id, v_emp1_id, 55000, 1.50, 1000000, v_month_start, 'Mức lương mẫu — Quản lý chi nhánh', v_owner_id),
    (v_org_id, v_emp2_id, 38000, 1.50,  400000, v_month_start, 'Mức lương mẫu — Pha chế',           v_owner_id),
    (v_org_id, v_emp3_id, 36000, 1.50,  350000, v_month_start, 'Mức lương mẫu — Thu ngân',          v_owner_id),
    (v_org_id, v_emp4_id, 40000, 1.50,  450000, v_month_start, 'Mức lương mẫu — Pha chế trưởng',    v_owner_id),
    (v_org_id, v_emp5_id, 35000, 1.50,  300000, v_month_start, 'Mức lương mẫu — Phục vụ',           v_owner_id);

  -- Nếu đang chạy dưới phiên đăng nhập của tài khoản dùng thử, tạo sẵn phiếu lương nháp tháng hiện tại
  if auth.uid() = v_owner_id and to_regprocedure('public.generate_payslips(date)') is not null then
    begin
      perform public.generate_payslips(v_month_start);
    exception when others then
      -- Không làm gián đoạn quá trình đăng nhập nếu có ràng buộc phát sinh
      null;
    end;
  end if;
end;
$$;

revoke all on function public.reset_trial_sandbox() from public, anon;
grant execute on function public.reset_trial_sandbox() to authenticated;

-- Chạy seed lần đầu ngay khi apply script
select public.reset_trial_sandbox();
