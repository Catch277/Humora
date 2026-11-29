import type { PlatformSupportRequest } from "@/lib/domain/entities/PlatformSupportRequest";
import { PLATFORM_SUPPORT_LIMITS } from "@/lib/domain/entities/PlatformSupportRequest";
import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/**
 * An organization's owner asks the platform for help (SCRUM-111).
 *
 * The company, the requester's name and their e-mail are read from the session inside the database
 * function — the caller supplies only the two fields they actually type, so a request can never be filed
 * on behalf of another organization.
 */
export class CreateSupportRequestUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    subject: string;
    message: string;
  }): Promise<PlatformSupportRequest> {
    const subject = input.subject.trim();
    const message = input.message.trim();

    if (subject.length < PLATFORM_SUPPORT_LIMITS.subject.min) {
      throw new PlatformInputError(
        `Tiêu đề cần ít nhất ${PLATFORM_SUPPORT_LIMITS.subject.min} ký tự.`,
      );
    }

    if (subject.length > PLATFORM_SUPPORT_LIMITS.subject.max) {
      throw new PlatformInputError(
        `Tiêu đề tối đa ${PLATFORM_SUPPORT_LIMITS.subject.max} ký tự.`,
      );
    }

    if (message.length < PLATFORM_SUPPORT_LIMITS.message.min) {
      throw new PlatformInputError(
        `Nội dung cần ít nhất ${PLATFORM_SUPPORT_LIMITS.message.min} ký tự để chúng tôi hiểu vấn đề.`,
      );
    }

    if (message.length > PLATFORM_SUPPORT_LIMITS.message.max) {
      throw new PlatformInputError(
        `Nội dung tối đa ${PLATFORM_SUPPORT_LIMITS.message.max} ký tự.`,
      );
    }

    return this.repository.createSupportRequest({ subject, message });
  }
}
