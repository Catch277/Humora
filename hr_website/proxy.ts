import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { canAccessScreen, firstAccessiblePath } from "@/lib/accessPolicy";
import {
  SESSION_SCOPE_COOKIE,
  applySessionScope,
  sessionScopeOf,
} from "@/lib/infrastructure/sessionScope";
import { isPlatformPath, isPublicPath } from "@/lib/publicPaths";
import {
  TRIAL_DEFAULT_PATH,
  isTrialAllowedPath,
  isTrialUser,
} from "@/lib/trial";

/** Screens that belong to onboarding: reachable while the account has no organization yet. */
const ONBOARDING_PATH = "/onboarding";
const CHANGE_PASSWORD_PATH = "/change-password";

/** The handler that turns a recovery token into a session; the mail is supposed to land there directly. */
const RECOVERY_PATH = "/api/auth/recovery";

/** Where a recovery link can land: GoTrue's Site URL root, or the sign-in screen it is bounced to. */
const RECOVERY_LANDING_PATHS: ReadonlySet<string> = new Set(["/", "/login"]);

/**
 * A recovery mail is meant to open `/api/auth/recovery?code=…`, but GoTrue silently falls back to the
 * project's Site URL when the `redirect_to` is not in the Redirect URLs allowlist — the link then opens
 * `/?code=…`, which this file would bounce to `/login?next=…`, leaving the one-time code in a parameter
 * the sign-in form never reads (it just shows the login page).
 *
 * Forwarding it here keeps a dashboard misconfiguration a setup problem instead of a dead link; the
 * `next` branch repairs a URL an older build already spelled that way.
 */
function recoveryTarget(request: NextRequest): string | null {
  if (request.method !== "GET") {
    return null;
  }

  const { pathname, searchParams } = request.nextUrl;
  const query = recoveryQueryOf(searchParams);

  if (query) {
    // `code` is a generic parameter name, so it is only honoured where a recovery landing can appear —
    // the Site URL root, or the sign-in screen an older build bounced it to. `token_hash` exists for
    // nothing else, so it is forwarded from any path.
    if (searchParams.has("token_hash") || RECOVERY_LANDING_PATHS.has(pathname)) {
      return `${RECOVERY_PATH}?${query}`;
    }
  }

  if (!RECOVERY_LANDING_PATHS.has(pathname)) {
    return null;
  }

  // `/?code=…` bounced to `/login?next=/?code=…` by an older build carries the token inside `next`.
  const next = searchParams.get("next");
  const unwrapped = next ? parseSearchOf(next) : null;
  const nested = unwrapped ? recoveryQueryOf(unwrapped) : null;

  return nested ? `${RECOVERY_PATH}?${nested}` : null;
}

/** The query a recovery token needs, or `null` when the URL carries no token at all. */
function recoveryQueryOf(params: URLSearchParams): string | null {
  const code = params.get("code");
  const tokenHash = params.get("token_hash");

  if (!code && !tokenHash) {
    return null;
  }

  const forwarded = new URLSearchParams();

  if (code) {
    forwarded.set("code", code);

    const flowId = params.get("sb_flow_id");

    if (flowId) {
      forwarded.set("sb_flow_id", flowId);
    }
  } else if (tokenHash) {
    forwarded.set("token_hash", tokenHash);

    // `verifyOtp` needs to know the token is a recovery one, not a sign-up confirmation.
    const type = params.get("type");

    if (type) {
      forwarded.set("type", type);
    }
  }

  return forwarded.toString();
}

/** `next` is a same-origin path; a full URL is accepted only for its query, which is all we forward. */
function parseSearchOf(value: string): URLSearchParams | null {
  try {
    return new URL(value, "http://localhost").searchParams;
  } catch {
    return null;
  }
}

type MembershipState = {
  organizationId: string | null;
  mustChangePassword: boolean;
  /**
   * `users.role`, kept raw: a database that has not run `SCRUM-59_role_model.sql` still answers the
   * pre-rename `CHU`, and `canAccessScreen` normalises it through `lib/domain/roles.ts`.
   */
  role: string | null;
};

/**
 * The onboarding gates (SCRUM-51/52) need one read of the caller's `users` row. It answers `null`
 * when that row — or the columns this script adds — is not there yet, and both gates are skipped in
 * that case: blocking every screen because a script has not been applied would be worse than the
 * behaviour before the gate existed.
 *
 * `role` joined that read with SCRUM-59, which is what lets the same query also answer "may this
 * account open this screen?".
 */
async function loadMembershipState(
  supabase: ReturnType<typeof createServerClient>,
  userId: string,
): Promise<MembershipState | null> {
  const { data, error } = await supabase
    .from("users")
    .select("organization_id, must_change_password, role")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const row = data as {
    organization_id: string | null;
    must_change_password: boolean | null;
    role: string | null;
  };

  return {
    organizationId: row.organization_id ?? null,
    mustChangePassword: row.must_change_password === true,
    role: row.role ?? null,
  };
}

/**
 * The platform gate (SCRUM-109). It is one `security definer` RPC, called **only** for a `/admin` path so a
 * normal screen load pays nothing for it, and a missing function (a database one script behind) answers
 * `false` — which sends the visitor to the dashboard instead of breaking every screen.
 */
async function loadIsPlatformAdmin(
  supabase: ReturnType<typeof createServerClient>,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_platform_admin");

  if (error) {
    if (
      error.code !== "PGRST202" &&
      error.code !== "42883" &&
      !error.message.includes("Could not find the function")
    ) {
      console.warn("Platform admin check failed in proxy:", error.message);
    }

    return false;
  }

  return data === true;
}

/**
 * Next.js 16 renamed `middleware.ts` to `proxy.ts` (same behaviour, but it defaults to the
 * Node.js runtime and rejects a `runtime` export). This performs the optimistic auth check
 * and refreshes the Supabase session cookies; the authoritative gate stays the `401` inside
 * each route handler, which runs against the request-scoped client.
 *
 * It also owns the two onboarding redirects, because it is the only place that knows both the
 * pathname and the session: an account an owner provisioned changes its password first, and an
 * account that belongs to no organization creates or joins one before seeing any data.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    // Without credentials no session can be validated; let the page or route handler
    // surface its own explicit "Missing NEXT_PUBLIC_SUPABASE_…" error instead of looping.
    return response;
  }

  // "Ghi nhớ đăng nhập" (`lib/infrastructure/sessionScope.ts`): a session-only login is re-written without
  // `maxAge`/`expires` here as well, so the refresh below cannot quietly turn it into a 400-day cookie.
  const scope = sessionScopeOf(
    request.cookies.get(SESSION_SCOPE_COOKIE)?.value,
  );

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        const scoped = applySessionScope(cookiesToSet, scope);
        scoped.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        scoped.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  // Runs before the sign-in redirect below, which is exactly what stranded the recovery code in `next`.
  // The target starts with `/api/`, so it never re-enters this matcher.
  const recovery = recoveryTarget(request);

  if (recovery) {
    return NextResponse.redirect(new URL(recovery, request.url));
  }

  // `/trial` luôn được mở kể cả khi đã có phiên trước đó, để người dùng thử quay lại luôn được reset dữ liệu mẫu.
  if (pathname === "/trial") {
    return response;
  }

  if (!user && !isPublicPath(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isPublicPath(pathname)) {
    const target = isTrialUser(user.id, user.email) ? TRIAL_DEFAULT_PATH : "/";
    return NextResponse.redirect(new URL(target, request.url));
  }

  if (user && isTrialUser(user.id, user.email)) {
    if (!isTrialAllowedPath(pathname)) {
      return NextResponse.redirect(new URL(TRIAL_DEFAULT_PATH, request.url));
    }

    return response;
  }

  if (user) {
    const state = await loadMembershipState(supabase, user.id);

    if (state) {
      if (state.mustChangePassword && pathname !== CHANGE_PASSWORD_PATH) {
        return NextResponse.redirect(new URL(CHANGE_PASSWORD_PATH, request.url));
      }

      if (
        !state.mustChangePassword &&
        !state.organizationId &&
        pathname !== ONBOARDING_PATH &&
        // A platform admin needs no tenant to read the product's inbox (SCRUM-109), so the onboarding
        // redirect must not swallow `/admin`.
        !isPlatformPath(pathname)
      ) {
        return NextResponse.redirect(new URL(ONBOARDING_PATH, request.url));
      }

      if (
        state.organizationId &&
        (pathname === ONBOARDING_PATH || pathname === CHANGE_PASSWORD_PATH)
      ) {
        // Both onboarding screens are done with; the shell is the right place now.
        return NextResponse.redirect(new URL("/", request.url));
      }

      // SCRUM-109: the platform plane is not a role's screen, so it is gated by the `platform_admins` list
      // rather than by `canAccessScreen`. A signed-in account that is not on that list reads the dashboard
      // instead of a page whose every request would answer `403`.
      if (isPlatformPath(pathname)) {
        const isPlatformAdmin = await loadIsPlatformAdmin(supabase);

        if (!isPlatformAdmin) {
          return NextResponse.redirect(new URL("/", request.url));
        }
      }

      // SCRUM-59: the same table the sidebar reads decides whether this path is the caller's at all.
      // A deep link into a screen the role may not open lands on the first screen it *can* open,
      // instead of rendering a page whose every request would answer 403. `firstAccessiblePath` can
      // never name a path that was just refused, so this cannot loop, and an unrecognised role is
      // let through exactly like the gates above when their data is unavailable.
      const fallback = firstAccessiblePath(state.role);

      if (
        state.role &&
        !canAccessScreen(state.role, pathname) &&
        fallback !== pathname
      ) {
        return NextResponse.redirect(new URL(fallback, request.url));
      }
    }
  }

  return response;
}

export const config = {
  // Everything except API routes (they answer JSON 401s themselves), Next.js assets and
  // public files, so auth redirects can never block CSS, JS or images.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
