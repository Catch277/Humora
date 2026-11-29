/**
 * @swagger
 * /api/auth/session:
 *   get:
 *     summary: Get the signed-in user profile
 *     description: Returns the `users` profile (full name and role) of the account behind the current Supabase Auth session, so the shell can label the header without a client-side join.
 *     tags:
 *       - Authentication
 *     responses:
 *       200:
 *         description: The profile of the signed-in account.
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/User'
 *                 - type: object
 *                   properties:
 *                     is_trial:
 *                       type: boolean
 *                       description: Đang đăng nhập bằng tài khoản dùng thử mặc định.
 *                     is_platform_admin:
 *                       type: boolean
 *                       description: >
 *                         Tài khoản nằm trong danh sách quản trị nền tảng (SCRUM-109). Đây là quyền riêng của
 *                         nền tảng, không phải một vai trò của tổ chức — câu trả lời `false` khi cơ sở dữ liệu
 *                         chưa chạy script SCRUM-109.

 *       401:
 *         description: Bạn cần đăng nhập để thực hiện thao tác này.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: The account has no row in the users table.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: An unexpected server error occurred.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
import { NextResponse } from "next/server";

import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { SupabaseUserRepository } from "@/lib/infrastructure/repositories/SupabaseUserRepository";
import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";
import { isTrialUser } from "@/lib/trial";
import { GetPlatformAdminStatusUseCase } from "@/lib/usecases/GetPlatformAdminStatusUseCase";
import { GetUserUseCase } from "@/lib/usecases/GetUserUseCase";


export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Bạn cần đăng nhập để thực hiện thao tác này." },
        { status: 401 },
      );
    }

    const getUser = new GetUserUseCase(new SupabaseUserRepository());
    const profile = await getUser.execute(user.id);

    if (!profile) {
      return NextResponse.json(
        { error: "Tài khoản chưa có hồ sơ người dùng." },
        { status: 404 },
      );
    }

    // The platform plane (SCRUM-109) is orthogonal to `role`: this boolean is what shows the extra
    // "Quản trị nền tảng" section and lets `/admin` render. It answers `false` on a database that has not
    // run the script, so a project one deploy behind keeps working.
    const isPlatformAdmin = await new GetPlatformAdminStatusUseCase(
      new SupabasePlatformRepository(),
    ).execute();

    return NextResponse.json({
      ...profile,
      is_trial: isTrialUser(user.id, user.email),
      is_platform_admin: isPlatformAdmin,
    });
  } catch (error) {
    console.error("Failed to get the current session profile", error);
    return NextResponse.json(
      { error: "Không thể tải hồ sơ phiên đăng nhập." },
      { status: 500 },
    );
  }
}
