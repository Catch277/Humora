"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import ConfirmDialog from "@/components/ConfirmDialog";
import { useLocale } from "@/components/LocaleProvider";

/**
 * The sign-out control, extracted from `Header` when the platform area arrived (SCRUM-109) so the tenant
 * shell and `/admin` share one implementation — signing out is the one action both planes need, and a second
 * copy is how the two would drift apart.
 *
 * It asks first: a stray click on an icon must not end the session of somebody in the middle of a screen.
 */
export default function SignOutButton({
  tone = "default",
}: {
  /** `inverse` is for the dark/primary bar the admin shell draws. */
  tone?: "default" | "inverse";
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSignOut() {
    if (busy) {
      return;
    }

    setError("");
    setBusy(true);

    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });

      if (!response.ok) {
        setError(t("header.signOutFailed"));
        return;
      }

      setOpen(false);
      router.replace("/login");
      router.refresh();
    } catch {
      setError(t("header.signOutFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        title={t("header.signOut")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={
          tone === "inverse"
            ? "rounded-md p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            : "rounded-md p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
        }
      >
        <LogOut size={15} />
      </button>

      {open && (
        <ConfirmDialog
          title={t("header.signOutTitle")}
          description={t("header.signOutMessage")}
          confirmLabel={t("header.signOutConfirm")}
          error={error || undefined}
          busy={busy}
          tone="danger"
          onConfirm={() => void handleSignOut()}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}
