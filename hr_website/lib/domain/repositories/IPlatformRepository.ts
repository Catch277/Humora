import type {
  GrantPlatformAdminInput,
  PlatformAdmin,
} from "@/lib/domain/entities/PlatformAdmin";
import type {
  PlatformAdminAction,
  RecordPlatformActionInput,
} from "@/lib/domain/entities/PlatformAdminAction";
import type {
  PlatformCompany,
  PlatformCompanyFilters,
  PlatformCompanyStatus,
} from "@/lib/domain/entities/PlatformCompany";
import type {
  PlatformInquiry,
  PlatformInquiryFilters,
  PlatformInquiryList,
  UpdatePlatformInquiryInput,
} from "@/lib/domain/entities/PlatformInquiry";
import type {
  CreateSupportRequestInput,
  PlatformSupportFilters,
  PlatformSupportRequest,
  UpdatePlatformSupportInput,
} from "@/lib/domain/entities/PlatformSupportRequest";

/**
 * The platform plane's data access (SCRUM-109…112).
 *
 * Every method maps to one guarded database function or one RLS-narrowed read; the repository is the only
 * place that knows which. `isAdmin` is deliberately error-tolerant: it is called on every
 * `/api/auth/session`, so a database where SCRUM-109 has not been applied yet must answer "not an admin"
 * instead of failing the shell for every account in the product.
 */
export interface IPlatformRepository {
  /** Whether the signed-in account is on the `platform_admins` list (SCRUM-109). */
  isAdmin(): Promise<boolean>;

  /** Newest first; `counts` is always computed over the whole inbox, never over the filter. */
  listInquiries(filters: PlatformInquiryFilters): Promise<PlatformInquiryList>;
  updateInquiry(
    id: string,
    input: UpdatePlatformInquiryInput,
  ): Promise<PlatformInquiry>;

  listCompanies(filters: PlatformCompanyFilters): Promise<PlatformCompany[]>;
  setCompanyStatus(
    id: string,
    status: PlatformCompanyStatus,
    note: string | null,
  ): Promise<void>;

  listSupportRequests(
    filters: PlatformSupportFilters,
  ): Promise<PlatformSupportRequest[]>;
  /** The caller's own organization only, even for a platform admin. */
  listOwnSupportRequests(): Promise<PlatformSupportRequest[]>;
  createSupportRequest(
    input: CreateSupportRequestInput,
  ): Promise<PlatformSupportRequest>;
  updateSupportRequest(
    id: string,
    input: UpdatePlatformSupportInput,
  ): Promise<PlatformSupportRequest>;

  listAdmins(): Promise<PlatformAdmin[]>;
  grantAdmin(input: GrantPlatformAdminInput): Promise<void>;
  revokeAdmin(userId: string): Promise<void>;

  recordAction(input: RecordPlatformActionInput): Promise<void>;
  listActions(limit: number): Promise<PlatformAdminAction[]>;
}
