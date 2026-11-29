/**
 * @swagger
 * /api/admin/inquiries:
 *   get:
 *     summary: List landing questions
 *     description: |
 *       Hộp thư câu hỏi gửi từ form liên hệ của landing site (SCRUM-110). Đây là dữ liệu của nền tảng,
 *       không thuộc tổ chức nào — chỉ quản trị viên nền tảng (SCRUM-109) đọc được. Lọc ở server theo
 *       trạng thái và từ khoá; `counts` luôn tính trên toàn bộ hộp thư.
 *     tags:
 *       - Platform administration
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [NEW, ANSWERED, CLOSED]
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Danh sách câu hỏi mới nhất trước, kèm số lượng theo trạng thái.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlatformInquiryList'
 *       400:
 *         description: Tham số lọc không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       500:
 *         description: Không tải được danh sách câu hỏi.
 */
import { NextResponse, type NextRequest } from "next/server";

import { platformBadRequest, platformErrorResponse } from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import {
  isPlatformInquiryStatus,
  type PlatformInquiryStatus,
} from "@/lib/domain/entities/PlatformInquiry";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { ListPlatformInquiriesUseCase } from "@/lib/usecases/ListPlatformInquiriesUseCase";

export async function GET(request: NextRequest) {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  const params = request.nextUrl.searchParams;
  const rawStatus = params.get("status");

  let status: PlatformInquiryStatus | undefined;

  if (rawStatus !== null) {
    if (!isPlatformInquiryStatus(rawStatus)) {
      return platformBadRequest("status phải là NEW, ANSWERED hoặc CLOSED.");
    }

    status = rawStatus;
  }

  const search = params.get("search")?.trim() ?? "";

  try {
    const result = await new ListPlatformInquiriesUseCase(
      new SupabasePlatformRepository(),
    ).execute({
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
    });

    return NextResponse.json(result);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to load the platform inquiries.",
      "Không tải được danh sách câu hỏi.",
    );
  }
}
