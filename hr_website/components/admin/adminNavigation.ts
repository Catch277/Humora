import {
  Building2,
  Inbox,
  LifeBuoy,
  ScrollText,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import type { MessageKey } from "@/lib/i18n/translate";

/**
 * The platform area's own navigation (SCRUM-109).
 *
 * It is deliberately separate from `components/navigation.ts`: that list is the *tenant* shell, filtered by
 * organization capability, and these links answer a different question ("which product queue am I in?").
 * Keeping them apart is also what stops a platform screen from ever appearing in a company's sidebar.
 */
export type AdminNavigationItem = {
  labelKey: MessageKey;
  href: string;
  icon: LucideIcon;
};

export const ADMIN_NAV: readonly AdminNavigationItem[] = [
  { labelKey: "admin.nav.inbox", href: "/admin", icon: Inbox },
  { labelKey: "admin.nav.companies", href: "/admin/companies", icon: Building2 },
  { labelKey: "admin.nav.support", href: "/admin/support", icon: LifeBuoy },
  { labelKey: "admin.nav.audit", href: "/admin/audit", icon: ScrollText },
  { labelKey: "admin.nav.admins", href: "/admin/admins", icon: ShieldCheck },
];

/** `/admin` must match exactly; a child path matches by prefix (and never another item's root). */
export function isAdminNavActive(href: string, pathname: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}
