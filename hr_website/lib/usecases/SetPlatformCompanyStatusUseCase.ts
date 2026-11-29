import type { PlatformCompanyStatus } from "@/lib/domain/entities/PlatformCompany";
import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/** The note an admin attaches to a company's state; the SQL column is free text. */
const STATUS_NOTE_LIMIT = 500;

/**
 * Marks a company ACTIVE / SUSPENDED / CLOSED (SCRUM-112).
 *
 * It is a *report* in this release — no policy reads the column yet, so a suspended company keeps working.
 * The function still logs the change and rings that organization's owners, which is what makes the state
 * visible to the customer it describes.
 */
export class SetPlatformCompanyStatusUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    id: string;
    status: PlatformCompanyStatus;
    note: string | null;
  }): Promise<void> {
    const note = input.note?.trim() || null;

    if (note && note.length > STATUS_NOTE_LIMIT) {
      throw new PlatformInputError(
        `Ghi chú trạng thái tối đa ${STATUS_NOTE_LIMIT} ký tự.`,
      );
    }

    await this.repository.setCompanyStatus(input.id, input.status, note);
  }
}
