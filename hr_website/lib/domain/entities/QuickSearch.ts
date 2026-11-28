import type { User } from "@/lib/domain/entities/User";

export type QuickSearchType =
  | "users"
  | "requests"
  | "shifts"
  | "branches"
  | "facilities"
  | "payslips"
  | "all";

export interface QuickSearchUserResult {
  id: string;
  full_name: string;
  role: string;
  branch_id?: string | null;
}

export interface QuickSearchRequestResult {
  id: string;
  branch_id: string;
  request_type: string;
  status: string;
  updated_at: string;
  requester_name?: string | null;
}

export interface QuickSearchShiftResult {
  id: string;
  name: string;
  branch_id: string | null;
  start_time: string | null;
  end_time: string | null;
}

export interface QuickSearchBranchResult {
  id: string;
  name: string;
  address: string | null;
}

export interface QuickSearchFacilityResult {
  id: string;
  name: string;
  asset_code: string | null;
  branch_id: string;
  condition: string;
}

export interface QuickSearchPayslipResult {
  id: string;
  employee_id: string;
  employee_name: string | null;
  period_start: string;
  status: string;
  net_amount: number;
}

export interface QuickSearchData {
  users: QuickSearchUserResult[];
  requests: QuickSearchRequestResult[];
  shifts: QuickSearchShiftResult[];
  branches: QuickSearchBranchResult[];
  facilities: QuickSearchFacilityResult[];
  payslips: QuickSearchPayslipResult[];
}

export interface QuickSearchInput {
  query: string;
  type: QuickSearchType;
  currentUser: User;
}

export interface QuickSearchResult extends QuickSearchData {
  query: string;
  type: QuickSearchType;
  total: number;
}
