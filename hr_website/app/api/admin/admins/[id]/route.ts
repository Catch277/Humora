/**
 * @swagger
 * /api/admin/admins/{id}:
 *   delete:
 *     summary: Remove a platform administrator
 *     description: |
 *       Bỏ quyền quản trị nền tảng của một tài khoản (SCRUM-109). Không ai tự bỏ quyền của chính mình, và
 *       quản trị viên cuối cùng không xoá được — nếu không sẽ không còn ai mở được khu vực quản trị.
 *     tags:
 *       - Platform administration
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Đã bỏ quyền.
 *       400:
 *         description: id không phải UUID.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Không phải quản trị viên, hoặc đang tự bỏ quyền của chính mình.
 *       404:
 *         description: Tài khoản này không có trong danh sách quản trị viên.
 *       409:
 *         description: Đây là quản trị viên cuối cùng.
 *       500:
 *         description: Không bỏ được quyền quản trị.
 */
import { NextResponse } from "next/server";

import { isUuid } from "@/app/api/_lib/platformBodies";
import {
  platformBadRequest,
  platformErrorResponse,
} from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { RevokePlatformAdminUseCase } from "@/lib/usecases/RevokePlatformAdminUseCase";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  const { id } = await context.params;

  if (!isUuid(id)) {
    return platformBadRequest("id phải là UUID.");
  }

  try {
    await new RevokePlatformAdminUseCase(
      new SupabasePlatformRepository(),
    ).execute({ userId: id, callerUserId: caller.userId });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to revoke platform admin.",
      "Không bỏ được quyền quản trị.",
    );
  }
}
