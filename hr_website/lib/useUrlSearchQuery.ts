"use client";

import { useEffect } from "react";

export const QUICK_SEARCH_NAV_EVENT = "humora:quick-search-nav";

/**
 * Đồng bộ ô lọc `query` của trang từ tham số `?q=...` khi người dùng bấm chọn kết quả
 * trong thanh Tìm kiếm nhanh (kể cả khi đang ở sẵn chính trang đó).
 */
export function useUrlSearchQuery(setQuery: (value: string) => void): void {
  useEffect(() => {
    function syncFromUrl() {
      const q = new URLSearchParams(window.location.search).get("q");
      if (q && q.trim() !== "") {
        void Promise.resolve().then(() => setQuery(q));
      }
    }

    syncFromUrl();

    function onQuickSearchNav(event: Event) {
      const detail = (event as CustomEvent<{ q?: string }>).detail;
      if (detail?.q) {
        setQuery(detail.q);
      }
    }

    window.addEventListener(QUICK_SEARCH_NAV_EVENT, onQuickSearchNav);
    window.addEventListener("popstate", syncFromUrl);

    return () => {
      window.removeEventListener(QUICK_SEARCH_NAV_EVENT, onQuickSearchNav);
      window.removeEventListener("popstate", syncFromUrl);
    };
  }, [setQuery]);
}
