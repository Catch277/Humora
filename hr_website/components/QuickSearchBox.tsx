"use client";

import {
  Banknote,
  Building2,
  CalendarRange,
  Compass,
  CornerDownLeft,
  FileText,
  History,
  Loader2,
  Lock,
  PackageSearch,
  Search,
  UsersRound,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { useLocale } from "@/components/LocaleProvider";
import { visibleNavigation } from "@/components/navigation";
import { useProfile } from "@/components/ProfileProvider";
import { useTrial } from "@/components/TrialModeProvider";
import { roleLabel } from "@/lib/accessPolicy";
import type { QuickSearchResult } from "@/lib/domain/entities/QuickSearch";
import { normalizeForSearch } from "@/lib/searchText";
import { isTrialAllowedPath } from "@/lib/trial";
import { QUICK_SEARCH_NAV_EVENT } from "@/lib/useUrlSearchQuery";

const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 220;
const RECENT_STORAGE_KEY = "humora-recent-searches";
const MAX_RECENT = 5;

type FilterTab =
  | "all"
  | "pages"
  | "users"
  | "payslips"
  | "requests"
  | "shifts"
  | "branches"
  | "facilities";

type SearchHit = {
  id: string;
  group: Exclude<FilterTab, "all">;
  title: string;
  subtitle: string;
  href: string;
  locked: boolean;
  lockedFeatureLabel?: string;
  status?: string;
  statusLabel?: string;
};

const FILTER_TABS: readonly { id: FilterTab; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "pages", label: "Trang" },
  { id: "users", label: "Nhân viên" },
  { id: "payslips", label: "Bảng lương" },
  { id: "requests", label: "Đơn từ" },
  { id: "shifts", label: "Ca làm" },
  { id: "branches", label: "Chi nhánh" },
  { id: "facilities", label: "Cơ sở vật chất" },
];

const GROUP_ICONS: Record<SearchHit["group"], typeof UsersRound> = {
  pages: Compass,
  users: UsersRound,
  payslips: Banknote,
  requests: FileText,
  shifts: CalendarRange,
  branches: Building2,
  facilities: PackageSearch,
};

const GROUP_LABELS: Record<SearchHit["group"], string> = {
  pages: "Mở nhanh trang",
  users: "Nhân viên",
  payslips: "Bảng lương",
  requests: "Đơn từ",
  shifts: "Ca làm việc",
  branches: "Chi nhánh",
  facilities: "Cơ sở vật chất",
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
};

const PAYSLIP_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Bản nháp",
  PUBLISHED: "Đã phát hành",
  VOID: "Đã huỷ",
};

const PAGE_KEYWORDS: Record<string, string> = {
  "/": "tong quan dashboard trang chu",
  "/reports": "bao cao doanh thu report",
  "/schedules": "lich lam viec xep ca shift schedule",
  "/check-in": "cham cong vao ca ra ca checkin",
  "/attendance": "bang cong duyet cong cham cong attendance",
  "/employee-status": "trang thai nhan vien dang lam",
  "/revenue": "doanh thu thu chi revenue",
  "/requests": "don tu nghi phep doi ca request",
  "/facilities": "co so vat chat thiet bi tai san facility",
  "/branches": "chi nhanh dia chi gps branch",
  "/customers": "khach hang hop dong customer crm",
  "/maintenance": "bao hanh bao tri nhac viec maintenance",
  "/staff": "nhan su nhan vien staff",
  "/payroll": "tinh luong bang luong phieu luong payroll",
  "/notifications": "thong bao notification",
  "/chat": "tro ly ai hoi dap chat",
  "/security": "bao mat face id passkey security",
};

function recentStorageKey(userId: string): string {
  return `${RECENT_STORAGE_KEY}:${userId}`;
}

function readRecentSearches(userId: string): string[] {
  try {
    const raw = window.localStorage.getItem(recentStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(userId: string, term: string): string[] {
  const cleaned = term.trim();
  const prev = readRecentSearches(userId);
  if (cleaned.length < MIN_QUERY_LENGTH) return prev;
  const next = [
    cleaned,
    ...prev.filter((x) => x.toLowerCase() !== cleaned.toLowerCase()),
  ].slice(0, MAX_RECENT);

  try {
    window.localStorage.setItem(recentStorageKey(userId), JSON.stringify(next));
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage
  }
  return next;
}

function clearRecentSearches(userId: string): void {
  try {
    window.localStorage.removeItem(recentStorageKey(userId));
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage
  }
}

/** Tô đậm đoạn khớp đầu tiên theo chuẩn không dấu tiếng Việt. */
function HighlightMatch({ text, query }: { text: string; query: string }) {
  const tokens = normalizeForSearch(query)
    .split(/\s+/)
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return <>{text}</>;
  }

  const normalized = normalizeForSearch(text);
  const firstToken = tokens[0];
  const idx = normalized.indexOf(firstToken);

  if (idx === -1) {
    return <>{text}</>;
  }

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + firstToken.length);
  const after = text.slice(idx + firstToken.length);

  return (
    <>
      {before}
      <mark className="rounded bg-blue-100 px-0.5 font-semibold text-slate-900 dark:bg-blue-500/30 dark:text-white">
        {match}
      </mark>
      {after}
    </>
  );
}

function matchesAllTokens(haystack: string, query: string): boolean {
  const tokens = normalizeForSearch(query)
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return true;
  const norm = normalizeForSearch(haystack);
  return tokens.every((token) => norm.includes(token));
}

export default function QuickSearchBox() {
  const router = useRouter();
  const { t } = useLocale();
  const { profile, can } = useProfile();
  const { isTrial, promptUpgrade } = useTrial();
  const userId = profile?.id ?? null;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [results, setResults] = useState<QuickSearchResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Đọc lịch sử tìm kiếm theo từng tài khoản (không dùng chung khi đổi tài khoản; không lưu cho tài khoản dùng thử)
  useEffect(() => {
    if (!userId || isTrial) {
      void Promise.resolve().then(() => setRecentSearches([]));
      return;
    }

    const stored = readRecentSearches(userId);
    void Promise.resolve().then(() => setRecentSearches(stored));
  }, [userId, isTrial]);

  // Danh sách trang mà vai trò hiện tại được phép thấy
  const accessiblePages = useMemo(() => {
    return visibleNavigation(can).flatMap((group) =>
      group.items.map((item) => ({
        href: item.href,
        label: t(item.labelKey),
        groupLabel: t(group.labelKey),
        keywords: PAGE_KEYWORDS[item.href] ?? "",
        locked: isTrial && !isTrialAllowedPath(item.href),
      })),
    );
  }, [can, isTrial, t]);

  // Gọi API tìm kiếm dữ liệu khi từ khóa >= 2 ký tự
  useEffect(() => {
    const trimmed = query.trim();

    if (trimmed.length < MIN_QUERY_LENGTH) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}&type=all`, {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            const data = (await response.json().catch(() => null)) as {
              error?: string;
            } | null;

            throw new Error(
              response.status === 401
                ? "Phiên đăng nhập đã hết hạn."
                : (data?.error ?? "Không tìm kiếm được."),
            );
          }

          return (await response.json()) as QuickSearchResult;
        })
        .then((data) => {
          setResults(data);
          setSearchError("");
          setActiveIndex(0);
          setIsSearching(false);
        })
        .catch((error: unknown) => {
          if (error instanceof Error && error.name === "AbortError") {
            return;
          }

          setResults(null);
          setSearchError(
            error instanceof Error ? error.message : "Không tìm kiếm được.",
          );
          setIsSearching(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // ⌘K / Ctrl+K mở và focus ô tìm kiếm
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        setShowDropdown(true);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Click ra ngoài để đóng dropdown
  useEffect(() => {
    function onMouseDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    }

    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  // Tổng hợp danh sách kết quả (Trang + Dữ liệu API) theo bộ lọc và quyền
  const hits = useMemo<SearchHit[]>(() => {
    const trimmed = query.trim();

    // Khi chưa nhập từ khóa: hiện lối tắt các trang hay dùng
    if (trimmed.length === 0) {
      return accessiblePages.slice(0, 6).map((page) => ({
        id: `quick-page-${page.href}`,
        group: "pages" as const,
        title: page.label,
        subtitle: `${page.groupLabel} · ${page.href}`,
        href: page.href,
        locked: page.locked,
        lockedFeatureLabel: page.label,
      }));
    }

    const list: SearchHit[] = [];

    if (filter === "all" || filter === "pages") {
      accessiblePages
        .filter((p) =>
          matchesAllTokens(`${p.label} ${p.groupLabel} ${p.keywords}`, trimmed),
        )
        .slice(0, 5)
        .forEach((p) => {
          list.push({
            id: `page-${p.href}`,
            group: "pages",
            title: p.label,
            subtitle: `${p.groupLabel} · ${p.href}`,
            href: p.href,
            locked: p.locked,
            lockedFeatureLabel: p.label,
          });
        });
    }

    if (results) {
      if (filter === "all" || filter === "users") {
        const canManageStaff = can("staff:manage");
        results.users.forEach((user) => {
          const targetHref = canManageStaff
            ? `/staff?q=${encodeURIComponent(user.full_name)}`
            : `/schedules?q=${encodeURIComponent(user.full_name)}`;
          const destLabel = canManageStaff
            ? "Quản lý nhân sự"
            : "Xem lịch làm việc";

          list.push({
            id: `user-${user.id}`,
            group: "users",
            title: user.full_name,
            subtitle: `${roleLabel(user.role, t)} · ${destLabel}`,
            href: targetHref,
            locked: isTrial && !isTrialAllowedPath(targetHref.split("?")[0]),
            lockedFeatureLabel: "Quản lý nhân sự",
          });
        });
      }

      if (filter === "all" || filter === "payslips") {
        (results.payslips ?? []).forEach((slip) => {
          const ym = slip.period_start.slice(0, 7);
          const [year, month] = ym.split("-");
          const monthLabel = month && year ? `${month}/${year}` : ym;
          const empName = slip.employee_name ?? "Nhân viên";
          const statusLabel = PAYSLIP_STATUS_LABELS[slip.status] ?? slip.status;
          const formattedNet = new Intl.NumberFormat("vi-VN").format(
            slip.net_amount,
          );

          list.push({
            id: `payslip-${slip.id}`,
            group: "payslips",
            title: `${empName} · Tháng ${monthLabel}`,
            subtitle: `Thực nhận ${formattedNet} ₫ · Bảng lương`,
            href: `/payroll?q=${encodeURIComponent(empName)}&month=${encodeURIComponent(ym)}`,
            locked: false,
            status: slip.status === "PUBLISHED" ? "APPROVED" : slip.status === "DRAFT" ? "PENDING" : "REJECTED",
            statusLabel,
          });
        });
      }

      if (filter === "all" || filter === "requests") {
        results.requests.forEach((req) => {
          const statusLabel = REQUEST_STATUS_LABELS[req.status] ?? req.status;
          const searchParam = req.requester_name || req.request_type;
          const title = req.requester_name
            ? `${req.request_type} — ${req.requester_name}`
            : req.request_type;

          list.push({
            id: `request-${req.id}`,
            group: "requests",
            title,
            subtitle: `${statusLabel} · Đơn từ`,
            href: `/requests?q=${encodeURIComponent(searchParam)}`,
            locked: isTrial && !isTrialAllowedPath("/requests"),
            lockedFeatureLabel: "Đơn từ",
            status: req.status,
            statusLabel,
          });
        });
      }

      if (filter === "all" || filter === "shifts") {
        results.shifts.forEach((shift) => {
          list.push({
            id: `shift-${shift.id}`,
            group: "shifts",
            title: shift.name,
            subtitle:
              shift.start_time && shift.end_time
                ? `${shift.start_time.slice(0, 5)} – ${shift.end_time.slice(0, 5)} · Lịch làm việc`
                : "Lịch làm việc",
            href: "/schedules",
            locked: false,
          });
        });
      }

      if ((filter === "all" || filter === "branches") && can("branch:view")) {
        (results.branches ?? []).forEach((branch) => {
          list.push({
            id: `branch-${branch.id}`,
            group: "branches",
            title: branch.name,
            subtitle: branch.address ?? "Chi nhánh",
            href: `/branches?q=${encodeURIComponent(branch.name)}`,
            locked: isTrial && !isTrialAllowedPath("/branches"),
            lockedFeatureLabel: "Chi nhánh",
          });
        });
      }

      if (
        (filter === "all" || filter === "facilities") &&
        can("facility:manage")
      ) {
        (results.facilities ?? []).forEach((fac) => {
          const qVal = fac.asset_code || fac.name;
          list.push({
            id: `facility-${fac.id}`,
            group: "facilities",
            title: fac.name,
            subtitle: fac.asset_code
              ? `Mã ${fac.asset_code} · Cơ sở vật chất`
              : "Cơ sở vật chất",
            href: `/facilities?q=${encodeURIComponent(qVal)}`,
            locked: isTrial && !isTrialAllowedPath("/facilities"),
            lockedFeatureLabel: "Cơ sở vật chất",
          });
        });
      }
    }

    return list;
  }, [accessiblePages, can, filter, isTrial, query, results, t]);

  function handleQueryChange(value: string) {
    setQuery(value);
    setActiveIndex(0);
    setShowDropdown(true);

    if (value.trim().length >= MIN_QUERY_LENGTH) {
      setIsSearching(true);
      setSearchError("");
    } else {
      setIsSearching(false);
      setResults(null);
      setSearchError("");
    }
  }

  function clearSearch() {
    setQuery("");
    setFilter("all");
    setResults(null);
    setSearchError("");
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function openHit(hit: SearchHit) {
    if (userId && !isTrial && query.trim().length >= MIN_QUERY_LENGTH) {
      setRecentSearches(saveRecentSearch(userId, query));
    }

    setShowDropdown(false);
    setActiveIndex(-1);
    setQuery("");
    setFilter("all");

    if (hit.locked) {
      promptUpgrade(hit.lockedFeatureLabel ?? hit.title);
      return;
    }

    router.push(hit.href);

    // Nếu người dùng đang đứng sẵn ở trang đích (VD: /staff), báo trang cập nhật ngay ô lọc `?q=`
    try {
      const parsed = new URL(hit.href, window.location.origin);
      const qParam = parsed.searchParams.get("q");
      if (qParam && parsed.pathname === window.location.pathname) {
        window.dispatchEvent(
          new CustomEvent(QUICK_SEARCH_NAV_EVENT, { detail: { q: qParam } }),
        );
      }
    } catch {
      // Bỏ qua nếu URL không hợp lệ
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (query) {
        clearSearch();
      } else {
        setShowDropdown(false);
        inputRef.current?.blur();
      }
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (hits.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => {
        const next = event.key === "ArrowDown" ? current + 1 : current - 1;
        return (next + hits.length) % hits.length;
      });
      return;
    }

    if (event.key === "Enter" && showDropdown) {
      const hit = hits[activeIndex >= 0 ? activeIndex : 0];
      if (hit) {
        event.preventDefault();
        openHit(hit);
      }
    }
  }

  const trimmedQuery = query.trim();

  return (
    <div
      ref={containerRef}
      className="relative min-w-0 flex-1 md:mx-auto md:max-w-xl"
    >
      <div className="group relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
          <Search
            size={16}
            className="text-slate-400 transition-colors group-focus-within:text-primary"
          />
        </span>
        <input
          ref={inputRef}
          type="text"
          spellCheck={false}
          autoComplete="off"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setShowDropdown(true)}
          placeholder={t("header.searchPlaceholder")}
          aria-label={t("header.searchLabel")}
          aria-expanded={showDropdown}
          aria-controls="quick-search-results"
          role="combobox"
          className="block w-full rounded-full border border-slate-200 bg-app py-2 pl-9 pr-9 text-sm text-slate-700 outline-none transition-colors placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-blue-500/15 md:pr-20"
        />
        {query === "" ? (
          <kbd className="pointer-events-none absolute inset-y-0 right-3 my-auto hidden h-5 items-center rounded border border-slate-200 bg-surface px-1.5 text-[10px] font-medium text-slate-500 md:flex">
            ⌘K
          </kbd>
        ) : (
          <button
            type="button"
            onClick={clearSearch}
            title={t("header.clearSearch")}
            className="absolute inset-y-0 right-3 my-auto flex h-5 items-center rounded-md px-1.5 text-slate-400 transition-colors hover:text-slate-700"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id="quick-search-results"
          role="listbox"
          className="absolute z-50 mt-2 w-full overflow-hidden rounded-xl border border-slate-200/80 bg-surface shadow-xl"
        >
          {/* Thanh lọc theo nhóm khi đã nhập từ khóa */}
          {trimmedQuery.length > 0 && (
            <div className="scrollbar-none flex items-center gap-1 overflow-x-auto whitespace-nowrap border-b border-slate-100 px-3 py-2">
              {FILTER_TABS.map((tab) => {
                const isSelected = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilter(tab.id);
                      setActiveIndex(0);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isSelected
                        ? "bg-primary text-white"
                        : "bg-app text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Nội dung kết quả */}
          {trimmedQuery.length === 0 ? (
            <div className="max-h-80 overflow-y-auto py-2">
              {recentSearches.length > 0 && (
                <div className="mb-2 border-b border-slate-100 px-3 pb-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      <History size={11} />
                      Tìm kiếm gần đây
                    </p>
                    {userId && (
                      <button
                        type="button"
                        onClick={() => {
                          clearRecentSearches(userId);
                          setRecentSearches([]);
                        }}
                        className="text-[10px] font-medium text-slate-400 transition-colors hover:text-rose-500"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => {
                          handleQueryChange(term);
                          inputRef.current?.focus();
                        }}
                        className="rounded-lg border border-slate-200 bg-app px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-primary hover:text-primary"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="px-4 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Lối tắt trang hay dùng
              </p>
              <ul>
                {hits.map((hit, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <li key={hit.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => openHit(hit)}
                        className={`flex w-full items-center gap-2.5 px-4 py-2 text-left transition-colors ${
                          isActive ? "bg-slate-50" : "hover:bg-slate-50"
                        } ${hit.locked ? "opacity-75" : ""}`}
                      >
                        <Compass
                          size={14}
                          className="shrink-0 text-slate-400"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-slate-900">
                            {hit.title}
                          </span>
                          <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                            {hit.subtitle}
                          </span>
                        </span>
                        {hit.locked ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                            <Lock size={10} />
                            Mua gói
                          </span>
                        ) : (
                          <CornerDownLeft
                            size={12}
                            className="shrink-0 text-slate-300"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : isSearching && hits.length === 0 ? (
            <div className="flex items-center gap-2 px-4 py-4 text-xs text-slate-500">
              <Loader2 size={14} className="animate-spin text-primary" />
              {t("header.searching")}
            </div>
          ) : searchError ? (
            <p className="px-4 py-3 text-xs text-rose-600">{searchError}</p>
          ) : hits.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500">
              <p>{t("header.searchEmpty", { query: trimmedQuery })}</p>
              <p className="mt-1 text-[10px] text-slate-400">
                Hỗ trợ tìm tiếng Việt không dấu (VD: tên nhân viên, mã thiết bị,
                &quot;chờ duyệt&quot;, &quot;lương&quot;…)
              </p>
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1">
              {(
                [
                  "pages",
                  "users",
                  "payslips",
                  "requests",
                  "shifts",
                  "branches",
                  "facilities",
                ] as const
              ).map((group) => {
                const groupHits = hits.filter((hit) => hit.group === group);
                if (groupHits.length === 0) return null;

                const GroupIcon = GROUP_ICONS[group];

                return (
                  <li key={group}>
                    <p className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {GROUP_LABELS[group]} ({groupHits.length})
                    </p>
                    <ul>
                      {groupHits.map((hit) => {
                        const index = hits.indexOf(hit);
                        const isActive = index === activeIndex;

                        return (
                          <li key={hit.id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setActiveIndex(index)}
                              onClick={() => openHit(hit)}
                              className={`flex w-full items-center gap-2.5 px-4 py-2 text-left transition-colors ${
                                isActive ? "bg-slate-50" : "hover:bg-slate-50"
                              } ${hit.locked ? "opacity-75" : ""}`}
                            >
                              <GroupIcon
                                size={14}
                                className="shrink-0 text-slate-400"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-medium text-slate-900">
                                    <HighlightMatch
                                      text={hit.title}
                                      query={trimmedQuery}
                                    />
                                  </span>
                                  {hit.statusLabel && (
                                    <span
                                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                                        hit.status === "PENDING"
                                          ? "bg-amber-50 text-amber-700"
                                          : hit.status === "APPROVED"
                                            ? "bg-emerald-50 text-emerald-700"
                                            : "bg-rose-50 text-rose-700"
                                      }`}
                                    >
                                      {hit.statusLabel}
                                    </span>
                                  )}
                                </span>
                                <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                                  {hit.subtitle}
                                </span>
                              </span>
                              {hit.locked ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                  <Lock size={10} />
                                  Mua gói
                                </span>
                              ) : (
                                <CornerDownLeft
                                  size={12}
                                  className="shrink-0 text-slate-300"
                                />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400">
            <span>{t("header.searchKeyboardHint")}</span>
            {isSearching && hits.length > 0 && (
              <span className="inline-flex items-center gap-1 text-primary">
                <Loader2 size={10} className="animate-spin" />
                Đang tìm thêm…
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
