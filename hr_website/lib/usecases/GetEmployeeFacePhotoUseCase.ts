import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import type { IEmployeeProfileRepository } from "@/lib/domain/repositories/IEmployeeProfileRepository";
import { isManagerRole } from "@/lib/domain/roles";

/**
 * The outcome of asking for one employee's face photo.
 *
 * `found: false` and `path: null` are deliberately different answers: the first is "no record (or not
 * yours)" → `404`, the second is "the record exists and carries no photo yet" — the normal state of every
 * account before the owner uploads one.
 */
export type EmployeeFacePhotoLookup =
  | { found: false }
  | { found: true; path: string | null };

export type GetEmployeeFacePhotoInput = {
  employeeId: string;
  callerId: string;
  callerRole: string;
};

/**
 * Resolves the object path of one employee's reference face photo (SCRUM-105).
 *
 * Who may see a face is deliberately one rule wider than who may see the record: the employee themselves,
 * and anybody who reviews the timesheet (`attendance:view` — the manager and the owner, SCRUM-60/68). That
 * is the whole point of the reusable photo — a manager compares it with the check-in photo on `/attendance`
 * without reading anybody's contract, which stays owner-only (`employee_profiles_select_scope`).
 *
 * The path comes back exactly as stored; whether the object still exists is the storage helper's question.
 */
export class GetEmployeeFacePhotoUseCase {
  constructor(
    private readonly profileRepository: IEmployeeProfileRepository,
  ) {}

  async execute(
    input: GetEmployeeFacePhotoInput,
  ): Promise<EmployeeFacePhotoLookup> {
    const isSelf = input.employeeId === input.callerId;
    // `isManagerRole` is OWNER + MANAGER, which is exactly the pair that holds `attendance:view`
    // (`lib/accessPolicy.ts`) and therefore the pair that reviews the timesheet this face is compared with.
    const reviewsTimesheets = isManagerRole(input.callerRole);

    if (!isSelf && !reviewsTimesheets) {
      throw new EmployeeProfileForbiddenError();
    }

    // The path comes from `employee_face_photo(uuid)` — the one-column RPC that lets a manager read the face
    // without reading the contract. A record of another organization answers no row, which is the same `404` as
    // a person who does not exist and therefore never confirms an id.
    return this.profileRepository.findFacePhoto(input.employeeId);
  }
}
