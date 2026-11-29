/**
 * @swagger
 * /api/holidays:
 *   get:
 *     summary: Lịch ngày lễ của tổ chức trong một năm
 *     description: |
 *       Ngày lễ là **dữ liệu của từng tổ chức** (SCRUM-114), không phải một công thức: Tết Nguyên Đán và
 *       Giỗ Tổ Hùng Vương rơi vào ngày dương lịch khác nhau mỗi năm, nên lịch được nhập/sửa thay vì tính.
 *
 *       `coefficient` là hệ số lương của ngày đó — mặc định `3` (300% theo luật) — và tiền của một ca làm
 *       trong ngày lễ được tính bằng `payroll_work_lines`, nhân thêm hệ số tăng ca của hồ sơ lương: một ca
 *       Tăng ca trong ngày lễ là ×3 × 1,5.
 *
 *       Mọi vai trò đều đọc được (RLS giới hạn theo tổ chức trong phiên); chỉ chủ sở hữu mới ghi được.
 *       `year` không truyền thì lấy năm hiện tại theo giờ Asia/Bangkok.
 *     tags:
 *       - Holidays
 *     parameters:
 *       - in: query
 *         name: year
 *         schema:
 *           type: integer
 *           minimum: 2000
 *           maximum: 2100
 *           example: 2026
 *         description: Năm cần đọc; bỏ trống thì lấy năm hiện tại (Asia/Bangkok).
 *     responses:
 *       200:
 *         description: Danh sách ngày lễ của năm, sắp xếp theo ngày.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Holiday'
 *       400:
 *         description: year không phải số nguyên, hoặc nằm ngoài 2000–2100.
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
 *       500:
 *         description: Không thể tải lịch ngày lễ (thường là chưa chạy script khởi tạo bảng).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *   post:
 *     summary: Thêm một ngày lễ vào lịch
 *     description: |
 *       Thêm một ngày vào lịch của tổ chức (SCRUM-114). Chỉ chủ sở hữu (`holiday:manage`), và RLS lặp lại
 *       quy tắc đó. Mỗi ngày chỉ có **một** dòng: một ngày đã có trong lịch trả `409`, vì `payroll_work_lines`
 *       nối theo ngày và hai dòng cho cùng một ngày sẽ nhân hệ số hai lần.
 *
 *       `note` được bỏ trống bằng cách không gửi, gửi `null` hoặc gửi chuỗi rỗng — cả ba đều nghĩa là
 *       "không có ghi chú".
 *     tags:
 *       - Holidays
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HolidayWriteRequest'
 *     responses:
 *       201:
 *         description: Ngày lễ đã được tạo.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Holiday'
 *       400:
 *         description: Một trường không hợp lệ (tên, ngày, loại hoặc hệ số); thông điệp nêu tên trường.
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
 *         description: Chỉ chủ sở hữu tổ chức mới được sửa lịch ngày lễ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Ngày đó đã có trong lịch.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không thể lưu ngày lễ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
import { NextResponse, type NextRequest } from "next/server";

import { SupabaseHolidayRepository } from "@/lib/infrastructure/repositories/SupabaseHolidayRepository";
import { CreateHolidayUseCase } from "@/lib/usecases/CreateHolidayUseCase";
import { ListHolidaysUseCase } from "@/lib/usecases/ListHolidaysUseCase";
import { requireCapability } from "@/app/api/_lib/requireCaller";
import {
  holidayBadRequest,
  holidayErrorResponse,
} from "@/app/api/holidays/_lib/holidayErrorResponse";
import {
  parseHolidayYear,
  readHolidayBody,
} from "@/app/api/holidays/_lib/holidayRequest";

export async function GET(request: NextRequest) {
  // Reading is not managing: every member may see the calendar their shifts are paid against.
  const caller = await requireCapability("holiday:view");

  if (!caller.ok) {
    return caller.response;
  }

  const year = parseHolidayYear(request.nextUrl.searchParams.get("year"));

  if (!year.ok) {
    return holidayBadRequest(year.error);
  }

  try {
    const listHolidays = new ListHolidaysUseCase(
      new SupabaseHolidayRepository(),
    );

    return NextResponse.json(await listHolidays.execute({ year: year.value }));
  } catch (error) {
    return holidayErrorResponse(
      error,
      "Failed to list holidays",
      "Không thể tải lịch ngày lễ.",
    );
  }
}

export async function POST(request: Request) {
  // Writing changes what a payslip pays, so it needs the money's capability, not the reader's.
  const caller = await requireCapability("holiday:manage");

  if (!caller.ok) {
    return caller.response;
  }

  const body = await readHolidayBody(request);

  if (!body.ok) {
    return holidayBadRequest(body.error);
  }

  try {
    const createHoliday = new CreateHolidayUseCase(
      new SupabaseHolidayRepository(),
    );
    const holiday = await createHoliday.execute({
      ...body.value,
      // Ownership comes from the session, never from the body.
      createdBy: caller.userId,
    });

    return NextResponse.json(holiday, { status: 201 });
  } catch (error) {
    return holidayErrorResponse(
      error,
      "Failed to create the holiday",
      "Không thể lưu ngày lễ.",
    );
  }
}

