import { normalizeRole } from "@/lib/domain/roles";
import type { MessageKey, Translate } from "@/lib/i18n/translate";
import { translateVi } from "@/lib/i18n/translate";

/**
 * What a role is allowed to do, and which screen that ability belongs to (SCRUM-59).
 *
 * One table drives all three layers of the app:
 *
 * - `proxy.ts` bounces a deep link the role may not open (`canAccessScreen`),
 * - the sidebar only renders the links the role may open,
 * - a page hides the controls behind `useProfile().can("…")`,
 * - a route handler refuses the call with `403` before it reaches the use case.
 *
 * The database repeats the same rules in RLS (`is_organization_manager()` / `is_organization_owner()`),
 * so a capability added here without a matching policy — or the other way round — is a bug in one of
 * the two places, never a hole: the narrowest of the two wins.
 */
export const CAPABILITIES = [
  /** The dashboard, the notifications screen and the AI assistant: every signed-in member. */
  "dashboard:view",
  "notification:view",
  "knowledge:view",
  /** Own requests / own shifts — every member, narrowed to own rows by RLS. */
  "request:view",
  /**
   * File one's own đơn (SCRUM-41). Every member holds it *except the organization's `OWNER`* (SCRUM-63):
   * they stand above the approval chain, so `/requests` offers them no "Tạo đơn" and
   * `POST /api/requests` answers `403` for them. `requests_insert_own` still keeps every stored row
   * its author's own.
   */
  "request:create",
  "schedule:view",
  /**
   * Clock in / clock out (SCRUM-68). Every member holds it *except the organization's `OWNER`*: they
   * stand above the operation, so `/check-in` offers them no button and both check-in endpoints answer
   * `403`. The use case repeats the rule and `attendance_insert_own` refuses the row in the database.
   */
  "attendance:checkin",
  /**
   * One's own passkeys (SCRUM-79): `/security` is where a member turns Face ID quick login on for the
   * device they are using. It grants no row and no branch — the credential lives in Supabase Auth, which
   * scopes every passkey call to the signed-in caller — so every role holds it (see
   * `EMPLOYEE_CAPABILITIES`, which carries the row the other two inherit).
   */
  "security:manage",

  /**
   * Bảng lương của chính mình (SCRUM-90): phiếu đã phát hành và "thu nhập tạm tính" giữa tháng. Every role
   * holds it, because everybody except the owner is paid through a payslip — and RLS decides which rows
   * exist (`payslips_select`: `employee_id = auth.uid() and status = 'PUBLISHED'`). The money itself is
   * `payroll:manage`, which only the owner holds.
   */
  "payroll:view",

  /** Manager: run the operation. */
  "revenue:manage",
  "report:view",
  "employee-status:view",
  /**
   * The Bảng công review screen (SCRUM-21). Manager-only since SCRUM-68: an employee's own timesheet is
   * `/check-in`, which reads `/api/attendance` under the same RLS, so the review screen — geofence
   * verdict, sửa giờ, xử lý khiếu nại, xác nhận — is not theirs to open. Hidden rather than read-only
   * because every action on it needs `attendance:review` anyway.
   */
  "attendance:view",
  "request:review",
  "schedule:manage",
  "attendance:review",
  "facility:manage",
  "branch:view",
  /** Edit the branch you are the chi nhánh trưởng of (SCRUM-61); the use case narrows it to that one. */
  "branch:update",
  /** The staff directory (SCRUM-24) as a data source for the schedule/branch pickers. */
  "directory:view",
  /** Owner only. */
  "branch:manage",
  "staff:manage",
  "organization:manage",
  /**
   * The money itself (SCRUM-90): set a rate, generate the drafts, publish them, add a khoản mục, void a
   * payslip. Owner only — `payroll_require_owner()` answers `403` for every other role, and the rates tab on
   * `/payroll` is rendered only for a caller who holds this.
   */
  "payroll:manage",
  /**
   * Khách hàng & hợp đồng (SCRUM-101, C3/C4): the customer book, the contract money and the Gmail log.
   * Owner-only because it holds commercial data (who pays what), and `customers_owner_all` /
   * `customer_contracts_owner_all` repeat the rule in the database.
   */
  "customer:manage",
  /**
   * Bảo hành, bảo trì và nhắc việc (SCRUM-102, C5). A separate capability from `customer:manage` so the two
   * screens can be granted differently later; today both are the owner's.
   */
  "maintenance:manage",
  /**
   * Lịch ngày lễ (SCRUM-114). Reading is every member's: a holiday is public information, and it is the day
   * a ca is paid ×3 — an employee holding `holiday:view` is what lets the payroll drawer name that day.
   * Writing it (`holiday:manage`, below) changes money, so it is the owner's.
   */
  "holiday:view",
  "holiday:manage",
] as const;


export type Capability = (typeof CAPABILITIES)[number];

const EMPLOYEE_CAPABILITIES: readonly Capability[] = [
  "dashboard:view",
  "notification:view",
  "knowledge:view",
  "request:view",
  "request:create",
  "schedule:view",
  // Every role holds `security:manage` too (SCRUM-79): a passkey belongs to the account, not to a job, so
  // an owner and a manager turn Face ID on for themselves exactly like an employee does.
  "security:manage",
  // His own payslip (SCRUM-90). RLS narrows `payslips` to `employee_id = auth.uid() and status =
  // 'PUBLISHED'`, so a DRAFT reaches nobody but the owner of the organization.
  "payroll:view",
  // The holiday calendar (SCRUM-114) is readable by every member and writable by nobody but the owner: it is
  // how a ×3 day is explained on the payslip, so hiding it from the staff would hide the reason for the pay.
  "holiday:view",

  // An employee does **not** hold `attendance:view` (SCRUM-68): the review screen is the manager's, and
  // their own timesheet lives on `/check-in` (30-day history, same `/api/attendance` under RLS).
  // Everybody below the owner clocks in though; see `OWNER_CAPABILITIES` for the exception.
  "attendance:checkin",
];

const MANAGER_CAPABILITIES: readonly Capability[] = [
  ...EMPLOYEE_CAPABILITIES,
  "revenue:manage",
  "report:view",
  "employee-status:view",
  "request:review",
  "schedule:manage",
  // Bảng công review (SCRUM-21) — the employee half of this capability was removed by SCRUM-68.
  "attendance:view",
  "attendance:review",
  "facility:manage",
  "branch:view",
  "branch:update",
  "directory:view",
];

/**
 * The owner may do everything a manager may, plus own the organization: its branches, its staff
 * accounts and its settings. Written as an extension so a capability added to `MANAGER` can never
 * be forgotten for `OWNER` — with two deliberate exceptions, both describing the same idea (the owner
 * sits above the day-to-day operation): they do not *file* đơn (SCRUM-63), and they do not *clock in*
 * (SCRUM-68). `ReviewRequestUseCase` still allows an owner to decide their own legacy request; the
 * screens and the APIs simply no longer offer those two actions.
 */
const OWNER_CAPABILITIES: readonly Capability[] = [
  ...MANAGER_CAPABILITIES.filter(
    (capability) =>
      capability !== "request:create" && capability !== "attendance:checkin",
  ),
  "branch:manage",
  "staff:manage",
  "organization:manage",
  /**
   * Đơn giá giờ, sinh phiếu, phát hành, huỷ phiếu (SCRUM-90). Owner-only, and deliberately NOT inherited by
   * the manager level: `payroll_require_owner()` refuses every write for anybody else, so a manager link on
   * `/payroll` would only be a button that answers `403`.
   */
  "payroll:manage",
  /**
   * The holiday calendar (SCRUM-114). Owner-only, and deliberately not inherited by the manager level: a
   * holiday row decides what a payslip pays, and `holidays_insert_owner` / `_update_owner` / `_delete_owner`
   * repeat that in the database, so a manager's button could only answer `403`.
   */
  "holiday:manage",
  // SCRUM-101/102: the CRM and its warranty screen. Owner-only — a manager runs the coffee-shop operation,
  // not the software contracts the organization sells.
  "customer:manage",
  "maintenance:manage",
];

const ROLE_CAPABILITIES: Readonly<Record<string, ReadonlySet<string>>> = {
  EMPLOYEE: new Set<string>(EMPLOYEE_CAPABILITIES),
  MANAGER: new Set<string>(MANAGER_CAPABILITIES),
  OWNER: new Set<string>(OWNER_CAPABILITIES),
};

/**
 * A `security definer` RPC cannot be reached with a role the app does not know, and an account whose
 * profile row is missing answers `false` rather than throwing while a page renders.
 */
export function can(role: string | null | undefined, capability: Capability): boolean {
  return ROLE_CAPABILITIES[normalizeRole(role)]?.has(capability) ?? false;
}

/**
 * Every screen of the shell with the capability it needs, in the order the sidebar shows them.
 * `/organization` is in the table because it is gated like the others even though it is reached
 * from the organization card rather than from a navigation link (SCRUM-51).
 */
export const SCREEN_ACCESS: readonly { path: string; capability: Capability }[] = [
  { path: "/", capability: "dashboard:view" },
  { path: "/branches", capability: "branch:view" },
  { path: "/facilities", capability: "facility:manage" },
  { path: "/revenue", capability: "revenue:manage" },
  { path: "/requests", capability: "request:view" },
  { path: "/schedules", capability: "schedule:view" },
  { path: "/employee-status", capability: "employee-status:view" },
  // SCRUM-68 sits next to the timesheet it feeds: `/check-in` is where a ca is started and closed,
  // `/attendance` is where a manager reviews the rows that come out of it.
  { path: "/check-in", capability: "attendance:checkin" },
  { path: "/attendance", capability: "attendance:view" },
  // SCRUM-90 follows the timesheet it pays for: `/check-in` writes the hours, `/attendance` reviews them and
  // `/payroll` turns them into money. Every role opens it; only the owner sees the rates tab and the buttons.
  { path: "/payroll", capability: "payroll:view" },
  // SCRUM-114: the calendar a payslip is paid against. Every role opens it; the buttons (add / edit / delete /
  // "Tạo lịch chuẩn") are hidden behind `holiday:manage`, which only the owner holds.
  { path: "/holidays", capability: "holiday:view" },

  { path: "/staff", capability: "staff:manage" },
  { path: "/reports", capability: "report:view" },
  { path: "/notifications", capability: "notification:view" },
  { path: "/chat", capability: "knowledge:view" },
  { path: "/organization", capability: "organization:manage" },
  // SCRUM-111: the owner's line to the platform. Same capability as `/organization` — it is the same
  // account (`OWNER`) asking about the same contract — and the API repeats it with
  // `requireCapability("organization:manage")`.
  { path: "/support", capability: "organization:manage" },
  // SCRUM-101/102: the customer book and the warranty/reminder queue. Both owner-only; the sidebar drops
  // them for a manager and an employee exactly like it drops `/staff`.
  { path: "/customers", capability: "customer:manage" },
  { path: "/maintenance", capability: "maintenance:manage" },
  // SCRUM-79 sits at the end on purpose: it is an account setting rather than a daily destination, and
  // the order here is only what `firstAccessiblePath` walks — the sidebar has its own list.
  { path: "/security", capability: "security:manage" },

];

/**
 * Paths outside the table (login, register, onboarding, change-password) are not the shell's
 * business: `proxy.ts` already decides who may see those, so an unknown path is allowed here.
 */
export function canAccessScreen(
  role: string | null | undefined,
  pathname: string,
): boolean {
  const screen = SCREEN_ACCESS.find((entry) => entry.path === pathname);

  return screen ? can(role, screen.capability) : true;
}

/**
 * Where an account that may not open the current screen should land instead. Falls back to the
 * dashboard, which every role may open.
 */
export function firstAccessiblePath(role: string | null | undefined): string {
  const screen = SCREEN_ACCESS.find((entry) => can(role, entry.capability));

  return screen?.path ?? "/";
}

/**
 * The dictionary keys of `users.role`; the single copy the header, the pages and the search render. The
 * copy itself lives in `lib/i18n/messages/*`, because three screens plus quick search show the same three
 * labels and a second hand-written table is what drifts.
 */
export const ROLE_KEYS: Readonly<Record<string, MessageKey>> = {
  OWNER: "role.owner",
  MANAGER: "role.manager",
  EMPLOYEE: "role.employee",
};

/**
 * The label of a role.
 *
 * `t` is optional and **last**, the shape every shared label helper uses: a component passes
 * `useLocale().t`, while a caller without a provider — or a screen that has not been migrated yet —
 * receives the Vietnamese wording from the dictionary's source locale, exactly what this function
 * returned before the label moved into `lib/i18n/messages/*`.
 */
export function roleLabel(
  role: string | null | undefined,
  t: Translate = translateVi,
): string {
  const normalized = normalizeRole(role);
  const key = ROLE_KEYS[normalized];

  return key ? t(key) : normalized || "—";
}
