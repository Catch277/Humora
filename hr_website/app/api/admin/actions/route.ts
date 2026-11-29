/**
 * @swagger
 * /api/admin/actions:
 *   get:
 *     summary: Read the platform admin action log
 *     description: |
 *       Nhật ký thao tác của quản trị nền tảng (SCRUM-111): ai đã xem hay đổi dữ liệu của công ty nào.
 *       Bảng chỉ ghi thêm — không có policy UPDATE/DELETE — và tên quản trị viên được join tại thời điểm
 *       đọc, nên đổi tên một tài khoản không viết lại lịch sử.
 *     tags:
 *       - Platform administration
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 500, default: 200 }
 *     responses:
 *       200:
 *         description: Nhật ký, mới nhất trước.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PlatformAdminAction'
 *       400:
 *         description: limit không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       500:
 *         description: Không tải được nhật ký.
 *   post:
 *     summary: Record that an admin viewed or changed something
 *     description: |
 *       Ghi một dòng nhật ký, ví dụ khi quản trị viên mở hồ sơ một công ty. Người thực hiện luôn lấy từ
 *       phiên đăng nhập trong hàm SQL — không bao giờ từ thân yêu cầu.
 *     tags:
 *       - Platform administration
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [action, entityType]
 *             properties:
 *               action:
 *                 type: string
 *                 enum:
 *                   - VIEW_COMPANY
 *                   - SET_COMPANY_STATUS
 *                   - UPDATE_INQUIRY
 *                   - UPDATE_SUPPORT
 *                   - GRANT_ADMIN
 *                   - REVOKE_ADMIN
 *               entityType: { type: string }
 *               entityId: { type: string, nullable: true }
 *               entityLabel: { type: string, nullable: true }
 *     responses:
 *       201:
 *         description: Đã ghi nhật ký.
 *       400:
 *         description: Thao tác hoặc loại đối tượng không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.
 *       500:
 *         description: Không ghi được nhật ký.
 */
import { NextResponse, type NextRequest } from "next/server";

import { parseActionBody } from "@/app/api/_lib/platformBodies";
import {
  platformBadRequest,
  platformErrorResponse,
} from "@/app/api/_lib/platformErrorResponse";
import { requirePlatformAdmin } from "@/app/api/_lib/requirePlatformAdmin";
import { readJsonBody } from "@/app/api/_lib/crmRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { ListPlatformActionsUseCase } from "@/lib/usecases/ListPlatformActionsUseCase";
import { RecordPlatformActionUseCase } from "@/lib/usecases/RecordPlatformActionUseCase";

const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;

export async function GET(request: NextRequest) {
  const caller = await requirePlatformAdmin();

  if (!caller.ok) {
    return caller.response;
  }

  const rawLimit = request.nextUrl.searchParams.get("limit");

  let limit = DEFAULT_LIMIT;

  if (rawLimit !== null) {
    const parsed = Number(rawLimit);

    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
      return platformBadRequest(`limit phải là số nguyên từ 1 đến ${MAX_LIMIT}.`);
    }

    limit = parsed;
  }

  try {
    const actions = await new ListPlatformActionsUseCase(
      new SupabasePlatformRepository(),
    ).execute(limit);

    return NextResponse.json(actions);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to load the platform audit log.",
      "Không tải được nhật ký thao tác.",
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

  const body = parseActionBody(raw.value);

  if (!body.ok) {
    return platformBadRequest(body.error);
  }

  try {
    await new RecordPlatformActionUseCase(
      new SupabasePlatformRepository(),
    ).execute(body.value);

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to write the platform audit entry.",
      "Không ghi được nhật ký thao tác.",
    );
  }
}
