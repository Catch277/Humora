import type {
  PlatformCompany,
  PlatformCompanyFilters,
} from "@/lib/domain/entities/PlatformCompany";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** Danh sách công ty dùng nền tảng (SCRUM-112); đọc qua RPC định nghĩa sẵn, không mở rộng RLS `users`. */
export class ListPlatformCompaniesUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(filters: PlatformCompanyFilters): Promise<PlatformCompany[]> {
    return this.repository.listCompanies(filters);
  }
}
