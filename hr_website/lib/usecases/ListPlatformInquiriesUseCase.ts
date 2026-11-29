import type {
  PlatformInquiryFilters,
  PlatformInquiryList,
} from "@/lib/domain/entities/PlatformInquiry";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** Hộp thư câu hỏi từ landing (SCRUM-110); `counts` luôn trên toàn bộ hộp thư, không theo bộ lọc. */
export class ListPlatformInquiriesUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(filters: PlatformInquiryFilters): Promise<PlatformInquiryList> {
    return this.repository.listInquiries(filters);
  }
}
