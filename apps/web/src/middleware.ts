import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { resolveAuthRedirect } from "@/lib/auth/gate";

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let hasConfirmed18Plus = false;
  if (user) {
    const { data: profile } = await supabase
      .from("users")
      .select("age_18_confirmed_at")
      .eq("id", user.id)
      .maybeSingle();

    hasConfirmed18Plus = Boolean(profile?.age_18_confirmed_at);
  }

  const redirectTarget = resolveAuthRedirect({
    pathname: request.nextUrl.pathname,
    isAuthenticated: Boolean(user),
    hasConfirmed18Plus,
  });

  if (redirectTarget) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = redirectTarget;
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  matcher: ["/login", "/onboarding/:path*", "/dashboard/:path*"],
};
