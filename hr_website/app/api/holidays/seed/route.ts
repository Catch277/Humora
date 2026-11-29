/**
 * @swagger
 * /api/holidays/seed:
 *   post:
 *     summary: Điền lịch ngày lễ chuẩn của một năm
 *     description: |
 *       "Tạo lịch chuẩn" (SCRUM-114): điền các ngày lễ Việt Nam của một năm — Tết Dương lịch, Tết Nguyên
 *       Đán, Giỗ Tổ Hùng Vương, 30/4, 1/5 và Quốc khánh. Chỉ chủ sở hữu tổ chức.
 *
 *       Danh sách nằm trong SQL (`public.vietnam_holidays`), không nằm trong app, nên màn hình và bộ sinh
 *       lương không thể lệch nhau về ngày Tết của một năm. Ngày **đã có** trong lịch được bỏ qua — tên và hệ
 *       số mà người dùng đã sửa không bị ghi đè — nên gọi lại nhiều lần là vô hại.
 *
 *       `hasLunar` = `false` khi lịch chuẩn chưa có Tết và Giỗ Tổ của năm đó (ngày âm lịch do Chính phủ công
 *       bố từng năm): màn hình nhắc người dùng nhập tay hai dịp này thay vì im lặng bỏ sót.
 *     tags:
 *       - Holidays
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HolidaySeedRequest'
 *     responses:
 *       200:
 *         description: Số ngày đã thêm và số ngày đã có.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HolidaySeedResult'
 *       400:
 *         description: year thiếu, không phải số nguyên, hoặc ngoài 2000–2100.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Chỉ chủ sở hữu tổ chức mới được tạo lịch ngày lễ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không thể tạo lịch chuẩn (thường là chưa chạy script khởi tạo).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
import { NextResponse } from "next/server";

import { SupabaseHolidayRepository } from "@/lib/infrastructure/repositories/SupabaseHolidayRepository";
import { SeedHolidaysUseCase } from "@/lib/usecases/SeedHolidaysUseCase";
import { requireCapability } from "@/app/api/_lib/requireCaller";
import {
  holidayBadRequest,
  holidayErrorResponse,
} from "@/app/api/holidays/_lib/holidayErrorResponse";
import { parseSeedBody } from "@/app/api/holidays/_lib/holidayRequest";

export async function POST(request: Request) {
  // Seeding writes a whole year, so it is the owner's door — the RPC repeats the check with
  // `is_organization_owner()` and resolves the organization from the session.
  const caller = await requireCapability("holiday:manage");

  if (!caller.ok) {
    return caller.response;
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return holidayBadRequest("Nội dung yêu cầu phải là JSON hợp lệ.");
  }

  const body = parseSeedBody(payload);

  if (!body.ok) {
    return holidayBadRequest(body.error);
  }

  try {
    const seedHolidays = new SeedHolidaysUseCase(
      new SupabaseHolidayRepository(),
    );

    return NextResponse.json(await seedHolidays.execute(body.value));
  } catch (error) {
    return holidayErrorResponse(
      error,
      "Failed to seed the holiday calendar",
      "Không thể tạo lịch ngày lễ chuẩn.",
    );
  }
}
