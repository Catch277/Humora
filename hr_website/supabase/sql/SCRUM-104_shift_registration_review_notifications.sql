-- SCRUM-104: đăng ký ca phải được quản lý/chủ sở hữu duyệt — thông báo cho cả hai phía.
--
-- The approval gate itself already exists and is deliberately *not* re-implemented here:
--   * `shift_registrations_insert_own` (SCRUM-23) forces `status = 'PENDING'`, `employee_id = auth.uid()`
--     and `branch_id = current_branch_id()`, so a self-registration can never be born approved;
--   * `review_shift_registration` (SCRUM-23) is the only thing that writes a `shift_assignments` row for
--     one — and /schedules reads `shift_assignments` only, so a pending registration cannot appear on
--     the schedule by construction. A ca a manager arranges with "Xếp ca" (`POST /api/schedules`) is
--     `SCHEDULED` immediately and is never pending.
--
-- What was missing is the other half of the loop: a pending row is a question, and the person who has
-- to answer it was never told. The inbox is the only surface a fan-out writes, so this script adds the
-- two notifications of that conversation:
--
--   * INSERT (PENDING)   → the branch head and every owner: "… đăng ký … ngày … tại …"
--   * PENDING → REJECTED → the employee, carrying the reason
--   * PENDING → APPROVED → deliberately nothing: the `shift_assignments` trigger (SCRUM-71) already
--     tells the employee "Bạn được xếp ca làm việc", and two bells for one decision is noise.
--
-- Run after SCRUM-23 (shift_registrations) and after SCRUM-70/71 (notify_user, notify_users and the
-- display helpers). It adds no column and changes no policy, so app and SQL can ship in either order —
-- without SCRUM-70 every guarded call below is a no-op instead of a 500 on each registration.

do $$
begin
  if to_regclass('public.shift_registrations') is null then
    raise exception 'SCRUM-104: run SCRUM-23_shift_registration_swap.sql first (shift_registrations).';
  end if;
end $$;

-- ── 1. The trigger function ──────────────────────────────────────────────────────────────────
-- `security definer` for the same reason as SCRUM-70/71/72: the request-scoped client is bound by
-- `auth.uid() = user_id`, so it cannot insert another member's row — the trigger can, and it shares the
-- statement's transaction, which is what makes a rolled-back registration leave no phantom bell.
create or replace function public.notify_shift_registration_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
  v_recipients uuid[];
begin
  if tg_op = 'INSERT' then
    -- A self-registration is always PENDING (the INSERT policy says so). A row written any other way —
    -- the SQL editor, a future importer — is not a request anybody has to answer.
    if new.status <> 'PENDING' then
      return new;
    end if;

    v_title := 'Đăng ký ca cần duyệt';
    v_body := format(
      '%s đăng ký %s ngày %s tại %s.',
      -- The name of the person who filed it: at INSERT time that *is* the actor, and passing the id
      -- explicitly keeps the sentence right when the SQL editor writes the row (`auth.uid()` is null).
      public.notification_actor_name(new.employee_id),
      public.notification_shift_phrase(new.shift_id),
      public.notification_date_label(new.work_date),
      public.notification_branch_name(new.branch_id)
    );

    begin
      if to_regprocedure('public.notify_users(uuid[],text,text,text,text,uuid,interval)') is not null
         and to_regprocedure('public.organization_owner_ids(uuid)') is not null
         and to_regprocedure('public.branch_manager_ids(uuid)') is not null
         and to_regprocedure('public.without_user(uuid[],uuid)') is not null then
        -- The branch head decides (SCRUM-61) and every owner can (SCRUM-23), so a branch nobody heads
        -- still reaches a person. The employee is removed from the set — nobody is told about their
        -- own click, which is also why they hear about it later as duyệt / từ chối.
        v_recipients := public.without_user(
          public.organization_owner_ids(new.organization_id)
            || public.branch_manager_ids(new.branch_id),
          new.employee_id
        );

        perform public.notify_users(
          v_recipients,
          v_title,
          v_body,
          'SHIFT_REGISTRATION_CREATED',
          'shift_registration',
          new.id
        );
      end if;
    exception when others then
      -- Same rule as SCRUM-76: a notification must never be able to refuse the registration itself.
      raise warning 'notify_shift_registration_event: could not store the pending notice for %: %',
        new.id, sqlerrm;
    end;

    return new;
  end if;

  -- The decision. Approval stores no second row (see the header), so this branch only ever covers a
  -- rejection — and only the transition into REJECTED, so an unrelated update of the row does not ring
  -- the same bell twice.
  if new.status = 'REJECTED' and old.status is distinct from 'REJECTED' then
    v_title := 'Đăng ký ca bị từ chối';
    v_body := format(
      '%s đã từ chối %s ngày %s. Lý do: %s.',
      public.notification_actor_name(coalesce(new.reviewed_by, v_actor)),
      public.notification_shift_phrase(new.shift_id),
      public.notification_date_label(new.work_date),
      coalesce(nullif(btrim(coalesce(new.reject_reason, '')), ''), 'không ghi lý do')
    );

    begin
      if to_regprocedure('public.notify_user(uuid,text,text,text,text,uuid,interval)') is not null then
        -- A direct recipient: this person is not filtered as inactive, because a decision about their
        -- own registration is a message they still deserve (same rule as SCRUM-70's direct sends).
        perform public.notify_user(
          new.employee_id,
          v_title,
          v_body,
          'SHIFT_REGISTRATION_REJECTED',
          'shift_registration',
          new.id
        );
      end if;
    exception when others then
      raise warning 'notify_shift_registration_event: could not store the rejection of %: %',
        new.id, sqlerrm;
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists shift_registrations_notify on public.shift_registrations;
create trigger shift_registrations_notify
  after insert or update of status on public.shift_registrations
  for each row
  execute function public.notify_shift_registration_event();

-- ── 2. Internal only ────────────────────────────────────────────────────────────────────────
-- PostgREST exposes every function in `public` as an RPC, and a trigger function called that way would
-- run without a row. Same revoke as SCRUM-70 §6 and SCRUM-103.
revoke all on function public.notify_shift_registration_event() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.notify_shift_registration_event() from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.notify_shift_registration_event() from authenticated';
  end if;
end $$;
-- ── 3. Verification ─────────────────────────────────────────────────────────────────────────
-- (a) The trigger is attached: one row, `tgenabled = 'O'`.
select tgname, tgenabled
from pg_trigger
where tgrelid = 'public.shift_registrations'::regclass
  and tgname = 'shift_registrations_notify';

-- (b) The backlog this queue exists to clear: registrations nobody answered. They are *not* on the
-- schedule (an unapproved row has no assignment), so this is what to work through on /schedules. A row
-- whose ca has already ended can no longer be approved — `shift_assignments_block_past` (SCRUM-81)
-- refuses the assignment it would create — so it should be rejected with a reason.
select
  r.work_date,
  r.status,
  u.full_name as employee,
  s.name as shift,
  r.created_at
from public.shift_registrations r
join public.users u on u.id = r.employee_id
join public.shifts s on s.id = r.shift_id
where r.status = 'PENDING'
order by r.work_date, r.created_at;

-- (c) An end-to-end proof that deletes itself: file one registration far in the future, count the
-- notifications the trigger stored, then remove both. The block is a single statement, so a failure
-- rolls the demo back instead of leaving a fake đăng ký behind.
do $$
declare
  v_employee uuid;
  v_branch uuid;
  v_organization uuid;
  v_shift uuid;
  v_registration uuid;
  v_notified int;
begin
  select u.id, u.branch_id, u.organization_id
    into v_employee, v_branch, v_organization
  from public.users u
  where u.branch_id is not null
    and public.normalized_role(u.role) = 'EMPLOYEE'
    and coalesce(u.is_active, true)
  order by u.created_at
  limit 1;

  if v_employee is null then
    raise notice 'SCRUM-104: no active employee with a branch — file a registration by hand to test the fan-out.';
  else
    -- A template with real hours (`Nghỉ` is 00:00–00:00 and cannot be worked). `to_jsonb` reads
    -- `is_active` without making this script depend on SCRUM-85 having been applied.
    select s.id
      into v_shift
    from public.shifts s
    where s.organization_id = v_organization
      and s.start_time is not null
      and s.end_time is not null
      and s.start_time <> s.end_time
      and coalesce((to_jsonb(s) ->> 'is_active')::boolean, true)
    order by s.name
    limit 1;

    if v_shift is null then
      raise notice 'SCRUM-104: this organization has no working ca yet — run SCRUM-58/84 first.';
    else
      -- 400 days out, so the row cannot collide with a real registration (the live unique index covers
      -- `(employee_id, work_date, shift_id)`). `organization_id` is stated explicitly: its default is
      -- `current_organization_id()`, which reads `auth.uid()` — null in the SQL editor, and a row with a
      -- null organization would reach no recipient and look like a broken fan-out.
      insert into public.shift_registrations
        (organization_id, employee_id, branch_id, shift_id, work_date, status)
      values
        (v_organization, v_employee, v_branch, v_shift,
         (now() at time zone 'Asia/Bangkok')::date + 400, 'PENDING')
      returning id into v_registration;

      select count(*)
        into v_notified
      from public.notifications n
      where n.related_entity_id = v_registration
        and n.type = 'SHIFT_REGISTRATION_CREATED';

      delete from public.notifications n where n.related_entity_id = v_registration;
      delete from public.shift_registrations r where r.id = v_registration;

      if v_notified > 0 then
        raise notice 'SCRUM-104: OK — a pending registration notified % manager(s)/owner(s); the test rows were deleted.', v_notified;
      else
        raise warning 'SCRUM-104: FAILED — no notification was stored. Check that SCRUM-70/71 are applied and that this organization has an owner or a branch head.';
      end if;
    end if;
  end if;
exception when others then
  raise warning 'SCRUM-104: the self-check could not run (% — %). Nothing was left behind.', sqlstate, sqlerrm;
end $$;

