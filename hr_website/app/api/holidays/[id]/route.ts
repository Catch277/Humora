/**
 * @swagger
 * /api/holidays/{id}:
 *   patch:
 *     summary: Sửa một ngày lễ
 *     description: |
 *       Sửa ngày, tên, loại, hệ số hoặc ghi chú của một ngày trong lịch (SCRUM-114). Chỉ chủ sở hữu.
 *
 *       Sửa được **cả ngày**: dời một ngày lễ đã nhập sai là mục đích của endpoint này (xoá rồi tạo lại sẽ
 *       mất thông tin ai đã nhập). Dời vào một ngày đã có trong lịch trả `409`.
 *
 *       Tiền của phiếu lương đã tạo là ảnh chụp, nên sửa lịch không làm thay đổi phiếu đã phát hành — chỉ lần
 *       "Tạo bản nháp" sau đó mới dùng hệ số mới.
 *     tags:
 *       - Holidays
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/HolidayWriteRequest'
 *     responses:
 *       200:
 *         description: Ngày lễ sau khi sửa.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Holiday'
 *       400:
 *         description: id không phải UUID, hoặc một trường không hợp lệ.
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
 *       404:
 *         description: Không tìm thấy ngày lễ trong lịch của tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Ngày mới đã có một ngày lễ khác.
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
 *   delete:
 *     summary: Xoá một ngày lễ
 *     description: |
 *       Xoá một ngày khỏi lịch (SCRUM-114). Chỉ chủ sở hữu. Không đụng tới phiếu lương: số tiền của phiếu là
 *       ảnh chụp, nên phiếu đã tạo vẫn giữ nguyên — lần tạo bản nháp sau mới thôi áp dụng hệ số ngày lễ.
 *     tags:
 *       - Holidays
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Đã xoá; trả lại id vừa xoá.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [id]
 *               properties:
 *                 id:
 *                   type: string
 *                   format: uuid
 *       400:
 *         description: id không phải UUID.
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
 *       404:
 *         description: Không tìm thấy ngày lễ trong lịch của tổ chức.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Không thể xoá ngày lễ.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
import { NextResponse } from "next/server";

import { SupabaseHolidayRepository } from "@/lib/infrastructure/repositories/SupabaseHolidayRepository";
import { DeleteHolidayUseCase } from "@/lib/usecases/DeleteHolidayUseCase";
import { UpdateHolidayUseCase } from "@/lib/usecases/UpdateHolidayUseCase";
import { requireCapability } from "@/app/api/_lib/requireCaller";
import {
  holidayBadRequest,
  holidayErrorResponse,
} from "@/app/api/holidays/_lib/holidayErrorResponse";
import {
  UUID_PATTERN,
  readHolidayBody,
} from "@/app/api/holidays/_lib/holidayRequest";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const caller = await requireCapability("holiday:manage");

  if (!caller.ok) {
    return caller.response;
  }

  const { id } = await context.params;

  if (!UUID_PATTERN.test(id)) {
    return holidayBadRequest("id phải là UUID.");
  }

  const body = await readHolidayBody(request);

  if (!body.ok) {
    return holidayBadRequest(body.error);
  }

  try {
    const updateHoliday = new UpdateHolidayUseCase(
      new SupabaseHolidayRepository(),
    );

    return NextResponse.json(
      await updateHoliday.execute({ id, ...body.value }),
    );
  } catch (error) {
    return holidayErrorResponse(
      error,
      "Failed to update the holiday",
      "Không thể lưu ngày lễ.",
    );
  }
}

export async function DELETE(_request: Request, context: Context) {
  const caller = await requireCapability("holiday:manage");

  if (!caller.ok) {
    return caller.response;
  }

  const { id } = await context.params;

  if (!UUID_PATTERN.test(id)) {
    return holidayBadRequest("id phải là UUID.");
  }

  try {
    const deleteHoliday = new DeleteHolidayUseCase(
      new SupabaseHolidayRepository(),
    );
    await deleteHoliday.execute(id);

    return NextResponse.json({ id });
  } catch (error) {
    return holidayErrorResponse(
      error,
      "Failed to delete the holiday",
      "Không thể xoá ngày lễ.",
    );
  }
}

