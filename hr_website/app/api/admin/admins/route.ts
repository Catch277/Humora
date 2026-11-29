/**
 * @swagger
 * /api/admin/admins:
 *   get:
 *     summary: List platform administrators
 *     description: |
 *       Danh sách tài khoản được quyền quản trị nền tảng (SCRUM-109). Quyền này không phải một vai trò của
 *       tổ chức: nó nằm trong bảng riêng và là nguồn duy nhất quyết định ai vào được khu vực quản trị.
 *     tags:
 *       - Platform administration
 *     responses:
 *       200:
 *         description: Danh sách quản trị viên nền tảng.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PlatformAdmin'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       500:
 *         description: Không tải được danh sách quản trị viên.
 *   post:
 *     summary: Appoint a platform administrator
 *     description: |
 *       Thêm một tài khoản vào danh sách theo email đăng nhập. Email phải thuộc một tài khoản đã tồn tại:
 *       hàm SQL tra `auth.users` và trả `404` khi không thấy, thay vì ghi một hàng trỏ vào hư không.
 *     tags:
 *       - Platform administration
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email: { type: string, format: email }
 *               note: { type: string, nullable: true }
 *     responses:
 *       201:
 *         description: Đã thêm quản trị viên.
 *       400:
 *         description: Email hoặc ghi chú không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       404:
 *         description: Không tìm thấy tài khoản đăng nhập với email này.
 *       500:
 *         description: Không thêm được quản trị viên.
 */
import { NextResponse } from "next/server";

import { parseAdminGrantBody } from "@/app/api/_lib/platformBodies";
import {
  platformBadRequest,
  platformErrorResponse,
} from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import { readJsonBody } from "@/app/api/_lib/crmRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { GrantPlatformAdminUseCase } from "@/lib/usecases/GrantPlatformAdminUseCase";
import { ListPlatformAdminsUseCase } from "@/lib/usecases/ListPlatformAdminsUseCase";

export async function GET() {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  try {
    const admins = await new ListPlatformAdminsUseCase(
      new SupabasePlatformRepository(),
    ).execute();

    return NextResponse.json(admins);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to load the platform admins.",
      "Không tải được danh sách quản trị viên.",
    );
  }
}

export async function POST(request: Request) {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  const raw = await readJsonBody(request);

  if (!raw.ok) {
    return platformBadRequest(raw.error);
  }

  const body = parseAdminGrantBody(raw.value);

  if (!body.ok) {
    return platformBadRequest(body.error);
  }

  try {
    await new GrantPlatformAdminUseCase(
      new SupabasePlatformRepository(),
    ).execute({ email: body.value.email, note: body.value.note });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to grant platform admin.",
      "Không thêm được quản trị viên.",
    );
  }
}
