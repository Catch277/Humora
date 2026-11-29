import { PlatformForbiddenError } from "@/lib/domain/errors/PlatformForbiddenError";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/**
 * Removes an account from the platform admin list (SCRUM-109).
 *
 * Two rules already live in the database — "the last admin stays" (`PLATFORM_ADMIN_LAST`) and "only an
 * admin may do this" — and this class adds the one a caller can reach by accident: an admin cannot revoke
 * themselves. Locking yourself out is a support ticket, not an action.
 */
export class RevokePlatformAdminUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    userId: string;
    callerUserId: string;
  }): Promise<void> {
    if (input.userId === input.callerUserId) {
      throw new PlatformForbiddenError(
        "Bạn không thể tự xoá quyền quản trị nền tảng của chính mình.",
      );
    }

    await this.repository.revokeAdmin(input.userId);
  }
}
