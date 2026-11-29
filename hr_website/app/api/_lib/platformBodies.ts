import type { GrantPlatformAdminInput } from "@/lib/domain/entities/PlatformAdmin";
import {
  PLATFORM_ACTION_CODES,
  type RecordPlatformActionInput,
} from "@/lib/domain/entities/PlatformAdminAction";
import {
  PLATFORM_COMPANY_STATUSES,
  type PlatformCompanyStatus,
} from "@/lib/domain/entities/PlatformCompany";
import {
  PLATFORM_INQUIRY_STATUSES,
  type PlatformInquiryStatus,
} from "@/lib/domain/entities/PlatformInquiry";
import {
  PLATFORM_SUPPORT_STATUSES,
  type CreateSupportRequestInput,
  type PlatformSupportStatus,
  type UpdatePlatformSupportInput,
} from "@/lib/domain/entities/PlatformSupportRequest";
import {
  readEnum,
  readOptionalString,
  readRequiredString,
  UUID_PATTERN,
  type ParseResult,
} from "@/app/api/_lib/crmRequest";

/**
 * The bodies `app/api/admin/**` and `app/api/support` accept (SCRUM-109…112).
 *
 * HTTP parsing only: a shape is answered here (a UUID, an enum, a string), while a business rule — the
 * length of a note, an e-mail pattern — stays in the use case. Every sentence names its field, which is the
 * token `lib/i18n/serverMessages.ts` can translate.
 */

export function parseInquiryUpdateBody(
  body: Record<string, unknown>,
): ParseResult<{ status: PlatformInquiryStatus; note: string | null }> {
  const status = readEnum<PlatformInquiryStatus>(
    body,
    "status",
    PLATFORM_INQUIRY_STATUSES,
  );
  if (!status.ok) return status;

  const note = readOptionalString(body, "note");
  if (!note.ok) return note;

  return { ok: true, value: { status: status.value, note: note.value } };
}

export function parseCompanyStatusBody(
  body: Record<string, unknown>,
): ParseResult<{ status: PlatformCompanyStatus; note: string | null }> {
  const status = readEnum<PlatformCompanyStatus>(
    body,
    "status",
    PLATFORM_COMPANY_STATUSES,
  );
  if (!status.ok) return status;

  const note = readOptionalString(body, "note");
  if (!note.ok) return note;

  return { ok: true, value: { status: status.value, note: note.value } };
}

/** `POST /api/support` — the owner types a subject and the story, nothing else. */
export function parseSupportCreateBody(
  body: Record<string, unknown>,
): ParseResult<CreateSupportRequestInput> {
  const subject = readRequiredString(body, "subject");
  if (!subject.ok) return subject;

  const message = readRequiredString(body, "message");
  if (!message.ok) return message;

  return { ok: true, value: { subject: subject.value, message: message.value } };
}

export function parseSupportUpdateBody(
  body: Record<string, unknown>,
): ParseResult<UpdatePlatformSupportInput> {
  const status = readEnum<PlatformSupportStatus>(
    body,
    "status",
    PLATFORM_SUPPORT_STATUSES,
  );
  if (!status.ok) return status;

  const resolution = readOptionalString(body, "resolution");
  if (!resolution.ok) return resolution;

  return {
    ok: true,
    value: { status: status.value, resolution: resolution.value },
  };
}

export function parseAdminGrantBody(
  body: Record<string, unknown>,
): ParseResult<GrantPlatformAdminInput> {
  const email = readRequiredString(body, "email");
  if (!email.ok) return email;

  const note = readOptionalString(body, "note");
  if (!note.ok) return note;

  return { ok: true, value: { email: email.value, note: note.value } };
}

/**
 * `POST /api/admin/actions` — the screen says "I opened this company", nothing more. `entityId` is a
 * string rather than a UUID on purpose: an audit row may point at something that is not a UUID (a code, an
 * e-mail), and the log must not refuse to record it.
 */
export function parseActionBody(
  body: Record<string, unknown>,
): ParseResult<Omit<RecordPlatformActionInput, "metadata">> {
  const action = readEnum(body, "action", PLATFORM_ACTION_CODES);
  if (!action.ok) return action;

  const entityType = readRequiredString(body, "entityType");
  if (!entityType.ok) return entityType;

  const entityId = readOptionalString(body, "entityId");
  if (!entityId.ok) return entityId;

  const entityLabel = readOptionalString(body, "entityLabel");
  if (!entityLabel.ok) return entityLabel;

  return {
    ok: true,
    value: {
      action: action.value,
      entityType: entityType.value,
      entityId: entityId.value,
      entityLabel: entityLabel.value,
    },
  };
}

/** A path segment that must be a UUID; the routes answer `400` instead of letting Postgres answer `22P02`. */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
