/**
 * @swagger
 * /api/admin/inquiries/{id}:
 *   patch:
 *     summary: Answer or close a landing question
 *     description: |
 *       Chuyển một câu hỏi sang `ANSWERED` hoặc `CLOSED` (hoặc trả lại `NEW`), kèm ghi chú nội bộ. Việc ghi
 *       nhật ký và người xử lý do hàm SQL quyết định từ phiên đăng nhập.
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
 *                 enum: [NEW, ANSWERED, CLOSED]
 *               note:
 *                 type: string
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Câu hỏi sau khi cập nhật.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlatformInquiry'
 *       400:
 *         description: Trạng thái hoặc ghi chú không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       404:
 *         description: Không tìm thấy câu hỏi này.
 *       500:
 *         description: Không cập nhật được câu hỏi.
 */
import { NextResponse } from "next/server";

import {
  isUuid,
  parseInquiryUpdateBody,
} from "@/app/api/_lib/platformBodies";
import {
  platformBadRequest,
  platformErrorResponse,
} from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import { readJsonBody } from "@/app/api/_lib/crmRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { UpdatePlatformInquiryUseCase } from "@/lib/usecases/UpdatePlatformInquiryUseCase";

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

  const body = parseInquiryUpdateBody(raw.value);

  if (!body.ok) {
    return platformBadRequest(body.error);
  }

  try {
    const inquiry = await new UpdatePlatformInquiryUseCase(
      new SupabasePlatformRepository(),
    ).execute({ id, status: body.value.status, note: body.value.note });

    return NextResponse.json(inquiry);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to update the platform inquiry.",
      "Không cập nhật được câu hỏi.",
    );
  }
}
