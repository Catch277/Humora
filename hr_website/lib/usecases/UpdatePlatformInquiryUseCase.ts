import type {
  PlatformInquiry,
  PlatformInquiryStatus,
} from "@/lib/domain/entities/PlatformInquiry";
import { PLATFORM_INQUIRY_LIMITS } from "@/lib/domain/entities/PlatformInquiry";
import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/**
 * Moves one question through NEW → ANSWERED → CLOSED (SCRUM-110).
 *
 * The rule the database cannot state is the note bound: `note` is free text an admin types, and an
 * over-long one is a `400` naming the field rather than a `500` from Postgres.
 */
export class UpdatePlatformInquiryUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    id: string;
    status: PlatformInquiryStatus;
    note: string | null;
  }): Promise<PlatformInquiry> {
    const note = input.note?.trim() || null;

    if (note && note.length > PLATFORM_INQUIRY_LIMITS.note) {
      throw new PlatformInputError(
        `Ghi chú tối đa ${PLATFORM_INQUIRY_LIMITS.note} ký tự.`,
      );
    }

    return this.repository.updateInquiry(input.id, {
      status: input.status,
      note,
    });
  }
}
