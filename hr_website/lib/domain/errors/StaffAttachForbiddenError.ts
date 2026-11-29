/**
 * SCRUM-106: the caller may not attach that account — either they are not the organization's owner, or the account
 * already belongs to **another** organization (a tenant boundary is never crossed by typing an address).
 *
 * The function in the database answers both with `42501`, and it does not say which: from the caller's side the two
 * are the same refusal, and telling an owner that "that email belongs to somebody else's company" would be a
 * membership oracle.
 */
export class StaffAttachForbiddenError extends Error {
  constructor() {
    super(
      "Chỉ chủ sở hữu tổ chức mới gắn được tài khoản, và tài khoản đó không được thuộc tổ chức khác.",
    );
    this.name = "StaffAttachForbiddenError";
  }
}
