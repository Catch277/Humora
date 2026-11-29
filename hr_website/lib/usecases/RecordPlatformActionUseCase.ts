import type {
  PlatformActionCode,
  RecordPlatformActionInput,
} from "@/lib/domain/entities/PlatformAdminAction";
import type { IPlatformRepository } from "@/lib/domain/repositories/IPlatformRepository";

/**
 * Writes one audit entry (SCRUM-111). The actor comes from the session inside the database function, so a
 * caller cannot attribute an action to somebody else; this class only bounds the fields that are free text.
 */
export class RecordPlatformActionUseCase {
  constructor(private readonly repository: IPlatformRepository) {}

  async execute(input: {
    action: PlatformActionCode;
    entityType: string;
    entityId: string | null;
    entityLabel: string | null;
    metadata?: Record<string, unknown> | null;
  }): Promise<void> {
    const entityType = input.entityType.trim().toLowerCase();
    const entityLabel = input.entityLabel?.trim() || null;

    const payload: RecordPlatformActionInput = {
      action: input.action,
      entityType,
      entityId: input.entityId?.trim() || null,
      entityLabel: entityLabel ? entityLabel.slice(0, 200) : null,
      metadata: input.metadata ?? null,
    };

    await this.repository.recordAction(payload);
  }
}
