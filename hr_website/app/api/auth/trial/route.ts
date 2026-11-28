import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  SESSION_SCOPE_COOKIE,
  applySessionScope,
} from "@/lib/infrastructure/sessionScope";
import {
  TRIAL_DEFAULT_PATH,
  getTrialEmail,
  getTrialPassword,
} from "@/lib/trial";

/**
 * Đăng nhập tự động vào tài khoản dùng thử mặc định (phiên tạm `session`, đóng trình duyệt sẽ tự đăng xuất)
 * đồng thời gọi `reset_trial_sandbox()` để mỗi phiên dùng thử luôn bắt đầu với bộ dữ liệu ban đầu giống hệt nhau.
 */
export async function POST() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Thiếu cấu hình Supabase." },
      { status: 500 },
    );
  }

  const cookieStore = await cookies();
  // Ép phiên dùng thử luôn là session-only cookie (không lưu 400 ngày)
  cookieStore.set(SESSION_SCOPE_COOKIE, "session", {
    path: "/",
    sameSite: "lax",
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        applySessionScope(cookiesToSet, "session").forEach(
          ({ name, value, options }) => {
            cookieStore.set(name, value, options);
          },
        );
      },
    },
  });

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: getTrialEmail(),
    password: getTrialPassword(),
  });

  if (signInError) {
    console.error("Failed to sign in trial account", signInError);
    return NextResponse.json(
      {
        error:
          "Không thể khởi tạo tài khoản dùng thử. Vui lòng kiểm tra đã chạy script TRIAL_mode.sql trên Supabase.",
      },
      { status: 500 },
    );
  }

  // Khôi phục dữ liệu mẫu về đúng trạng thái ban đầu trước khi vào trang
  const { error: resetError } = await supabase.rpc("reset_trial_sandbox");

  if (resetError) {
    console.error("Failed to reset trial sandbox", resetError);
    return NextResponse.json(
      { error: "Không thể khôi phục dữ liệu mẫu dùng thử." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    redirectTo: TRIAL_DEFAULT_PATH,
  });
}
