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
  PlatformInquiryCounts,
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
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";
import { throwPlatformError } from "@/lib/infrastructure/repositories/platformErrors";
import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";

const INQUIRY_COLUMNS =
  "id, name, email, phone, company_name, message, topic, status, source, note, received_at, handled_by, handled_at, created_at, updated_at";

const SUPPORT_COLUMNS =
  "id, organization_id, organization_name, user_id, user_name, user_email, subject, message, status, resolution, handled_by, handled_at, created_at, updated_at";

/** PostgREST sends numeric/bigint columns as strings in some drivers; one coercion keeps the entity honest. */
type Numeric = number | string;

type InquiryRow = PlatformInquiry;

type SupportRow = PlatformSupportRequest;

type CompanyRow = {
  id: string;
  name: string;
  status: string;
  status_note: string | null;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  employees: Numeric;
  managers: Numeric;
  owners: Numeric;
  leads: Numeric;
  open_support: Numeric;
  last_activity_at: string | null;
};

type ActionRow = {
  id: Numeric;
  admin_user_id: string;
  admin_name: string | null;
  admin_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_label: string | null;
  metadata: unknown;
  created_at: string;
};

/**
 * A missing function is `PGRST202` (PostgREST could not resolve it) or `42883` (Postgres has no such
 * function). Both mean "this database has not run the platform scripts yet", which is a normal state on a
 * project one deploy behind — never an error that may break `/api/auth/session`.
 */
function isMissingFunction(error: { code?: string; message?: string }): boolean {
  if (error.code === "PGRST202" || error.code === "42883") {
    return true;
  }

  const message = error.message ?? "";

  return (
    message.includes("Could not find the function") ||
    message.includes("function public.")
  );
}

function metadataOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toCompany(row: CompanyRow): PlatformCompany {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    status_note: row.status_note,
    created_at: row.created_at,
    owner_name: row.owner_name,
    owner_email: row.owner_email,
    employees: Number(row.employees ?? 0),
    managers: Number(row.managers ?? 0),
    owners: Number(row.owners ?? 0),
    leads: Number(row.leads ?? 0),
    open_support: Number(row.open_support ?? 0),
    last_activity_at: row.last_activity_at,
  };
}

function toAction(row: ActionRow): PlatformAdminAction {
  return {
    id: Number(row.id ?? 0),
    admin_user_id: row.admin_user_id,
    admin_name: row.admin_name,
    admin_email: row.admin_email,
    action: row.action,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    entity_label: row.entity_label,
    metadata: metadataOf(row.metadata),
    created_at: row.created_at,
  };
}

export class SupabasePlatformRepository implements IPlatformRepository {
  /**
   * One `security definer` call, and it never throws: a signed-in account on a database without SCRUM-109
   * answers "not an admin" and the rest of the app keeps working (this runs on every session read).
   */
  async isAdmin(): Promise<boolean> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("is_platform_admin");

    if (error) {
      if (!isMissingFunction(error)) {
        console.warn("Platform admin check failed:", error.message);
      }

      return false;
    }

    return data === true;
  }

  async listInquiries(
    filters: PlatformInquiryFilters,
  ): Promise<PlatformInquiryList> {
    const supabase = await createSupabaseServerClient();

    let query = supabase
      .from("platform_inquiries")
      .select(INQUIRY_COLUMNS)
      .order("received_at", { ascending: false });

    if (filters.status) {
      query = query.eq("status", filters.status);
    }

    const term = filters.search?.trim();

    if (term) {
      // PostgREST's `or` grammar splits on `,` and `(`, so they can never travel inside a search term.
      const safe = term.replace(/[%,()]/g, " ");

      query = query.or(
        `name.ilike.%${safe}%,email.ilike.%${safe}%,company_name.ilike.%${safe}%`,
      );
    }

    const { data, error } = await query;

    if (error) {
      throwPlatformError(error, "load the platform inquiries");
    }

    const { data: statusRows, error: countsError } = await supabase
      .from("platform_inquiries")
      .select("status");

    if (countsError) {
      throwPlatformError(countsError, "count the platform inquiries");
    }

    const counts: PlatformInquiryCounts = { NEW: 0, ANSWERED: 0, CLOSED: 0 };

    for (const row of (statusRows ?? []) as { status: string | null }[]) {
      const status = row.status ?? "NEW";

      if (status === "NEW" || status === "ANSWERED" || status === "CLOSED") {
        counts[status] += 1;
      }
    }

    // Without an embedded select PostgREST returns exactly the declared row shape; this cast is the
    // boundary between the driver's `string` columns and the entity's unions.
    return { items: (data ?? []) as InquiryRow[], counts };
  }

  async updateInquiry(
    id: string,
    input: UpdatePlatformInquiryInput,
  ): Promise<PlatformInquiry> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("update_platform_inquiry", {
      p_id: id,
      p_status: input.status,
      p_note: input.note,
    });

    if (error) {
      throwPlatformError(error, "update the platform inquiry");
    }

    return data as InquiryRow;
  }

  async listCompanies(
    filters: PlatformCompanyFilters,
  ): Promise<PlatformCompany[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("platform_company_overview", {
      p_search: filters.search?.trim() || null,
      p_status: filters.status ?? null,
    });

    if (error) {
      throwPlatformError(error, "load the platform companies");
    }

    return ((data ?? []) as CompanyRow[]).map(toCompany);
  }

  async setCompanyStatus(
    id: string,
    status: PlatformCompanyStatus,
    note: string | null,
  ): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("platform_set_organization_status", {
      p_organization_id: id,
      p_status: status,
      p_note: note,
    });

    if (error) {
      throwPlatformError(error, "change the company status");
    }
  }


  async listSupportRequests(
    filters: PlatformSupportFilters,
  ): Promise<PlatformSupportRequest[]> {
    const supabase = await createSupabaseServerClient();

    let query = supabase
      .from("platform_support_requests")
      .select(SUPPORT_COLUMNS)
      .order("created_at", { ascending: false });

    if (filters.status) {
      query = query.eq("status", filters.status);
    }

    const { data, error } = await query;

    if (error) {
      throwPlatformError(error, "load the platform support requests");
    }

    return (data ?? []) as SupportRow[];
  }

  /** RPC rather than a table read: it also narrows a platform admin to their own organization. */
  async listOwnSupportRequests(): Promise<PlatformSupportRequest[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("my_support_requests");

    if (error) {
      throwPlatformError(error, "load the organization support requests");
    }

    return (data ?? []) as SupportRow[];
  }

  async createSupportRequest(
    input: CreateSupportRequestInput,
  ): Promise<PlatformSupportRequest> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("submit_platform_support", {
      p_subject: input.subject,
      p_message: input.message,
    });

    if (error) {
      throwPlatformError(error, "file the support request");
    }

    return data as SupportRow;
  }

  async updateSupportRequest(
    id: string,
    input: UpdatePlatformSupportInput,
  ): Promise<PlatformSupportRequest> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("update_platform_support", {
      p_id: id,
      p_status: input.status,
      p_resolution: input.resolution,
    });

    if (error) {
      throwPlatformError(error, "update the support request");
    }

    return data as SupportRow;
  }

  async listAdmins(): Promise<PlatformAdmin[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("list_platform_admins");

    if (error) {
      throwPlatformError(error, "load the platform admins");
    }

    return (data ?? []) as PlatformAdmin[];
  }

  async grantAdmin(input: GrantPlatformAdminInput): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("grant_platform_admin", {
      p_email: input.email,
      p_note: input.note,
    });

    if (error) {
      throwPlatformError(error, "grant platform admin");
    }

    await this.recordActionQuietly({
      action: "GRANT_ADMIN",
      entityType: "platform_admin",
      entityId: null,
      entityLabel: input.email,
    });
  }

  async revokeAdmin(userId: string): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("revoke_platform_admin", {
      p_user_id: userId,
    });

    if (error) {
      throwPlatformError(error, "revoke platform admin");
    }

    await this.recordActionQuietly({
      action: "REVOKE_ADMIN",
      entityType: "platform_admin",
      entityId: userId,
      entityLabel: null,
    });
  }

  async recordAction(input: RecordPlatformActionInput): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("platform_log_action", {
      p_action: input.action,
      p_entity_type: input.entityType,
      p_entity_id: input.entityId,
      p_entity_label: input.entityLabel,
      p_metadata: input.metadata ?? null,
    });

    if (error) {
      throwPlatformError(error, "write the platform audit entry");
    }
  }

  /**
   * The grant/revoke already committed by the time the log is written, so a log failure must not turn a
   * successful change into an error the screen reports — it is a warning in the server log instead.
   */
  private async recordActionQuietly(
    input: RecordPlatformActionInput,
  ): Promise<void> {
    try {
      await this.recordAction(input);
    } catch (error) {
      console.warn("Could not write the platform audit entry", error);
    }
  }

  async listActions(limit: number): Promise<PlatformAdminAction[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("list_platform_actions", {
      p_limit: limit,
    });

    if (error) {
      throwPlatformError(error, "load the platform audit log");
    }

    return ((data ?? []) as ActionRow[]).map(toAction);
  }
}

