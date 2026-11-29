/**
 * @swagger
 * /api/organizations/accounts/attach:
 *   post:
 *     summary: Attach an existing login to the caller's organization
 *     description: |
 *       Gắn một tài khoản **đã có** vào tổ chức của người gọi (SCRUM-106) — dùng khi nhân viên đã đăng nhập được
 *       trên app mobile nhưng chưa xuất hiện trong danh sách nhân sự ở web.
 *
 *       Nguyên nhân: `users.organization_id` còn `null`. Policy `users_select_authenticated` chỉ cho đọc tài khoản
 *       của chính mình hoặc của tổ chức đang đăng nhập, nên một tài khoản chưa thuộc tổ chức nào thì chủ sở hữu
 *       **không đọc được** — vì vậy cũng không sửa được bằng API thường. Endpoint này gọi hàm
 *       `attach_staff_account(email, role)` (security definer) để làm việc đó dưới quyền của chính chủ sở hữu:
 *
 *         * chỉ chủ sở hữu tổ chức (`is_organization_owner()`);
 *         * tìm tài khoản theo email trong `auth.users` (bảng `public.users` không có cột email);
 *         * **không bao giờ** chuyển một tài khoản đang thuộc tổ chức khác — trả `403`;
 *         * ghi luôn dòng trong danh sách chờ của tổ chức và đánh dấu đã dùng, vì chủ sở hữu đã quyết định thay
 *           cho bước nhập mã tham gia.
 *
 *       Sau khi gắn, tài khoản xuất hiện ngay trong `GET /api/users` và có thể gán chi nhánh, xếp ca, xem bảng công.
 *     tags:
 *       - Organizations
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, role]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 description: Email đăng nhập của tài khoản cần gắn (không phân biệt hoa thường).
 *               role:
 *                 type: string
 *                 enum: [EMPLOYEE, MANAGER]
 *                 description: Vai trò trong tổ chức; OWNER không cấp được qua endpoint này.
 *     responses:
 *       200:
 *         description: Tài khoản đã được gắn vào tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [user_id, full_name]
 *               properties:
 *                 user_id:
 *                   type: string
 *                   format: uuid
 *                 full_name:
 *                   type: string
 *       400:
 *         description: Email không hợp lệ hoặc vai trò không phải EMPLOYEE/MANAGER.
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
 *         description: Không phải chủ sở hữu tổ chức, hoặc tài khoản đang thuộc tổ chức khác.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Không có tài khoản đăng nhập nào với email đó.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không gắn được (lỗi CSDL, hoặc `SCRUM-106` chưa được chạy).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

import { NextResponse } from "next/server";

import { requireCapability } from "@/app/api/_lib/requireCaller";
import { INVITE_ROLES, type InviteRole } from "@/lib/domain/entities/OrganizationInvite";
import { StaffAccountNotFoundError } from "@/lib/domain/errors/StaffAccountNotFoundError";
import { StaffAttachForbiddenError } from "@/lib/domain/errors/StaffAttachForbiddenError";
import { StaffProvisioningInputError } from "@/lib/domain/errors/StaffProvisioningInputError";
import { SupabaseUserRepository } from "@/lib/infrastructure/repositories/SupabaseUserRepository";
import { AttachStaffAccountUseCase } from "@/lib/usecases/AttachStaffAccountUseCase";

const ROLE_SET: ReadonlySet<string> = new Set(INVITE_ROLES);

export async function POST(request: Request) {
  let body: { email?: unknown; role?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Nội dung yêu cầu phải là JSON hợp lệ." },
      { status: 400 },
    );
  }

  if (typeof body.email !== "string" || body.email.trim().length === 0) {
    return NextResponse.json(
      { error: "email là bắt buộc." },
      { status: 400 },
    );
  }

  if (typeof body.role !== "string" || !ROLE_SET.has(body.role)) {
    return NextResponse.json(
      { error: "role phải là EMPLOYEE hoặc MANAGER." },
      { status: 400 },
    );
  }

  try {
    const caller = await requireCapability("organization:manage");

    if (!caller.ok) {
      return caller.response;
    }

    const attach = new AttachStaffAccountUseCase(new SupabaseUserRepository());
    const result = await attach.execute({
      callerRole: caller.role,
      email: body.email,
      role: body.role as InviteRole,
    });

    return NextResponse.json({
      user_id: result.userId,
      full_name: result.fullName,
    });
  } catch (error) {
    if (error instanceof StaffProvisioningInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof StaffAttachForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    if (error instanceof StaffAccountNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    console.error("Failed to attach the staff account", error);

    return NextResponse.json(
      { error: "Không gắn được tài khoản. Vui lòng thử lại." },
      { status: 500 },
    );
  }
}
