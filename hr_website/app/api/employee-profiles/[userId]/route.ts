/**
 * @swagger
 * /api/employee-profiles/{userId}:
 *   put:
 *     summary: Create or replace one employee's record
 *     description: |
 *       Lưu hồ sơ nhân sự của một tài khoản (SCRUM-105) — biểu mẫu "Hồ sơ" trên `/staff`. Một tài khoản có
 *       đúng một hồ sơ, nên lần gọi đầu tạo và những lần sau thay thế (upsert theo `userId`).
 *
 *       Chỉ chủ sở hữu tổ chức (`staff:manage`) được ghi. Ảnh khuôn mặt **không** đi qua endpoint này: nó có
 *       endpoint riêng vì đó là cột duy nhất nhân viên được tự đổi trên hồ sơ của mình.
 *
 *       Các quy tắc được kiểm trước khi ghi, để người dùng đọc được câu nói rõ trường nào sai thay vì một
 *       lỗi ràng buộc của CSDL:
 *         * `employment_type` phải là `PROBATION` (thử việc) hoặc `OFFICIAL` (chính thức);
 *         * `probation_end_date` và `contract_end_date` phải bằng hoặc sau `start_date`;
 *         * `date_of_birth` không được ở tương lai;
 *         * ngày phải tồn tại thật (`2026-02-31` bị từ chối).
 *
 *       Trường không gửi lên được lưu là `null` ("chưa điền") — endpoint này thay thế toàn bộ hồ sơ, không
 *       phải cập nhật từng phần.
 *     tags:
 *       - Employee profiles
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID tài khoản (bảng `users`) mà hồ sơ thuộc về.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/EmployeeProfileInput'
 *     responses:
 *       200:
 *         description: Hồ sơ sau khi lưu.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EmployeeProfile'
 *       400:
 *         description: ID không phải UUID, JSON không hợp lệ, hoặc một trường sai quy tắc (câu trả lời nêu tên trường).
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
 *         description: Vai trò của người gọi không phải chủ sở hữu tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Không có tài khoản đó trong tổ chức của người gọi.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không lưu được hồ sơ (lỗi CSDL hoặc `SCRUM-105` chưa được chạy).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

import { NextResponse } from "next/server";

import { requireCapability } from "@/app/api/_lib/requireCaller";
import {
  parseEmployeeProfileRequest,
  UUID_PATTERN,
} from "@/app/api/employee-profiles/_lib/employeeProfileRequest";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import { EmployeeProfileInputError } from "@/lib/domain/errors/EmployeeProfileInputError";
import { EmployeeProfileNotFoundError } from "@/lib/domain/errors/EmployeeProfileNotFoundError";
import { StaffNotFoundError } from "@/lib/domain/errors/StaffNotFoundError";
import { SupabaseEmployeeProfileRepository } from "@/lib/infrastructure/repositories/SupabaseEmployeeProfileRepository";
import { SaveEmployeeProfileUseCase } from "@/lib/usecases/SaveEmployeeProfileUseCase";

export async function PUT(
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

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Nội dung yêu cầu không phải JSON hợp lệ." },
      { status: 400 },
    );
  }

  const parsed = parseEmployeeProfileRequest(payload);

  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const caller = await requireCapability("staff:manage");

    if (!caller.ok) {
      return caller.response;
    }

    const saveProfile = new SaveEmployeeProfileUseCase(
      new SupabaseEmployeeProfileRepository(),
    );
    const profile = await saveProfile.execute({
      callerRole: caller.role,
      userId,
      ...parsed.input,
    });

    return NextResponse.json(profile);
  } catch (error) {
    if (error instanceof EmployeeProfileInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof EmployeeProfileForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    if (error instanceof StaffNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof EmployeeProfileNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    console.error("Failed to save the employee profile", error);

    return NextResponse.json(
      { error: "Không thể lưu hồ sơ nhân sự." },
      { status: 500 },
    );
  }
}
