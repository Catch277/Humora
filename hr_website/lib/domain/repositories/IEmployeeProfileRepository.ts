import type {
  EmployeeProfile,
  SaveEmployeeProfileInput,
} from "@/lib/domain/entities/EmployeeProfile";

/**
 * The employment record of one account (SCRUM-105). One row per user, keyed by `user_id`.
 *
 * The face photo travels through the two narrow methods at the bottom instead of the general `save`: it is
 * the only column an EMPLOYEE may write on their own row (the SQL guard in `SCRUM-105` copies every other
 * column back), so the two call paths are kept visibly apart in the code as well as in the database.
 */
export interface IEmployeeProfileRepository {
  /** Every record the caller may read — the whole organization for its owner, only their own otherwise. */
  findAll(): Promise<EmployeeProfile[]>;
  findByUserId(userId: string): Promise<EmployeeProfile | null>;
  /**
   * **Only** the face-photo path, through the `employee_face_photo(uuid)` RPC — for a caller who may not read the
   * record at all. A manager compares the photo with a check-in photo without seeing a phone number or a contract
   * date, which RLS cannot express (it filters rows, not columns).
   *
   * `found: false` means the record is invisible to this caller (or does not exist).
   */
  findFacePhoto(
    userId: string,
  ): Promise<{ found: false } | { found: true; path: string | null }>;
  /** Creates or replaces the employment fields; the photo path is left as it is. */
  save(input: SaveEmployeeProfileInput): Promise<EmployeeProfile>;
  /** Points the record at a new object path (`null` clears the photo). */
  setFacePhotoPath(
    userId: string,
    path: string | null,
  ): Promise<EmployeeProfile>;
}
