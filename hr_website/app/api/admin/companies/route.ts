/**
 * @swagger
 * /api/admin/companies:
 *   get:
 *     summary: List every organization on the platform
 *     description: |
 *       Bảng công ty của khu vực quản trị (SCRUM-112): tên, chủ sở hữu, số nhân sự, trạng thái và mức sử
 *       dụng. Dữ liệu đi qua `platform_company_overview()` — một hàm `security definer` có kiểm quyền —
 *       chứ không mở rộng RLS của `users`, nên không có đường đọc chéo tổ chức nào khác.
 *     tags:
 *       - Platform administration
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [ACTIVE, SUSPENDED, CLOSED]
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Danh sách công ty, mới nhất trước.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PlatformCompany'
 *       400:
 *         description: Tham số lọc không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       500:
 *         description: Không tải được danh sách công ty.
 */
import { NextResponse, type NextRequest } from "next/server";

import { platformBadRequest, platformErrorResponse } from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import {
  isPlatformCompanyStatus,
  type PlatformCompanyStatus,
} from "@/lib/domain/entities/PlatformCompany";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { ListPlatformCompaniesUseCase } from "@/lib/usecases/ListPlatformCompaniesUseCase";

export async function GET(request: NextRequest) {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  const params = request.nextUrl.searchParams;
  const rawStatus = params.get("status");

  let status: PlatformCompanyStatus | undefined;

  if (rawStatus !== null) {
    if (!isPlatformCompanyStatus(rawStatus)) {
      return platformBadRequest("status phải là ACTIVE, SUSPENDED hoặc CLOSED.");
    }

    status = rawStatus;
  }

  const search = params.get("search")?.trim() ?? "";

  try {
    const companies = await new ListPlatformCompaniesUseCase(
      new SupabasePlatformRepository(),
    ).execute({
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
    });

    return NextResponse.json(companies);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to load the platform companies.",
      "Không tải được danh sách công ty.",
    );
  }
}
