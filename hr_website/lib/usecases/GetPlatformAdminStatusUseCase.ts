import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/**
 * "Is the signed-in account a platform admin?" — asked once per `/api/auth/session` and by
 * `requirePlatformAdmin()` on every `/api/admin/**` route. It answers `false` rather than throwing when the
 * database has not run SCRUM-109 yet (see `SupabasePlatformRepository.isAdmin`).
 */
export class GetPlatformAdminStatusUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(): Promise<boolean> {
    return this.repository.isAdmin();
  }
}
