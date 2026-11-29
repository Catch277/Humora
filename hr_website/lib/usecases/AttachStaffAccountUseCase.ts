import {
  INVITE_ROLES,
  type InviteRole,
} from "@/lib/domain/entities/OrganizationInvite";
import { StaffAttachForbiddenError } from "@/lib/domain/errors/StaffAttachForbiddenError";
import { StaffProvisioningInputError } from "@/lib/domain/errors/StaffProvisioningInputError";
import type { IUserRepository } from "@/lib/domain/repositories/IUserRepository";
import { isOwnerRole } from "@/lib/domain/roles";

export type AttachStaffAccountInput = {
  callerRole: string;
  email: string;
  role: InviteRole;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_SET: ReadonlySet<string> = new Set(INVITE_ROLES);

/**
 * Gắn một tài khoản đã có vào tổ chức (SCRUM-106) — the "synchronize" action behind `/staff`'s **Gắn tài khoản**.
 *
 * The account exists in Supabase Auth and has been signing in on the phone, but its `public.users` row carries
 * `organization_id = null`, so `users_select_authenticated` (SCRUM-51) hides it from everybody: the owner cannot see
 * it, list it, or assign a branch to it. Nothing in the app could fix that, because the row is unreadable — only the
 * database can, under the caller's own authority (`attach_staff_account` repeats `is_organization_owner()`).
 *
 * Owner-only, and the same two field rules the other account endpoints use (a lowercase email, an `InviteRole`): an
 * `OWNER` is never handed out here — that is `PATCH /api/users/{id}` on an account that is already a member.
 */
export class AttachStaffAccountUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  async execute(
    input: AttachStaffAccountInput,
  ): Promise<{ userId: string; fullName: string }> {
    if (!isOwnerRole(input.callerRole)) {
      throw new StaffAttachForbiddenError();
    }

    const email = input.email.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email) || email.length > 160) {
      throw new StaffProvisioningInputError("Email không hợp lệ.");
    }

    if (!ROLE_SET.has(input.role)) {
      throw new StaffProvisioningInputError(
        "Vai trò phải là EMPLOYEE (nhân viên) hoặc MANAGER (quản lý chi nhánh).",
      );
    }

    return this.userRepository.attachByEmail(email, input.role);
  }
}
