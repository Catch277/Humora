/**
 * SCRUM-106: no login exists for that address. The account is looked up in `auth.users` — `public.users` carries no
 * email column — so this is the answer for a typo as well as for an address nobody has ever signed up with.
 */
export class StaffAccountNotFoundError extends Error {
  constructor() {
    super("Không tìm thấy tài khoản đăng nhập với email đó.");
    this.name = "StaffAccountNotFoundError";
  }
}
