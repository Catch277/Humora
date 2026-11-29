/**
 * @swagger
 * /api/employee-profiles:
 *   get:
 *     summary: List the organization's employee records
 *     description: |
 *       Hồ sơ nhân sự của tổ chức (SCRUM-105): loại hình làm việc (thử việc / chính thức), chức danh, ngày
 *       vào làm, ngày kết thúc thử việc và ngày hết hạn hợp đồng, thông tin liên hệ, và đường dẫn ảnh khuôn
 *       mặt dùng lại (không phải URL — xem `GET /api/employee-profiles/{userId}/face-photo`).
 *
 *       Chỉ chủ sở hữu tổ chức đọc được danh sách này (`staff:manage`), vì đây là dữ liệu hợp đồng và cá
 *       nhân: `employee_profiles_select_scope` chỉ cho chính nhân viên đọc hồ sơ của mình, còn quản lý chi
 *       nhánh không đọc hồ sơ của người khác. Ảnh khuôn mặt là ngoại lệ duy nhất — quản lý xem được để đối
 *       chiếu với ảnh chấm công.
 *
 *       Hồ sơ chỉ tồn tại sau lần đầu chủ sở hữu lưu biểu mẫu trên `/staff`; một tài khoản chưa có hồ sơ
 *       không xuất hiện trong danh sách này.
 *     tags:
 *       - Employee profiles
 *     responses:
 *       200:
 *         description: Danh sách hồ sơ nhân sự, sắp xếp theo ngày vào làm mới nhất.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/EmployeeProfile'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: |
 *           Tài khoản chưa có hồ sơ người dùng, hoặc vai trò không phải chủ sở hữu tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: |
 *           Không tải được hồ sơ (thường là do `SCRUM-105_employee_profiles.sql` chưa được chạy).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

import { NextResponse } from "next/server";

import { requireCapability } from "@/app/api/_lib/requireCaller";
import { EmployeeProfileForbiddenError } from "@/lib/domain/errors/EmployeeProfileForbiddenError";
import { SupabaseEmployeeProfileRepository } from "@/lib/infrastructure/repositories/SupabaseEmployeeProfileRepository";
import { ListEmployeeProfilesUseCase } from "@/lib/usecases/ListEmployeeProfilesUseCase";

/**
 * The list `/staff` reads beside `GET /api/users`.
 *
 * Deliberately a resource of its own instead of extra columns on `/api/users`: the staff directory is selected
 * by every picker in the app (schedules, branches, requests) and must keep working on a database without
 * `SCRUM-105`, while this endpoint can answer `500` with its own sentence and leave the table editable.
 */
export async function GET() {
  try {
    const caller = await requireCapability("staff:manage");

    if (!caller.ok) {
      return caller.response;
    }

    const listProfiles = new ListEmployeeProfilesUseCase(
      new SupabaseEmployeeProfileRepository(),
    );
    const profiles = await listProfiles.execute({ callerRole: caller.role });

    return NextResponse.json(profiles);
  } catch (error) {
    if (error instanceof EmployeeProfileForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    console.error("Failed to load employee profiles", error);

    return NextResponse.json(
      { error: "Không thể tải hồ sơ nhân sự." },
      { status: 500 },
    );
  }
}
