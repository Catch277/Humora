import type { PlatformAdminAction } from "@/lib/domain/entities/PlatformAdminAction";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** The audit log, newest first (SCRUM-111). The bound on `limit` lives in the SQL function too. */
export class ListPlatformActionsUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(limit = 200): Promise<PlatformAdminAction[]> {
    return this.repository.listActions(limit);
  }
}
