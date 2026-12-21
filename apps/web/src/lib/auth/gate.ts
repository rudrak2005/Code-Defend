export interface AuthGateInput {
  pathname: string;
  isAuthenticated: boolean;
  hasConfirmed18Plus: boolean;
}

const PROTECTED_PREFIXES = ["/dashboard", "/onboarding"];

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Pure redirect decision for Next.js middleware.
 * Returns target pathname to redirect to, or null if request may proceed.
 */
export function resolveAuthRedirect(input: AuthGateInput): string | null {
  const { pathname, isAuthenticated, hasConfirmed18Plus } = input;

  if (!isAuthenticated) {
    if (isProtectedPath(pathname)) {
      return "/login";
    }
    return null;
  }

  if (!hasConfirmed18Plus) {
    if (pathname !== "/onboarding") {
      if (pathname === "/login" || isProtectedPath(pathname)) {
        return "/onboarding";
      }
    }
    return null;
  }

  if (pathname === "/login" || pathname === "/onboarding") {
    return "/dashboard";
  }

  return null;
}
