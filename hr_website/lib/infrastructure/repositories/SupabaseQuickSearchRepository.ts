import type {
  QuickSearchBranchResult,
  QuickSearchData,
  QuickSearchFacilityResult,
  QuickSearchPayslipResult,
  QuickSearchRequestResult,
  QuickSearchShiftResult,
  QuickSearchType,
  QuickSearchUserResult,
} from "@/lib/domain/entities/QuickSearch";
import type { IQuickSearchRepository } from "@/lib/domain/repositories/IQuickSearchRepository";
import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";
import { normalizeForSearch } from "@/lib/searchText";

const RESULT_LIMIT = 8;
const FETCH_LIMIT = 200;

const REQUEST_STATUS_ALIASES: Record<string, string> = {
  PENDING: "cho duyet pending",
  APPROVED: "da duyet approved",
  REJECTED: "tu choi rejected",
};

const PAYSLIP_STATUS_ALIASES: Record<string, string> = {
  DRAFT: "ban nhap nhap draft",
  PUBLISHED: "da phat hanh phat hanh published",
  VOID: "da huy huy void",
};

/** Khớp đa từ khóa không phân biệt dấu tiếng Việt (VD: "dao duong" khớp "Đào Nhất Dương"). */
function matchesAllTokens(haystack: string, tokens: readonly string[]): boolean {
  const normalized = normalizeForSearch(haystack);
  return tokens.every((token) => normalized.includes(token));
}

export class SupabaseQuickSearchRepository implements IQuickSearchRepository {
  async search(
    query: string,
    type: QuickSearchType,
  ): Promise<QuickSearchData> {
    const supabase = await createSupabaseServerClient();
    const tokens = normalizeForSearch(query)
      .split(/\s+/)
      .filter((t) => t.length > 0);

    if (tokens.length === 0) {
      return {
        users: [],
        requests: [],
        shifts: [],
        branches: [],
        facilities: [],
        payslips: [],
      };
    }

    const wantUsers = type === "all" || type === "users";
    const wantRequests = type === "all" || type === "requests";
    const wantShifts = type === "all" || type === "shifts";
    const wantBranches = type === "all" || type === "branches";
    const wantFacilities = type === "all" || type === "facilities";
    const wantPayslips = type === "all" || type === "payslips";

    // Cần đọc users khi tìm nhân viên HOẶC khi cần ghép tên cho đơn từ / bảng lương.
    const usersPromise =
      wantUsers || wantRequests || wantPayslips
        ? supabase
            .from("users")
            .select("id, full_name, role, branch_id")
            .order("full_name", { ascending: true })
            .limit(FETCH_LIMIT)
        : Promise.resolve({ data: [], error: null });

    const requestsPromise = wantRequests
      ? supabase
          .from("requests")
          .select("id, branch_id, user_id, request_type, title, status, updated_at")
          .order("updated_at", { ascending: false })
          .limit(FETCH_LIMIT)
      : Promise.resolve({ data: [], error: null });

    const shiftsPromise = wantShifts
      ? supabase
          .from("shifts")
          .select("id, name, branch_id, start_time, end_time")
          .order("start_time", { ascending: true })
          .limit(FETCH_LIMIT)
      : Promise.resolve({ data: [], error: null });

    const branchesPromise = wantBranches
      ? supabase
          .from("branches")
          .select("id, name, address")
          .order("name", { ascending: true })
          .limit(FETCH_LIMIT)
      : Promise.resolve({ data: [], error: null });

    const facilitiesPromise = wantFacilities
      ? supabase
          .from("facilities")
          .select("id, name, asset_code, branch_id, condition")
          .order("name", { ascending: true })
          .limit(FETCH_LIMIT)
      : Promise.resolve({ data: [], error: null });

    const payslipsPromise = wantPayslips
      ? supabase
          .from("payslips")
          .select("id, employee_id, period_start, status, net_amount")
          .order("period_start", { ascending: false })
          .limit(FETCH_LIMIT)
      : Promise.resolve({ data: [], error: null });

    const [
      usersResult,
      requestsResult,
      shiftsResult,
      branchesResult,
      facilitiesResult,
      payslipsResult,
    ] = await Promise.all([
      usersPromise,
      requestsPromise,
      shiftsPromise,
      branchesPromise,
      facilitiesPromise,
      payslipsPromise,
    ]);

    if (usersResult.error) {
      throw new Error(`Unable to search users: ${usersResult.error.message}`);
    }

    if (requestsResult.error) {
      throw new Error(
        `Unable to search requests: ${requestsResult.error.message}`,
      );
    }

    if (shiftsResult.error) {
      throw new Error(`Unable to search shifts: ${shiftsResult.error.message}`);
    }

    const rawUsers = (usersResult.data ?? []) as QuickSearchUserResult[];
    const userNameById = new Map(
      rawUsers.map((u) => [u.id, u.full_name] as const),
    );

    const users = wantUsers
      ? rawUsers
          .filter((u) => matchesAllTokens(`${u.full_name} ${u.role}`, tokens))
          .slice(0, RESULT_LIMIT)
      : [];

    type RawRequest = {
      id: string;
      branch_id: string;
      user_id?: string | null;
      request_type: string;
      title?: string | null;
      status: string;
      updated_at: string;
    };

    const requests: QuickSearchRequestResult[] = wantRequests
      ? ((requestsResult.data ?? []) as RawRequest[])
          .map((r) => ({
            id: r.id,
            branch_id: r.branch_id,
            request_type: r.request_type,
            status: r.status,
            updated_at: r.updated_at,
            requester_name: r.user_id ? (userNameById.get(r.user_id) ?? null) : null,
            _search: `${r.request_type} ${r.title ?? ""} ${r.status} ${REQUEST_STATUS_ALIASES[r.status] ?? ""} ${r.user_id ? (userNameById.get(r.user_id) ?? "") : ""}`,
          }))
          .filter((r) => matchesAllTokens(r._search, tokens))
          .slice(0, RESULT_LIMIT)
          .map(({ _search: _unused, ...rest }) => {
            void _unused;
            return rest;
          })
      : [];

    const shifts = wantShifts
      ? ((shiftsResult.data ?? []) as QuickSearchShiftResult[])
          .filter((s) =>
            matchesAllTokens(
              `${s.name} ${s.start_time ?? ""} ${s.end_time ?? ""}`,
              tokens,
            ),
          )
          .slice(0, RESULT_LIMIT)
      : [];

    // Nếu bảng branches/facilities bị giới hạn RLS hoặc chưa sẵn sàng ở một vai trò thì bỏ qua êm
    const branches =
      wantBranches && !branchesResult.error
        ? ((branchesResult.data ?? []) as QuickSearchBranchResult[])
            .filter((b) =>
              matchesAllTokens(`${b.name} ${b.address ?? ""}`, tokens),
            )
            .slice(0, RESULT_LIMIT)
        : [];

    const facilities =
      wantFacilities && !facilitiesResult.error
        ? ((facilitiesResult.data ?? []) as QuickSearchFacilityResult[])
            .filter((f) =>
              matchesAllTokens(
                `${f.name} ${f.asset_code ?? ""} ${f.condition}`,
                tokens,
              ),
            )
            .slice(0, RESULT_LIMIT)
        : [];

    type RawPayslip = {
      id: string;
      employee_id: string;
      period_start: string;
      status: string;
      net_amount: number;
    };

    const payslips: QuickSearchPayslipResult[] =
      wantPayslips && !payslipsResult.error
        ? ((payslipsResult.data ?? []) as RawPayslip[])
            .map((p) => {
              const employeeName = userNameById.get(p.employee_id) ?? null;
              const ym = p.period_start.slice(0, 7); // YYYY-MM
              const [year, month] = ym.split("-");
              const mmYyyy = month && year ? `${month}/${year}` : ym;

              return {
                id: p.id,
                employee_id: p.employee_id,
                employee_name: employeeName,
                period_start: p.period_start,
                status: p.status,
                net_amount: Number(p.net_amount ?? 0),
                _search: `${employeeName ?? ""} ${ym} ${mmYyyy} bang luong phieu luong ${p.status} ${PAYSLIP_STATUS_ALIASES[p.status] ?? ""}`,
              };
            })
            .filter((p) => matchesAllTokens(p._search, tokens))
            .slice(0, RESULT_LIMIT)
            .map(({ _search: _unused, ...rest }) => {
              void _unused;
              return rest;
            })
        : [];

    return {
      users,
      requests,
      shifts,
      branches,
      facilities,
      payslips,
    };
  }
}
