/**
 * @swagger
 * /api/employee-profiles/{userId}/face-photo:
 *   get:
 *     summary: Get a short-lived URL for one employee's reference face photo
 *     description: |
 *       Trả về liên kết có chữ ký (60 giây) cho **ảnh khuôn mặt dùng lại** của một nhân viên (SCRUM-105),
 *       lưu trong bucket private `employee-face-photos`. Hồ sơ giữ **đường dẫn object**, không giữ URL, nên
 *       trình duyệt chỉ đọc được ảnh qua endpoint này.
 *
 *       Hai lớp quyết định ai xem được: RPC `employee_face_photo(uuid)` chỉ trả **một cột** (đường dẫn ảnh) cho
 *       chính nhân viên đó hoặc quản lý/chủ sở hữu cùng tổ chức, và policy của Storage chỉ ký ảnh **của chính
 *       người gọi** hoặc ảnh trong tổ chức của quản lý/chủ sở hữu. Nhờ vậy quản lý chi nhánh đối chiếu được ảnh
 *       hồ sơ với ảnh chấm công trên `/attendance` mà không đọc được hợp đồng của nhân viên đó.
 *
 *       Một hồ sơ chưa có ảnh trả `404` — trạng thái bình thường trước khi chủ sở hữu tải ảnh lên.
 *     tags:
 *       - Employee profiles
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID tài khoản mà ảnh thuộc về.
 *     responses:
 *       200:
 *         description: Liên kết có chữ ký và thời điểm hết hạn.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/FacePhotoLink'
 *       400:
 *         description: ID không phải UUID.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Người gọi không phải nhân viên đó và cũng không phải quản lý/chủ sở hữu.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Không có hồ sơ, chưa có ảnh, hoặc ảnh không còn trong kho lưu trữ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không ký được liên kết (lỗi kho lưu trữ hoặc chưa chạy `SCRUM-105`).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *   post:
 *     summary: Upload (or replace) one employee's reference face photo
 *     description: |
 *       Tải **một** ảnh khuôn mặt lên bucket private `employee-face-photos` (SCRUM-105) rồi trỏ hồ sơ của
 *       nhân viên vào object mới. Nhân viên được tải ảnh của chính mình; chủ sở hữu tổ chức được tải cho
 *       bất kỳ ai trong tổ chức.
 *
 *       Ảnh thay thế là một object **mới** (`face-<thời điểm>.<ext>`): bucket cố ý không có policy UPDATE, và
 *       object cũ được xoá ngay sau khi hồ sơ đã trỏ sang ảnh mới — best-effort, vì hồ sơ mới là dữ liệu
 *       đúng; một lần xoá lỗi chỉ để lại tệp không còn ai tham chiếu.
 *
 *       Giới hạn: tối đa 5 MB, chỉ nhận `image/jpeg`, `image/png`, `image/webp`.
 *     tags:
 *       - Employee profiles
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file]
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Ảnh khuôn mặt (JPEG/PNG/WebP, tối đa 5 MB).
 *     responses:
 *       200:
 *         description: Hồ sơ sau khi cập nhật, kèm liên kết có chữ ký của ảnh mới.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [profile, url, expires_at]
 *               properties:
 *                 profile:
 *                   $ref: '#/components/schemas/EmployeeProfile'
 *                 url:
 *                   type: string
 *                   format: uri
 *                 expires_at:
 *                   type: string
 *                   format: date-time
 *       400:
 *         description: Không có tệp, sai định dạng, quá 5 MB, hoặc đường dẫn ảnh không hợp lệ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Người gọi không phải nhân viên đó và cũng không phải chủ sở hữu tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Tài khoản đó chưa có hồ sơ nhân sự.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không tải được ảnh lên kho lưu trữ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *   delete:
 *     summary: Remove one employee's reference face photo
 *     description: |
 *       Gỡ ảnh khuôn mặt khỏi hồ sơ (SCRUM-105) và xoá object khỏi bucket. Nhân viên được gỡ ảnh của chính
 *       mình, chủ sở hữu được gỡ cho bất kỳ ai trong tổ chức. Hồ sơ vẫn còn — chỉ `face_photo_path` trở về
 *       `null`, đúng như trước lần tải đầu tiên.
 *     tags:
 *       - Employee profiles
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Hồ sơ sau khi gỡ ảnh.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EmployeeProfile'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Người gọi không phải nhân viên đó và cũng không phải chủ sở hữu tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Tài khoản đó chưa có hồ sơ nhân sự.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không gỡ được ảnh.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

import { NextResponse } from "next/server";

import { requireCaller } from "@/app/api/_lib/requireCaller";
import { UUID_PATTERN } from "@/app/api/employee-profiles/_lib/employeeProfileRequest";
import {
  EMPLOYEE_FACE_PHOTO_MAX_BYTES,
  isEmployeeFacePhotoMimeType,
  isEmployeeFacePhotoPath,
} from "@/lib/domain/entities/EmployeeFacePhoto";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import { EmployeeProfileInputError } from "@/lib/domain/errors/EmployeeProfileInputError";
import { EmployeeProfileNotFoundError } from "@/lib/domain/errors/EmployeeProfileNotFoundError";
import {
  deleteEmployeeFacePhoto,
  signEmployeeFacePhoto,
  uploadEmployeeFacePhoto,
} from "@/lib/infrastructure/employeeFacePhotoStorage";
import { SupabaseEmployeeProfileRepository } from "@/lib/infrastructure/repositories/SupabaseEmployeeProfileRepository";
import { GetEmployeeFacePhotoUseCase } from "@/lib/usecases/GetEmployeeFacePhotoUseCase";
import { SetEmployeeFacePhotoUseCase } from "@/lib/usecases/SetEmployeeFacePhotoUseCase";

/**
 * The three failures a photo call can *expect*, mapped once for the three handlers. Everything else is a `500`
 * with a sentence the screen can render and an English line in the log.
 */
function failureResponse(
  error: unknown,
  logLabel: string,
  message: string,
): NextResponse {
  if (error instanceof EmployeeProfileInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (error instanceof EmployeeProfileForbiddenError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  if (error instanceof EmployeeProfileNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  console.error(logLabel, error);

  return NextResponse.json({ error: message }, { status: 500 });
}

/**
 * Signs one employee's reference face photo.
 *
 * `requireCaller()` rather than a capability: an employee may fetch their own face, and the pair that may
 * fetch somebody else's (`attendance:view`, i.e. manager and owner) is decided by the use case and repeated by
 * the storage policy — the same two-layer shape as `GET /api/attendance/{id}/photo`.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;

  if (!UUID_PATTERN.test(userId)) {
    return NextResponse.json(
      { error: "ID nhân viên phải là UUID." },
      { status: 400 },
    );
  }

  try {
    const caller = await requireCaller();

    if (!caller.ok) {
      return caller.response;
    }

    const lookup = new GetEmployeeFacePhotoUseCase(
      new SupabaseEmployeeProfileRepository(),
    );
    const photo = await lookup.execute({
      employeeId: userId,
      callerId: caller.userId,
      callerRole: caller.role,
    });

    if (!photo.found) {
      return NextResponse.json(
        { error: "Không tìm thấy hồ sơ nhân sự." },
        { status: 404 },
      );
    }

    if (!photo.path) {
      return NextResponse.json(
        { error: "Nhân viên này chưa có ảnh hồ sơ." },
        { status: 404 },
      );
    }

    // A value outside the documented shape is a hand-written row: never hand it to the browser as an address,
    // and never let it reach the storage client as a bucket path.
    if (!isEmployeeFacePhotoPath(photo.path)) {
      console.error("Employee face photo path is not in the documented shape", {
        userId,
      });

      return NextResponse.json(
        { error: "Ảnh hồ sơ không còn trong kho lưu trữ." },
        { status: 404 },
      );
    }

    const link = await signEmployeeFacePhoto(photo.path.trim());

    if (!link.ok) {
      if (link.missing) {
        return NextResponse.json(
          { error: "Ảnh hồ sơ không còn trong kho lưu trữ." },
          { status: 404 },
        );
      }

      console.error("Unable to sign employee face photo", link.error);

      return NextResponse.json(
        { error: "Không thể tải ảnh hồ sơ." },
        { status: 500 },
      );
    }

    return NextResponse.json({ url: link.url, expires_at: link.expiresAt });
  } catch (error) {
    return failureResponse(
      error,
      "Failed to sign employee face photo",
      "Không thể tải ảnh hồ sơ.",
    );
  }
}


/**
 * Uploads a replacement photo and points the record at it.
 *
 * The object is written **before** the row is updated — the bucket's insert policy is what decides whether this
 * caller may write into that employee's folder, so an unauthorised upload is refused by the database instead of
 * by a check the route could get wrong. If the row update then fails (no record yet, or a folder that is not
 * this employee's), the just-uploaded object is removed again so a failed request leaves nothing behind.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;

  if (!UUID_PATTERN.test(userId)) {
    return NextResponse.json(
      { error: "ID nhân viên phải là UUID." },
      { status: 400 },
    );
  }

  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu tải lên không hợp lệ." },
      { status: 400 },
    );
  }

  const file = form.get("file");

  if (file === null || typeof file === "string") {
    return NextResponse.json(
      { error: "Thiếu tệp ảnh (trường file)." },
      { status: 400 },
    );
  }

  if (file.size === 0) {
    return NextResponse.json({ error: "Tệp ảnh rỗng." }, { status: 400 });
  }

  if (file.size > EMPLOYEE_FACE_PHOTO_MAX_BYTES) {
    return NextResponse.json(
      { error: "Ảnh hồ sơ tối đa 5 MB." },
      { status: 400 },
    );
  }

  if (!isEmployeeFacePhotoMimeType(file.type)) {
    return NextResponse.json(
      { error: "Chỉ nhận ảnh JPEG, PNG hoặc WebP." },
      { status: 400 },
    );
  }

  try {
    const caller = await requireCaller();

    if (!caller.ok) {
      return caller.response;
    }

    const stored = await uploadEmployeeFacePhoto({
      employeeId: userId,
      body: await file.arrayBuffer(),
      contentType: file.type,
    });

    if (!stored.ok) {
      console.error("Unable to upload employee face photo", stored.error);

      return NextResponse.json(
        { error: "Không thể tải ảnh hồ sơ lên kho lưu trữ." },
        { status: 500 },
      );
    }

    let saved: Awaited<ReturnType<SetEmployeeFacePhotoUseCase["execute"]>>;

    try {
      const setPhoto = new SetEmployeeFacePhotoUseCase(
        new SupabaseEmployeeProfileRepository(),
      );
      saved = await setPhoto.execute({
        employeeId: userId,
        callerId: caller.userId,
        callerRole: caller.role,
        path: stored.path,
      });
    } catch (error) {
      // The row refused the new path, so the object must not stay: an unreferenced file in a private bucket is
      // exactly the orphan the attendance retention selector had to learn to report (SCRUM-95 §6).
      const cleanup = await deleteEmployeeFacePhoto(stored.path);

      if (!cleanup.ok) {
        console.error(
          "Unable to remove the orphaned employee face photo",
          cleanup.error,
        );
      }

      throw error;
    }

    if (saved.previousPath) {
      const removed = await deleteEmployeeFacePhoto(saved.previousPath);

      if (!removed.ok) {
        // Best effort: the record already points at the new object, so a failure here only leaves an old file
        // nobody references.
        console.error("Unable to remove the replaced face photo", removed.error);
      }
    }

    const link = await signEmployeeFacePhoto(stored.path);

    return NextResponse.json({
      profile: saved.profile,
      url: link.ok ? link.url : null,
      expires_at: link.ok ? link.expiresAt : null,
    });
  } catch (error) {
    return failureResponse(
      error,
      "Failed to store the employee face photo",
      "Không thể lưu ảnh hồ sơ.",
    );
  }
}


/**
 * Removes the photo: the record forgets the path and the object is deleted. The record itself stays — an
 * employee without a photo is the state every account starts in, not a missing record.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;

  if (!UUID_PATTERN.test(userId)) {
    return NextResponse.json(
      { error: "ID nhân viên phải là UUID." },
      { status: 400 },
    );
  }

  try {
    const caller = await requireCaller();

    if (!caller.ok) {
      return caller.response;
    }

    const clearPhoto = new SetEmployeeFacePhotoUseCase(
      new SupabaseEmployeeProfileRepository(),
    );
    const saved = await clearPhoto.execute({
      employeeId: userId,
      callerId: caller.userId,
      callerRole: caller.role,
      path: null,
    });

    if (saved.previousPath) {
      const removed = await deleteEmployeeFacePhoto(saved.previousPath);

      if (!removed.ok) {
        console.error("Unable to remove the face photo", removed.error);
      }
    }

    return NextResponse.json(saved.profile);
  } catch (error) {
    return failureResponse(
      error,
      "Failed to remove the employee face photo",
      "Không thể gỡ ảnh hồ sơ.",
    );
  }
}

