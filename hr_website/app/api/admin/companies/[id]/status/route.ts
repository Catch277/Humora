/**
 * @swagger
 * /api/admin/companies/{id}/status:
 *   post:
 *     summary: Mark a company active, suspended or closed
 *     description: |
 *       Ghi trạng thái của một tổ chức (SCRUM-112). Đây là *báo cáo*: chưa có policy nào đọc cột này, nên
 *       một công ty bị tạm ngưng vẫn truy cập được cho tới khi có thay đổi riêng quyết định "tạm ngưng"
 *       nghĩa là gì. Hàm SQL ghi nhật ký và báo cho chủ sở hữu của tổ chức đó.
 *     tags:
 *       - Platform administration
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, SUSPENDED, CLOSED]
 *               note:
 *                 type: string
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Trạng thái mới của công ty.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [id, status]
 *               properties:
 *                 id: { type: string, format: uuid }
 *                 status: { type: string }
 *       400:
 *         description: Trạng thái hoặc ghi chú không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       404:
 *         description: Không tìm thấy công ty này.
 *       500:
 *         description: Không đổi được trạng thái công ty.
 */
import { NextResponse } from "next/server";

import {
  isUuid,
  parseCompanyStatusBody,
} from "@/app/api/_lib/platformBodies";
import {
  platformBadRequest,
  platformErrorResponse,
} from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import { readJsonBody } from "@/app/api/_lib/crmRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { SetPlatformCompanyStatusUseCase } from "@/lib/usecases/SetPlatformCompanyStatusUseCase";

export async function POST(
  request: Request,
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

  const raw = await readJsonBody(request);

  if (!raw.ok) {
    return platformBadRequest(raw.error);
  }

  const body = parseCompanyStatusBody(raw.value);

  if (!body.ok) {
    return platformBadRequest(body.error);
  }

  try {
    await new SetPlatformCompanyStatusUseCase(
      new SupabasePlatformRepository(),
    ).execute({ id, status: body.value.status, note: body.value.note });

    return NextResponse.json({ id, status: body.value.status });
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to change the company status.",
      "Không đổi được trạng thái công ty.",
    );
  }
}
