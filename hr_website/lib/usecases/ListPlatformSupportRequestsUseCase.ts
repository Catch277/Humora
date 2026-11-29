import type {
  PlatformSupportFilters,
  PlatformSupportRequest,
} from "@/lib/domain/entities/PlatformSupportRequest";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** Hàng đợi hỗ trợ của nền tảng (SCRUM-111): mọi tổ chức, lọc theo trạng thái ở server. */
export class ListPlatformSupportRequestsUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(
    filters: PlatformSupportFilters,
  ): Promise<PlatformSupportRequest[]> {
    return this.repository.listSupportRequests(filters);
  }
}
