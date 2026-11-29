import type { PlatformSupportRequest } from "@/lib/domain/entities/PlatformSupportRequest";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** "Yêu cầu của công ty tôi" on `/support` — narrowed in SQL to the caller's own organization. */
export class ListOwnSupportRequestsUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(): Promise<PlatformSupportRequest[]> {
    return this.repository.listOwnSupportRequests();
  }
}
