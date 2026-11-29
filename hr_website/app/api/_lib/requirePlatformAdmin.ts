import { NextResponse } from "next/server";

import { requireCaller, type CallerContext } from "@/app/api/_lib/requireCaller";
import { SupabasePlatformRepository } from "@/lib/infrastructure/repositories/SupabasePlatformRepository";
import { GetPlatformAdminStatusUseCase } from "@/lib/usecases/GetPlatformAdminStatusUseCase";

type SignedInCaller = Extract<CallerContext, { ok: true }>;

export type PlatformCallerContext =
  | (SignedInCaller & { isPlatformAdmin: true })
  | { ok: false; response: NextResponse };

const FORBIDDEN_MESSAGE = "Khu vực quản trị nền tảng chỉ dành cho quản trị viên nền tảng.";

/**
 * The gate every `app/api/admin/**` handler starts with (SCRUM-109).
 *
 * It is `requireCaller()` plus one `is_platform_admin()` call: `401` without a session, `403` without a
 * `users` row, and `403` for an account that holds an organization role but is not on the platform admin
 * list. A role is deliberately not enough — an `OWNER` of one tenant must not reach another tenant's data,
 * which is exactly what these endpoints answer.
 *
 * Same layering as `requireCapability()`: the database repeats the rule (`is_platform_admin()` is the first
 * line of every platform function and the `using` clause of every platform policy), so a route that forgot
 * this guard still could not read another tenant's rows.
 */
export async function requirePlatformAdmin(): Promise<PlatformCallerContext> {
  const caller = await requireCaller();

  if (!caller.ok) {
    return caller;
  }

  const isPlatformAdmin = await new GetPlatformAdminStatusUseCase(
    new SupabasePlatformRepository(),
  ).execute();

  if (!isPlatformAdmin) {
    return {
      ok: false,
      response: NextResponse.json({ error: FORBIDDEN_MESSAGE }, { status: 403 }),
    };
  }

  return { ...caller, isPlatformAdmin: true };
}
