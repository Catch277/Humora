import { PlatformInputError } from "@/lib/domain/errors/PlatformInputError";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NOTE_LIMIT = 200;

/**
 * Appoints another platform admin by the address they sign in with (SCRUM-109).
 *
 * The e-mail is a *lookup key*, not a stored value: the database resolves it against `auth.users`, so an
 * address with no account answers `404` instead of quietly writing nothing. Only an existing platform
 * admin can call it, and the last admin cannot be removed (that is the repository's `revoke`, not this).
 */
export class GrantPlatformAdminUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    email: string;
    note: string | null;
  }): Promise<void> {
    const email = input.email.trim().toLowerCase();
    const note = input.note?.trim() || null;

    if (!EMAIL_PATTERN.test(email)) {
      throw new PlatformInputError("Email chưa đúng định dạng.");
    }

    if (note && note.length > NOTE_LIMIT) {
      throw new PlatformInputError(`Ghi chú tối đa ${NOTE_LIMIT} ký tự.`);
    }

    await this.repository.grantAdmin({ email, note });
  }
}
