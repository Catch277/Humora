import type {
  PlatformSupportRequest,
  PlatformSupportStatus,
} from "@/lib/domain/entities/PlatformSupportRequest";
import { PLATFORM_SUPPORT_LIMITS } from "@/lib/domain/entities/PlatformSupportRequest";
import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/**
 * Answers a support request (SCRUM-111). The database stamps who and when, logs the change and tells the
 * owner; this class owns only the bound on the free-text answer.
 */
export class UpdatePlatformSupportRequestUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    id: string;
    status: PlatformSupportStatus;
    resolution: string | null;
  }): Promise<PlatformSupportRequest> {
    const resolution = input.resolution?.trim() || null;

    if (resolution && resolution.length > PLATFORM_SUPPORT_LIMITS.resolution) {
      throw new PlatformInputError(
        `Nội dung phản hồi tối đa ${PLATFORM_SUPPORT_LIMITS.resolution} ký tự.`,
      );
    }

    return this.repository.updateSupportRequest(input.id, {
      status: input.status,
      resolution,
    });
  }
}
