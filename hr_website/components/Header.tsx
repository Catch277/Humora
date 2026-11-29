"use client";

import { Bell, Lock, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import ConfirmDialog from "@/components/ConfirmDialog";
import LanguageToggle from "@/components/LanguageToggle";
import { useLocale } from "@/components/LocaleProvider";
import MobileNav from "@/components/MobileNav";
import { useProfile } from "@/components/ProfileProvider";
import QuickSearchBox from "@/components/QuickSearchBox";
import ThemeToggle from "@/components/ThemeToggle";
import { useTrial } from "@/components/TrialModeProvider";
import { roleLabel } from "@/lib/accessPolicy";
import { isBranchHeadRole, isOwnerRole } from "@/lib/domain/roles";
import { NOTIFICATIONS_CHANGED_EVENT } from "@/lib/notificationEvents";
import { isPublicPath } from "@/lib/publicPaths";

/**
 * How often the bell badge is refreshed (SCRUM-70). The producers write rows while the shell is
 * mounted — a ca is assigned, a đơn is filed — so a route change alone would leave the badge stale on
 * the screen the user is reading. Cheap: one row, `unread=true&page_size=1` (see the route docs).
 */
const UNREAD_POLL_INTERVAL_MS = 30_000;

/**
 * `null` means "could not read the count" (offline, 401) — the caller keeps the number it already
 * shows instead of flipping the badge to 0 and back.
 */
async function fetchUnreadCount(): Promise<number | null> {
  try {
    const response = await fetch(
      "/api/notifications?page=1&page_size=1&unread=true",
      { cache: "no-store" },
    );

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { total?: number };

    return typeof data.total === "number" ? data.total : 0;
  } catch {
    return null;
  }
}

/** `GET /api/branches` as the header needs it: the name, and who heads it (SCRUM-61/63). */
type BranchOption = { id: string; name: string; manager_id: string | null };

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLocale();
  // The profile is read once for the whole shell (SCRUM-59); the header only labels it.
  const { profile } = useProfile();
  const { isTrial, promptUpgrade } = useTrial();
  const [unreadCount, setUnreadCount] = useState(0);
  // SCRUM-63: the branch line under the name. It comes from the same `branches` list the pickers use,
  // so the header and the screens cannot disagree about which chi nhánh somebody is in.
  const [branchOptions, setBranchOptions] = useState<BranchOption[]>([]);
  // Signing out ends the session, so it asks first (`components/ConfirmDialog.tsx`) — a stray click on the
  // icon used to log the operator straight out of the screen they were working on.
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    if (isPublicPath(pathname)) {
      return;
    }

    let cancelled = false;

    void fetchUnreadCount().then((total) => {
      if (!cancelled && total !== null) {
        setUnreadCount(total);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    if (isPublicPath(pathname)) {
      return;
    }

    const refreshNow = () => {
      void fetchUnreadCount().then((total) => {
        if (total !== null) {
          setUnreadCount(total);
        }
      });
    };

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }

      refreshNow();
    }, UNREAD_POLL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshNow();
      }
    };

    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshNow);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshNow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pathname]);

  useEffect(() => {
    if (!profile || isOwnerRole(profile.role)) {
      return;
    }

    let cancelled = false;

    fetch("/api/branches", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((data: BranchOption[]) => {
        if (!cancelled) {
          setBranchOptions(data);
        }
      })
      .catch(() => {
        // A failed lookup only leaves the sub-line empty; the shell must never break for it.
      });

    return () => {
      cancelled = true;
    };
  }, [profile]);

  const branchLabel = useMemo(() => {
    if (!profile || isOwnerRole(profile.role)) {
      return "";
    }

    if (isBranchHeadRole(profile.role)) {
      const headed = branchOptions
        .filter((branch) => branch.manager_id === profile.id)
        .map((branch) => branch.name);

      if (headed.length > 0) {
        return headed.join(", ");
      }

      return branchOptions.length > 0 ? "Chưa phụ trách chi nhánh" : "";
    }

    if (branchOptions.length === 0) {
      return "";
    }

    return (
      branchOptions.find((branch) => branch.id === profile.branch_id)?.name ??
      "Chưa gán chi nhánh"
    );
  }, [branchOptions, profile]);

  // The login, register and trial screens render outside the authenticated shell.
  if (isPublicPath(pathname)) {
    return null;
  }

  async function handleSignOut() {
    if (signingOut) {
      return;
    }

    setSignOutError("");
    setSigningOut(true);

    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });

      if (!response.ok) {
        setSignOutError(t("header.signOutFailed"));
        return;
      }

      setSignOutOpen(false);
      router.replace("/login");
      router.refresh();
    } catch {
      setSignOutError(t("header.signOutFailed"));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b border-slate-200/80 bg-surface px-4 md:gap-4 md:px-6">
      <MobileNav />

      <QuickSearchBox />

      <div className="flex shrink-0 items-center gap-2">
        <LanguageToggle />

        <ThemeToggle />

        {isTrial ? (
          <button
            type="button"
            onClick={() => promptUpgrade(t("header.notifications"))}
            title={`${t("header.notifications")} (Cần mua gói)`}
            className="relative rounded-lg p-2 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-700"
          >
            <Bell size={17} />
            <Lock
              size={10}
              className="absolute -right-0.5 -top-0.5 text-amber-500"
            />
          </button>
        ) : (
          <Link
            href="/notifications"
            title={
              unreadCount > 0
                ? t("header.unreadCount", { count: unreadCount })
                : t("header.notifications")
            }
            className="relative rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
          >
            <Bell size={17} />
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
        )}

        <div className="ml-1 hidden items-center gap-2 border-l border-slate-200 pl-3 md:flex">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-primary">
            <UserRound size={16} />
          </div>
          <div className="leading-tight">
            <p className="text-xs font-semibold text-slate-800">
              {profile?.full_name ?? t("header.loading")}
            </p>
            {branchLabel && (
              <p
                className="mt-0.5 max-w-[13rem] truncate text-[10px] font-medium text-primary"
                title={branchLabel}
              >
                {branchLabel}
              </p>
            )}
            <p className="mt-0.5 text-[10px] text-slate-500">
              {profile ? roleLabel(profile.role, t) : "—"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSignOutError("");
            setSignOutOpen(true);
          }}
          title={t("header.signOut")}
          aria-haspopup="dialog"
          aria-expanded={signOutOpen}
          className="rounded-md p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
        >
          <LogOut size={15} />
        </button>
      </div>

      {signOutOpen && (
        <ConfirmDialog
          title={t("header.signOutTitle")}
          description={t("header.signOutMessage")}
          confirmLabel={t("header.signOutConfirm")}
          error={signOutError || undefined}
          busy={signingOut}
          tone="danger"
          onConfirm={() => void handleSignOut()}
          onCancel={() => setSignOutOpen(false)}
        />
      )}
    </header>
  );
}
