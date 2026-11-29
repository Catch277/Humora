/**
 * @swagger
 * /api/admin/support/{id}:
 *   patch:
 *     summary: Answer or close a support request
 *     description: |
 *       Cập nhật trạng thái và nội dung phản hồi của một yêu cầu hỗ trợ (SCRUM-111). Hàm SQL ghi nhật ký
 *       thao tác và gửi thông báo cho chủ sở hữu đã gửi yêu cầu.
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
 *                 enum: [NEW, IN_PROGRESS, ANSWERED, CLOSED]
 *               resolution:
 *                 type: string
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Yêu cầu sau khi cập nhật.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlatformSupportRequest'
 *       400:
 *         description: Trạng thái hoặc nội dung phản hồi không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       404:
 *         description: Không tìm thấy yêu cầu hỗ trợ này.
 *       500:
 *         description: Không cập nhật được yêu cầu hỗ trợ.
 */
import { NextResponse } from "next/server";

import {
  isUuid,
  parseSupportUpdateBody,
} from "@/app/api/_lib/platformBodies";
import {
  platformBadRequest,
  platformErrorResponse,
} from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import { readJsonBody } from "@/app/api/_lib/crmRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { UpdatePlatformSupportRequestUseCase } from "@/lib/usecases/UpdatePlatformSupportRequestUseCase";

export async function PATCH(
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

  const body = parseSupportUpdateBody(raw.value);

  if (!body.ok) {
    return platformBadRequest(body.error);
  }

  try {
    const updated = await new UpdatePlatformSupportRequestUseCase(
      new SupabasePlatformRepository(),
    ).execute({
      id,
      status: body.value.status,
      resolution: body.value.resolution,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to update the support request.",
      "Không cập nhật được yêu cầu hỗ trợ.",
    );
  }
}
