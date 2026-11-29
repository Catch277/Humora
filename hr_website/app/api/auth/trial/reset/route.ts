import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/infrastructure/supabaseClient";
import { isTrialUser } from "@/lib/trial";

/** Cho phép người dùng thử khôi phục lại dữ liệu mẫu ban đầu bất cứ lúc nào ngay trong phiên. */
export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isTrialUser(user.id, user.email)) {
      return NextResponse.json(
        { error: "Chỉ áp dụng cho tài khoản dùng thử." },
        { status: 403 },
      );
    }

    const { error } = await supabase.rpc("reset_trial_sandbox");

    if (error) {
      console.error("Failed to reset trial sandbox", error);
      return NextResponse.json(
        { error: "Không thể khôi phục dữ liệu mẫu." },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Unexpected error resetting trial sandbox", error);
    return NextResponse.json(
      { error: "Không thể khôi phục dữ liệu mẫu." },
      { status: 500 },
    );
  }
}
