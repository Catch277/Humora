import type { Notification } from "@/lib/domain/entities/Notification";
import { translateVi, type MessageKey, type Translate } from "@/lib/i18n/translate";

/**
 * The notification vocabulary (SCRUM-70/71/72).
 *
 * The `type` a notification carries is a machine code written by a database trigger
 * (`supabase/sql/SCRUM-70_notifications_fanout.sql` and the two scripts after it), and the copy of
 * the message lives with the trigger that emits it. This file is the one place the *screen* learns
 * what those codes mean: their Vietnamese label, the group a user may filter by, and where the row
 * links to.
 *
 * It mirrors `REQUEST_TYPES` in the way the repository mirrors `requests_request_type_check`: the
 * list is duplicated on purpose, because a trigger cannot import TypeScript and the app must not
 * guess. Adding a type means adding it here *and* in the script that emits it — a code this file
 * does not know still renders (with its raw text and a neutral icon), so a database that is one
 * script ahead never breaks the inbox.
 */
export const NOTIFICATION_CATEGORIES = [
  "revenue",
  "requests",
  "schedule",
  "attendance",
  "staff",
  "branch",
  "facility",
  "organization",
  // Lương (SCRUM-90): a payslip being published and an employee disputing one. Both are money, so they get
  // their own chip instead of hiding among "Chấm công" — the reader who mutes timesheet noise still wants
  // to hear about pay.
  "payroll",
  // Khách hàng (SCRUM-107): a demo request filed through the landing form. It is commercial data like the
  // CRM tabs it lands in, so it is its own group rather than a corner of "Tổ chức".
  "customers",
  // Nền tảng (SCRUM-109/110/111): a question from the landing form and a support thread between an
  // organization and the platform. Only platform admins receive the first two, which is why they get a group
  // of their own instead of hiding among a tenant's chips.
  "platform",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const CATEGORY_KEYS: Readonly<Record<NotificationCategory, MessageKey>> = {
  revenue: "notificationCategory.revenue",
  requests: "notificationCategory.requests",
  schedule: "notificationCategory.schedule",
  attendance: "notificationCategory.attendance",
  staff: "notificationCategory.staff",
  branch: "notificationCategory.branch",
  facility: "notificationCategory.facility",
  organization: "notificationCategory.organization",
  payroll: "notificationCategory.payroll",
  customers: "notificationCategory.customers",
  platform: "notificationCategory.platform",
};

/**
 * The Vietnamese label of each group, read from the dictionary's source locale.
 *
 * It stays a value because `/notifications` renders it directly and that screen has its own migration
 * pass; nothing is duplicated by keeping it, since the copy *is* the `vi` entry of the key — the two can
 * no longer drift the way a second hand-written table would.
 */
export const CATEGORY_LABELS: Readonly<Record<NotificationCategory, string>> = {
  revenue: translateVi(CATEGORY_KEYS.revenue),
  requests: translateVi(CATEGORY_KEYS.requests),
  schedule: translateVi(CATEGORY_KEYS.schedule),
  attendance: translateVi(CATEGORY_KEYS.attendance),
  staff: translateVi(CATEGORY_KEYS.staff),
  branch: translateVi(CATEGORY_KEYS.branch),
  facility: translateVi(CATEGORY_KEYS.facility),
  organization: translateVi(CATEGORY_KEYS.organization),
  payroll: translateVi(CATEGORY_KEYS.payroll),
  customers: translateVi(CATEGORY_KEYS.customers),
  platform: translateVi(CATEGORY_KEYS.platform),
};

export interface NotificationTypeMeta {
  /**
   * The dictionary key of the label. The Vietnamese headline the trigger stores as `title` is the `vi`
   * entry of that key (see `lib/i18n/labels.ts` for why the vocabulary holds keys and not strings).
   */
  key: MessageKey;
  category: NotificationCategory;
}

export const NOTIFICATION_TYPES: Readonly<Record<string, NotificationTypeMeta>> = {
  // ── Doanh thu (SCRUM-71) ─────────────────────────────────────────────────────────────────
  REVENUE_OPENED: { key: "notificationType.revenueOpened", category: "revenue" },
  REVENUE_CLOSED: { key: "notificationType.revenueClosed", category: "revenue" },
  REVENUE_DIFF: { key: "notificationType.revenueDiff", category: "revenue" },

  // ── Đơn từ ───────────────────────────────────────────────────────────────────────────────
  REQUEST_CREATED: { key: "notificationType.requestCreated", category: "requests" },
  REQUEST_APPROVED: { key: "notificationType.requestApproved", category: "requests" },
  REQUEST_REJECTED: { key: "notificationType.requestRejected", category: "requests" },
  REQUEST_REVIEWED: { key: "notificationType.requestReviewed", category: "requests" },

  // ── Lịch làm việc ────────────────────────────────────────────────────────────────────────
  SHIFT_ASSIGNED: { key: "notificationType.shiftAssigned", category: "schedule" },
  SHIFT_CHANGED: { key: "notificationType.shiftChanged", category: "schedule" },
  SHIFT_REMOVED: { key: "notificationType.shiftRemoved", category: "schedule" },
  SHIFT_LEAVE: { key: "notificationType.shiftLeave", category: "schedule" },
  // SCRUM-104: a self-registration ("Tự đăng ký ca mở") is a question a manager has to answer — the
  // assignment only exists once it is approved — so the bell is what turns a pending row into a task.
  SHIFT_REGISTRATION_CREATED: {
    key: "notificationType.shiftRegistrationCreated",
    category: "schedule",
  },
  SHIFT_REGISTRATION_REJECTED: {
    key: "notificationType.shiftRegistrationRejected",
    category: "schedule",
  },

  // ── Chấm công ────────────────────────────────────────────────────────────────────────────
  ATTENDANCE_LATE: { key: "notificationType.attendanceLate", category: "attendance" },
  ATTENDANCE_OUTSIDE: { key: "notificationType.attendanceOutside", category: "attendance" },
  ATTENDANCE_EARLY_LEAVE: { key: "notificationType.attendanceEarlyLeave", category: "attendance" },
  ATTENDANCE_RESUMED: { key: "notificationType.attendanceResumed", category: "attendance" },
  ATTENDANCE_CORRECTED: { key: "notificationType.attendanceCorrected", category: "attendance" },
  ATTENDANCE_VERIFIED: { key: "notificationType.attendanceVerified", category: "attendance" },
  ATTENDANCE_COMPLAINT: { key: "notificationType.attendanceComplaint", category: "attendance" },
  COMPLAINT_RESOLVED: { key: "notificationType.complaintResolved", category: "attendance" },
  // A4 / SCRUM-97: a manager closed an abnormal-timekeeping note. Same category as the anomaly that
  // produced it, so the employee finds both halves of the conversation in one filter.
  ATTENDANCE_EXCEPTION_RESOLVED: {
    key: "notificationType.attendanceExceptionResolved",
    category: "attendance",
  },

  // ── Nhân sự ──────────────────────────────────────────────────────────────────────────────
  ACCOUNT_CREATED: { key: "notificationType.accountCreated", category: "staff" },
  ACCOUNT_PASSWORD_RESET: { key: "notificationType.accountPasswordReset", category: "staff" },
  STAFF_ROLE_CHANGED: { key: "notificationType.staffRoleChanged", category: "staff" },
  STAFF_OFFBOARDED: { key: "notificationType.staffOffboarded", category: "staff" },
  STAFF_BRANCH_CHANGED: { key: "notificationType.staffBranchChanged", category: "staff" },

  // ── Chi nhánh ────────────────────────────────────────────────────────────────────────────
  BRANCH_CREATED: { key: "notificationType.branchCreated", category: "branch" },
  BRANCH_UPDATED: { key: "notificationType.branchUpdated", category: "branch" },
  BRANCH_DELETED: { key: "notificationType.branchDeleted", category: "branch" },
  BRANCH_MANAGER_ASSIGNED: {
    key: "notificationType.branchManagerAssigned",
    category: "branch",
  },

  // ── Thiết bị ─────────────────────────────────────────────────────────────────────────────
  FACILITY_CREATED: { key: "notificationType.facilityCreated", category: "facility" },
  FACILITY_UPDATED: { key: "notificationType.facilityUpdated", category: "facility" },
  FACILITY_DELETED: { key: "notificationType.facilityDeleted", category: "facility" },
  FACILITY_MOVED: { key: "notificationType.facilityMoved", category: "facility" },
  FACILITY_CATEGORY_CREATED: { key: "notificationType.facilityCategoryCreated", category: "facility" },

  // ── Tổ chức ──────────────────────────────────────────────────────────────────────────────
  ORGANIZATION_MEMBER_JOINED: {
    key: "notificationType.organizationMemberJoined",
    category: "organization",
  },
  ORGANIZATION_INVITED: { key: "notificationType.organizationInvited", category: "organization" },
  ORGANIZATION_UPDATED: { key: "notificationType.organizationUpdated", category: "organization" },

  // ── Lương (SCRUM-90) ─────────────────────────────────────────────────────────────────────
  // Both codes are written by `SCRUM-90_payroll.sql` itself: `publish_payslips` tells the employee, and
  // `dispute_payslip` tells the organization's owners. The keys are the stored values verbatim — the script
  // writes them lowercase, unlike the SCRUM-71/72 triggers, and a lookup is by exact value.
  payslip_published: { key: "notificationType.payslipPublished", category: "payroll" },
  payslip_disputed: { key: "notificationType.payslipDisputed", category: "payroll" },

  // ── Khách hàng (SCRUM-107) ───────────────────────────────────────────────────────────────
  // `customer_leads_notify` tells the organization's owners that the landing form filed a request — without
  // it the queue only filled when somebody remembered to type a call in by hand.
  DEMO_LEAD_RECEIVED: {
    key: "notificationType.demoLeadReceived",
    category: "customers",
  },

  // ── Nền tảng (SCRUM-109/110/111) ───────────────────────────────────────────────────────────────
  // `platform_inquiries_notify` (SCRUM-110) tells every platform admin that the landing form filed a
  // question; `submit_platform_support` / `update_platform_support` (SCRUM-111) tell the admins about a
  // support thread and tell its owner when it moves. `platform_set_organization_status` (SCRUM-112) tells
  // that organization's owners their company state changed.
  PLATFORM_INQUIRY_RECEIVED: {
    key: "notificationType.platformInquiryReceived",
    category: "platform",
  },
  PLATFORM_SUPPORT_RECEIVED: {
    key: "notificationType.platformSupportReceived",
    category: "platform",
  },
  PLATFORM_SUPPORT_ANSWERED: {
    key: "notificationType.platformSupportAnswered",
    category: "platform",
  },
  ORGANIZATION_STATUS_CHANGED: {
    key: "notificationType.organizationStatusChanged",
    category: "organization",
  },

  // Rows written before SCRUM-70 (the three codes the old screen knew). Kept so an inbox that
  // already carries one still renders a label instead of the raw code.
  REQUEST: { key: "notificationType.legacyRequest", category: "requests" },
  REVENUE: { key: "notificationType.legacyRevenue", category: "revenue" },
  ATTENDANCE: { key: "notificationType.legacyAttendance", category: "attendance" },
};

/** Every code this app knows — the list `GET /api/notifications?type=…` is validated against. */
export const NOTIFICATION_TYPE_CODES: readonly string[] = Object.keys(
  NOTIFICATION_TYPES,
);

export function isNotificationType(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(NOTIFICATION_TYPES, code);
}

/**
 * The label of a code; an unknown one falls back to the code itself (never to a blank cell).
 *
 * `t` is optional and last, like every shared label helper: a screen passes `useLocale().t`, a caller
 * outside the provider — or a screen not yet migrated — keeps the Vietnamese wording.
 */
export function notificationTypeLabel(type: string, t: Translate = translateVi): string {
  const entry = NOTIFICATION_TYPES[type];

  return entry ? t(entry.key) : type;
}

/** The label of a group, for the filter chips and the "mark this group as read" button. */
export function notificationCategoryLabel(
  category: NotificationCategory,
  t: Translate = translateVi,
): string {
  return t(CATEGORY_KEYS[category]);
}

export function notificationCategory(type: string): NotificationCategory | null {
  return NOTIFICATION_TYPES[type]?.category ?? null;
}

/** The codes a category chip filters on, for `GET /api/notifications?type=a,b,c`. */
export function notificationTypesOfCategory(
  category: NotificationCategory,
): string[] {
  return NOTIFICATION_TYPE_CODES.filter(
    (code) => NOTIFICATION_TYPES[code].category === category,
  );
}

/**
 * Which screen a notification opens. The entity the trigger stored comes first
 * (`related_entity_type`), so a "ca làm việc đã đổi" row lands on the schedule rather than on the
 * inbox root, and a menu of candidates is given where a role decides the answer: an `EMPLOYEE` may
 * not open `/attendance` (SCRUM-68), so their own timesheet notifications open `/check-in`.
 *
 * `canOpen` is `canAccessScreen(role, path)` from `lib/accessPolicy.ts` — the same table `proxy.ts`
 * and the sidebar read, so the link and the navigation can never disagree.
 */
const ENTITY_SCREENS: Readonly<Record<string, readonly string[]>> = {
  revenue: ["/revenue"],
  request: ["/requests"],
  shift_assignment: ["/schedules"],
  // SCRUM-104: a pending registration is a question for a manager, and `/schedules` is where the queue
  // that answers it lives — an employee's rejection notice lands on the same screen they read the week on.
  shift_registration: ["/schedules"],
  attendance: ["/attendance", "/check-in"],
  user: ["/staff"],
  branch: ["/branches"],
  facility: ["/facilities"],
  facility_category: ["/facilities"],
  organization: ["/organization"],
  // SCRUM-90: both a published payslip and a khiếu nại against one land on the payroll screen. A DRAFT has
  // no notification, so an employee never receives a link to a payslip they cannot open.
  payslip: ["/payroll"],
  // SCRUM-107: a demo request is answered in the CRM queue, which is where the owner triages it.
  customer_lead: ["/customers"],
  // SCRUM-110/111: the platform's own screens. An admin sees these; the owner of an organization that filed
  // a support request is linked to `/support` instead, which is the half of the conversation they may open.
  platform_inquiry: ["/admin"],
  platform_support: ["/admin/support"],
  platform_support_reply: ["/support"],
};

export function notificationHref(
  notification: Pick<Notification, "type" | "related_entity_type">,
  canOpen: (path: string) => boolean,
): string | null {
  const candidates = [
    ...(ENTITY_SCREENS[notification.related_entity_type ?? ""] ?? []),
    // The category's own fallbacks, for a row whose entity has no screen (a login-free account
    // notice) — the category is a better hint than nothing.
    ...(notificationCategory(notification.type) === "attendance"
      ? ["/check-in"]
      : []),
  ];

  for (const path of candidates) {
    if (canOpen(path)) {
      return path;
    }
  }

  return null;
}
