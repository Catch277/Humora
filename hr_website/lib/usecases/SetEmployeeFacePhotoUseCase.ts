import { isEmployeeFacePhotoPath } from "@/lib/domain/entities/EmployeeFacePhoto";
import type { EmployeeProfile } from "@/lib/domain/entities/EmployeeProfile";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import { EmployeeProfileInputError } from "@/lib/domain/errors/EmployeeProfileInputError";
import { EmployeeProfileNotFoundError } from "@/lib/domain/errors/EmployeeProfileNotFoundError";
import type { IEmployeeProfileRepository } from "@/lib/domain/repositories/IEmployeeProfileRepository";
import { isOwnerRole } from "@/lib/domain/roles";

export type SetEmployeeFacePhotoInput = {
  employeeId: string;
  callerId: string;
  callerRole: string;
  /** The object path the route has just uploaded, or `null` to remove the photo. */
  path: string | null;
};

export type SetEmployeeFacePhotoResult = {
  profile: EmployeeProfile;
  /**
   * What the record pointed at before this call, so the route can delete the replaced object. `null` when
   * there was no previous photo (or when it is the same path, which the session's own guard prevents).
   */
  previousPath: string | null;
};

/**
 * Writes the **one** reusable face photo of an employee (SCRUM-105) — the column the employee may change on
 * their own record, and the owner on anybody's.
 *
 * Only the path is decided here; the bytes are uploaded and the old object deleted by the route handler
 * (infrastructure is instantiated there, per `AGENTS.md`). Two rules are checked before the row is touched:
 *
 *   * who: the employee themselves or the organization's owner — `employee_profiles_guard_self` repeats it
 *     in the database, and the storage policies decide the object itself;
 *   * where: the path must match `<org>/<employeeId>/face-…`, because the folder is how the storage policy
 *     knows whose face it is. A path naming somebody else's folder is refused with a sentence instead of a
 *     storage `403` nobody can read.
 */
export class SetEmployeeFacePhotoUseCase {
  constructor(
    private readonly profileRepository: IEmployeeProfileRepository,
  ) {}

  async execute(
    input: SetEmployeeFacePhotoInput,
  ): Promise<SetEmployeeFacePhotoResult> {
    if (input.employeeId !== input.callerId && !isOwnerRole(input.callerRole)) {
      throw new EmployeeProfileForbiddenError();
    }

    if (input.path !== null) {
      if (!isEmployeeFacePhotoPath(input.path)) {
        throw new EmployeeProfileInputError("Đường dẫn ảnh hồ sơ không hợp lệ.");
      }

      // Segment [1] is the employee folder; `[0]` is the organization, which the storage policy compares
      // with the caller's own tenant.
      if (input.path.split("/")[1] !== input.employeeId) {
        throw new EmployeeProfileInputError(
          "Ảnh hồ sơ phải nằm trong thư mục của nhân viên đó.",
        );
      }
    }

    // The record has to exist before it can point anywhere: an employee whose owner has not filled the form
    // yet gets "chưa có hồ sơ" rather than an upsert that RLS would refuse anyway (the insert policy is the
    // owner's).
    const current = await this.profileRepository.findByUserId(input.employeeId);

    if (!current) {
      throw new EmployeeProfileNotFoundError();
    }

    const profile = await this.profileRepository.setFacePhotoPath(
      input.employeeId,
      input.path,
    );

    return {
      profile,
      previousPath:
        current.face_photo_path && current.face_photo_path !== input.path
          ? current.face_photo_path
          : null,
    };
  }
}
