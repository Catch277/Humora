"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { ADMIN_NAV, isAdminNavActive } from "@/components/admin/adminNavigation";
import LanguageToggle from "@/components/LanguageToggle";
import { useLocale } from "@/components/LocaleProvider";
import SignOutButton from "@/components/SignOutButton";
import ThemeToggle from "@/components/ThemeToggle";

/**
 * The platform area's shell (SCRUM-109).
 *
 * It is a **fixed full-screen layer** (`fixed inset-0`) rather than a block inside the HR shell: the tenant
 * layout wraps every page in `<main class="p-4 md:p-6">` + a `max-w-[1440px]` column, which left white gutters
 * around the admin bar at wide viewports. A fixed layer ignores that padding and the width cap, so the bar
 * spans the whole line at any zoom level, and it also guarantees an admin never sees two navigations.
 *
 * Layout, top to bottom: one blue bar (identity, back link, language/theme, sign out), the queue tabs attached
 * to it, then the content column — capped at the same 1440px the company screens use so tables line up.
 *
 * The admin's own name is deliberately **not** shown: this plane is about the product's queues, and the
 * account is already identified by the sign-in that opened it.
 */
export default function AdminShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { t } = useLocale();

  return (
    <div className="fixed inset-0 z-30 flex flex-col overflow-y-auto overscroll-contain bg-app">
      <header className="sticky top-0 z-10 w-full shrink-0 bg-primary text-white shadow-sm">
        <div className="flex w-full items-center gap-3 px-4 py-3 md:px-6">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <ShieldCheck size={18} aria-hidden="true" />
          </span>

          <div className="min-w-0 leading-tight">
            <p className="truncate text-[15px] font-semibold tracking-tight">
              {t("admin.title")}
            </p>
            <p className="hidden truncate text-[11px] text-white/70 sm:block">
              {t("admin.subtitle")}
            </p>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span className="hidden sm:inline">{t("admin.backToApp")}</span>
            </Link>
            <LanguageToggle />
            <ThemeToggle />
            <SignOutButton tone="inverse" />
          </div>
        </div>

        <nav
          aria-label={t("admin.navigation")}
          className="w-full border-t border-white/10"
        >
          <div className="flex w-full gap-1 overflow-x-auto px-3 md:px-5">
            {ADMIN_NAV.map((item) => {
              const active = isAdminNavActive(item.href, pathname);
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-t-lg px-3 py-2.5 text-[13px] transition-colors ${
                    active
                      ? "bg-app font-semibold text-primary"
                      : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon size={16} aria-hidden="true" />
                  {t(item.labelKey)}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="w-full flex-1">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-5 md:px-6">
          {children}
        </div>
      </main>
    </div>
  );
}
