/**
 * @swagger
 * /api/admin/support:
 *   get:
 *     summary: List support requests from every company
 *     description: |
 *       Hàng đợi hỗ trợ của nền tảng (SCRUM-111), mọi tổ chức, mới nhất trước. Mỗi hàng mang tên công ty
 *       tại thời điểm gửi, nên đổi tên tổ chức sau đó không làm mất dấu vết.
 *     tags:
 *       - Platform administration
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [NEW, IN_PROGRESS, ANSWERED, CLOSED]
 *     responses:
 *       200:
 *         description: Danh sách yêu cầu hỗ trợ.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PlatformSupportRequest'
 *       400:
 *         description: Trạng thái lọc không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       500:
 *         description: Không tải được hàng đợi hỗ trợ.
 */
import { NextResponse, type NextRequest } from "next/server";

import { platformBadRequest, platformErrorResponse } from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import {
  isPlatformSupportStatus,
  type PlatformSupportStatus,
} from "@/lib/domain/entities/PlatformSupportRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { ListPlatformSupportRequestsUseCase } from "@/lib/usecases/ListPlatformSupportRequestsUseCase";

export async function GET(request: NextRequest) {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  const rawStatus = request.nextUrl.searchParams.get("status");

  let status: PlatformSupportStatus | undefined;

  if (rawStatus !== null) {
    if (!isPlatformSupportStatus(rawStatus)) {
      return platformBadRequest(
        "status phải là NEW, IN_PROGRESS, ANSWERED hoặc CLOSED.",
      );
    }

    status = rawStatus;
  }

  try {
    const requests = await new ListPlatformSupportRequestsUseCase(
      new SupabasePlatformRepository(),
    ).execute(status ? { status } : {});

    return NextResponse.json(requests);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to load the support requests.",
      "Không tải được hàng đợi hỗ trợ.",
    );
  }
}
