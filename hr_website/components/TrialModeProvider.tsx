"use client";

import {
  Crown,
  ExternalLink,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useProfile } from "@/components/ProfileProvider";
import { isShellLessPath } from "@/lib/publicPaths";
import { getLandingContactUrl, getLandingPricingUrl } from "@/lib/trial";

type TrialContextValue = {
  isTrial: boolean;
  promptUpgrade: (featureName?: string) => void;
};

const TrialContext = createContext<TrialContextValue>({
  isTrial: false,
  promptUpgrade: () => {},
});

export function useTrial(): TrialContextValue {
  return useContext(TrialContext);
}

/**
 * Quản lý toàn bộ vòng đời giao diện dùng thử:
 * 1. Lắng nghe `pagehide` khi người dùng thử thoát / đóng trang để gửi `sendBeacon("/api/auth/trial/exit")`
 *    khôi phục dữ liệu mẫu, đảm bảo thao tác dùng thử không bị lưu lại cho phiên sau.
 * 2. Hiển thị modal yêu cầu nâng cấp / mua gói khi người dùng bấm vào các tính năng có biểu tượng khóa.
 */
export default function TrialModeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isTrial } = useProfile();
  const [modalOpen, setModalOpen] = useState(false);
  const [featureName, setFeatureName] = useState<string | null>(null);

  const promptUpgrade = useCallback((name?: string) => {
    setFeatureName(name ?? null);
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  // Khi người dùng thử rời trang / đóng tab, gửi beacon reset sandbox để không lưu dữ liệu đã sửa
  useEffect(() => {
    if (!isTrial) {
      return;
    }

    function handlePageHide() {
      try {
        if (typeof navigator !== "undefined" && navigator.sendBeacon) {
          navigator.sendBeacon("/api/auth/trial/exit");
        }
      } catch {
        // Bỏ qua nếu trình duyệt chặn beacon
      }
    }

    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [isTrial]);

  // Đóng modal bằng phím Escape
  useEffect(() => {
    if (!modalOpen) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setModalOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const value = useMemo<TrialContextValue>(
    () => ({
      isTrial,
      promptUpgrade,
    }),
    [isTrial, promptUpgrade],
  );

  return (
    <TrialContext.Provider value={value}>
      {children}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trial-upgrade-title"
          onClick={closeModal}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-surface p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeModal}
              aria-label="Đóng"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={16} />
            </button>

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
              <Lock size={22} />
            </div>

            <h2
              id="trial-upgrade-title"
              className="mt-4 text-center text-lg font-bold text-slate-900"
            >
              {featureName
                ? `Mở khóa tính năng "${featureName}"`
                : "Nâng cấp gói để mở khóa toàn bộ tính năng"}
            </h2>

            <p className="mt-2 text-center text-xs leading-relaxed text-slate-600">
              Tài khoản dùng thử chỉ mở 3 chức năng cơ bản:{" "}
              <strong className="font-semibold text-slate-800">
                Xếp lịch làm
              </strong>
              ,{" "}
              <strong className="font-semibold text-slate-800">
                Nhận chấm công
              </strong>{" "}
              và{" "}
              <strong className="font-semibold text-slate-800">
                Tính lương
              </strong>
              . Hãy chọn gói phù hợp để sử dụng đầy đủ hệ thống Humora và lưu
              trữ dữ liệu doanh nghiệp lâu dài.
            </p>

            <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-semibold text-primary">
                <Crown size={14} />
                Quyền lợi khi nâng cấp gói trả phí
              </p>
              <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                <li>• Không giới hạn phân hệ: Doanh thu, Báo cáo, Đơn từ, Cơ sở vật chất, CRM…</li>
                <li>• Không gian tổ chức riêng, lưu trữ dữ liệu an toàn trên đám mây</li>
                <li>• Quản lý nhiều chi nhánh, phân quyền nhân sự & chấm công GPS</li>
              </ul>
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <a
                href={getLandingPricingUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-primary-strong"
              >
                <Sparkles size={14} />
                Xem bảng giá &amp; Mua gói
                <ExternalLink size={13} />
              </a>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={getLandingContactUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Liên hệ tư vấn
                </a>
                <button
                  type="button"
                  onClick={closeModal}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-surface px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                >
                  Tiếp tục dùng thử
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </TrialContext.Provider>
  );
}

/**
 * Thanh thông báo gọn ở đầu trang khi đang ở chế độ dùng thử:
 * nhắc rõ dữ liệu không được lưu khi thoát trang, kèm nút khôi phục dữ liệu mẫu và nút mua gói.
 */
export function TrialBanner() {
  const pathname = usePathname();
  const { isTrial, promptUpgrade } = useTrial();
  const [resetting, setResetting] = useState(false);

  if (!isTrial || isShellLessPath(pathname)) {
    return null;
  }

  async function handleReset() {
    if (resetting) {
      return;
    }

    setResetting(true);
    try {
      const response = await fetch("/api/auth/trial/reset", {
        method: "POST",
      });

      if (response.ok) {
        window.location.reload();
        return;
      }
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 md:px-6">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
          Dùng thử
        </span>
        <span className="text-[11px] leading-snug">
          Bạn đang trải nghiệm 3 chức năng cơ bản (Xếp lịch làm, Nhận chấm công,
          Tính lương). Dữ liệu chỉnh sửa sẽ{" "}
          <strong className="font-semibold">không được lưu</strong> khi thoát
          trang.
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={resetting}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-white disabled:opacity-60"
        >
          {resetting ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <RotateCcw size={12} />
          )}
          Khôi phục dữ liệu mẫu
        </button>

        <button
          type="button"
          onClick={() => promptUpgrade()}
          className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-primary-strong"
        >
          <Crown size={12} />
          Mua gói
        </button>
      </div>
    </div>
  );
}
