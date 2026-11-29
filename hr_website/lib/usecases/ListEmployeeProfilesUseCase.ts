import type { EmployeeProfile } from "@/lib/domain/entities/EmployeeProfile";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import type { IEmployeeProfileRepository } from "@/lib/domain/repositories/IEmployeeProfileRepository";
import { isOwnerRole } from "@/lib/domain/roles";

export type ListEmployeeProfilesInput = {
  callerRole: string;
};

/**
 * The employment records of the organization, for `/staff` (SCRUM-105).
 *
 * Owner-only, and the rule is repeated here on purpose: `GET /api/employee-profiles` is already behind
 * `requireCapability("staff:manage")` and `employee_profiles_select_scope` scopes the rows, but a use case
 * that trusted its caller would be the one place an in-process call could read somebody's contract.
 */
export class ListEmployeeProfilesUseCase {
  constructor(
    private readonly profileRepository: IEmployeeProfileRepository,
  ) {}

  async execute(input: ListEmployeeProfilesInput): Promise<EmployeeProfile[]> {
    if (!isOwnerRole(input.callerRole)) {
      throw new EmployeeProfileForbiddenError();
    }

    return this.profileRepository.findAll();
  }
}
