/**
 * @swagger
 * /api/support:
 *   get:
 *     summary: List my organization's support requests
 *     description: |
 *       Các yêu cầu hỗ trợ mà tổ chức của người gọi đã gửi lên nền tảng (SCRUM-111). Chỉ chủ sở hữu tổ chức
 *       đọc được; câu lệnh SQL còn lọc theo tổ chức trong phiên, nên một quản trị viên nền tảng xem danh
 *       sách này cũng chỉ thấy công ty của mình.
 *     tags:
 *       - Support
 *     responses:
 *       200:
 *         description: Yêu cầu hỗ trợ của tổ chức, mới nhất trước.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PlatformSupportRequest'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Chỉ chủ sở hữu tổ chức mới xem được yêu cầu hỗ trợ.
 *       500:
 *         description: Không tải được yêu cầu hỗ trợ.
 *   post:
 *     summary: File a support request
 *     description: |
 *       Gửi một yêu cầu hỗ trợ kỹ thuật lên nền tảng. Tên công ty, người gửi và email được hàm SQL đọc từ
 *       phiên đăng nhập — người gọi chỉ nhập tiêu đề và nội dung, nên không thể gửi thay tổ chức khác.
 *     tags:
 *       - Support
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [subject, message]
 *             properties:
 *               subject: { type: string, minLength: 3, maxLength: 160 }
 *               message: { type: string, minLength: 10, maxLength: 4000 }
 *     responses:
 *       201:
 *         description: Yêu cầu đã được ghi nhận.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlatformSupportRequest'
 *       400:
 *         description: Tiêu đề hoặc nội dung không hợp lệ.
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *       403:
 *         description: Chỉ chủ sở hữu tổ chức mới gửi được yêu cầu hỗ trợ.
 *       500:
 *         description: Không gửi được yêu cầu hỗ trợ.
 */
import { NextResponse } from "next/server";

import { platformBadRequest, platformErrorResponse } from "@/app/api/_lib/platformErrorResponse";
import { parseSupportCreateBody } from "@/app/api/_lib/platformBodies";
import { requireCapability } from "@/app/api/_lib/requireCaller";
import { readJsonBody } from "@/app/api/_lib/crmRequest";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { CreateSupportRequestUseCase } from "@/lib/usecases/CreateSupportRequestUseCase";
import { ListOwnSupportRequestsUseCase } from "@/lib/usecases/ListOwnSupportRequestsUseCase";

export async function GET() {
  const caller = await requireCapability("organization:manage");

  if (!caller.ok) {
    return caller.response;
  }

  try {
    const requests = await new ListOwnSupportRequestsUseCase(
      new SupabasePlatformRepository(),
    ).execute();

    return NextResponse.json(requests);
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to load the organization support requests.",
      "Không tải được yêu cầu hỗ trợ của tổ chức.",
    );
  }
}

export async function POST(request: Request) {
  const caller = await requireCapability("organization:manage");

  if (!caller.ok) {
    return caller.response;
  }

  const raw = await readJsonBody(request);

  if (!raw.ok) {
    return platformBadRequest(raw.error);
  }

  const body = parseSupportCreateBody(raw.value);

  if (!body.ok) {
    return platformBadRequest(body.error);
  }

  try {
    const created = await new CreateSupportRequestUseCase(
      new SupabasePlatformRepository(),
    ).execute(body.value);

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return platformErrorResponse(
      error,
      "Unable to file the support request.",
      "Không gửi được yêu cầu hỗ trợ.",
    );
  }
}
