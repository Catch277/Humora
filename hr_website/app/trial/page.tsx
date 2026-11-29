"use client";

import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import BrandMark from "@/components/BrandMark";
import BrandTagline from "@/components/BrandTagline";
import { writeStoredSessionScope } from "@/lib/infrastructure/sessionScope";
import { TRIAL_DEFAULT_PATH } from "@/lib/trial";

export default function TrialEntryPage() {
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(true);

  const startTrial = useCallback(async () => {
    setError("");
    setStarting(true);

    try {
      // Phiên dùng thử không bao giờ lưu đăng nhập dài hạn trên thiết bị
      writeStoredSessionScope("session");

      const response = await fetch("/api/auth/trial", {
        method: "POST",
        cache: "no-store",
      });

      const data = (await response.json().catch(() => null)) as {
        error?: string;
        redirectTo?: string;
      } | null;

      if (!response.ok) {
        setError(
          data?.error ??
            "Không thể khởi tạo phiên dùng thử. Vui lòng thử lại sau.",
        );
        setStarting(false);
        return;
      }

      window.location.replace(data?.redirectTo ?? TRIAL_DEFAULT_PATH);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
      setStarting(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startTrial();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [startTrial]);

  return (
    <div className="flex min-h-[75vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-surface p-8 text-center shadow-sm">
        <div className="flex items-center justify-center gap-3">
          <BrandMark className="h-10 w-10" />
          <div className="text-left leading-tight">
            <p className="text-base font-bold text-slate-900">Humora</p>
            <BrandTagline className="mt-1" />
          </div>
        </div>

        {starting ? (
          <div className="mt-8 space-y-3">
            <Loader2 size={28} className="mx-auto animate-spin text-primary" />
            <h1 className="text-lg font-bold text-slate-900">
              Đang chuẩn bị không gian dùng thử…
            </h1>
            <p className="text-xs leading-relaxed text-slate-500">
              Hệ thống đang khởi tạo dữ liệu nhân viên, lịch làm việc và chấm
              công mẫu dành riêng cho phiên trải nghiệm của bạn.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <AlertTriangle size={22} />
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Chưa thể mở không gian dùng thử
            </h1>
            <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              {error}
            </p>
            <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => void startTrial()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-primary-strong"
              >
                <RefreshCw size={14} />
                Thử lại
              </button>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-surface px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Về trang đăng nhập
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
