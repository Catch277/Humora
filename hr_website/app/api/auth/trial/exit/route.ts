import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";
import { isTrialUser } from "@/lib/trial";

/**
 * Được gọi qua `navigator.sendBeacon("/api/auth/trial/exit")` khi người dùng thử thoát hoặc đóng trang.
 * Xóa toàn bộ thao tác chỉnh sửa của phiên dùng thử và đưa tổ chức dùng thử về lại dữ liệu mẫu ban đầu.
 */
export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user && isTrialUser(user.id, user.email)) {
      await supabase.rpc("reset_trial_sandbox");
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to clean up trial session on exit", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
