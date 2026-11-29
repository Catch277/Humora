/**
 * SCRUM-105: the employment record (contract, probation, personal contact data) is the organization
 * owner's, exactly like the staff administration screen it is edited from (`staff:manage`). A manager runs
 * the operation; a manager does not read somebody's probation deadline.
 *
 * The face *photo* is the deliberate exception (a manager compares it with a check-in photo on
 * `/attendance`), and that rule lives in `GetEmployeeFacePhotoUseCase` — not in this error.
 */
export class EmployeeProfileForbiddenError extends Error {
  constructor() {
    super("Chỉ chủ sở hữu tổ chức mới xem và sửa được hồ sơ nhân sự.");
    this.name = "EmployeeProfileForbiddenError";
  }
}
