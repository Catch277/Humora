import type { PlatformAdmin } from "@/lib/domain/entities/PlatformAdmin";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** Ai đang là quản trị nền tảng (SCRUM-109) — hàng đến từ `list_platform_admins()`, đã join tài khoản. */
export class ListPlatformAdminsUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(): Promise<PlatformAdmin[]> {
    return this.repository.listAdmins();
  }
}
