import { describe, expect, it } from "vitest";
import { isProtectedPath, resolveAuthRedirect } from "./gate";

describe("auth & DPDP 18+ consent gate", () => {
  it("identifies protected routes", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/dashboard/settings")).toBe(true);
    expect(isProtectedPath("/onboarding")).toBe(true);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/")).toBe(false);
  });

  it("redirects unauthenticated users from protected routes to /login", () => {
    expect(
      resolveAuthRedirect({
        pathname: "/dashboard",
        isAuthenticated: false,
        hasConfirmed18Plus: false,
      }),
    ).toBe("/login");

    expect(
      resolveAuthRedirect({
        pathname: "/onboarding",
        isAuthenticated: false,
        hasConfirmed18Plus: false,
      }),
    ).toBe("/login");

    expect(
      resolveAuthRedirect({
        pathname: "/login",
        isAuthenticated: false,
        hasConfirmed18Plus: false,
      }),
    ).toBeNull();
  });

  it("forces authenticated users without 18+ consent onto /onboarding", () => {
    expect(
      resolveAuthRedirect({
        pathname: "/dashboard",
        isAuthenticated: true,
        hasConfirmed18Plus: false,
      }),
    ).toBe("/onboarding");

    expect(
      resolveAuthRedirect({
        pathname: "/login",
        isAuthenticated: true,
        hasConfirmed18Plus: false,
      }),
    ).toBe("/onboarding");

    expect(
      resolveAuthRedirect({
        pathname: "/onboarding",
        isAuthenticated: true,
        hasConfirmed18Plus: false,
      }),
    ).toBeNull();
  });

  it("redirects consented users away from /login and /onboarding to /dashboard", () => {
    expect(
      resolveAuthRedirect({
        pathname: "/login",
        isAuthenticated: true,
        hasConfirmed18Plus: true,
      }),
    ).toBe("/dashboard");

    expect(
      resolveAuthRedirect({
        pathname: "/onboarding",
        isAuthenticated: true,
        hasConfirmed18Plus: true,
      }),
    ).toBe("/dashboard");

    expect(
      resolveAuthRedirect({
        pathname: "/dashboard",
        isAuthenticated: true,
        hasConfirmed18Plus: true,
      }),
    ).toBeNull();
  });
});
