import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isNavLinkActive, TOP_NAV_LINKS } from "./nav-links";

describe("TopNav links & active route matching", () => {
  it("highlights active routes accurately", () => {
    expect(isNavLinkActive("/", "/")).toBe(true);
    expect(isNavLinkActive("/dashboard", "/")).toBe(false);
    expect(isNavLinkActive("/dashboard", "/dashboard")).toBe(true);
    expect(isNavLinkActive("/dashboard/settings", "/dashboard")).toBe(true);
    expect(isNavLinkActive("/defend/abc-123", "/defend/pending")).toBe(true);
    expect(isNavLinkActive("/login", "/login")).toBe(true);
  });

  it("points every navbar link to a real App Router page", () => {
    const appDir = resolve(__dirname, "../../app");
    const routeToPageFile: Record<string, string> = {
      "/": "page.tsx",
      "/dashboard": "dashboard/page.tsx",
      "/defend/pending": "defend/[sessionId]/page.tsx",
      "/settings": "settings/page.tsx",
      "/login": "login/page.tsx",
    };

    for (const link of TOP_NAV_LINKS) {
      const relFile = routeToPageFile[link.href];
      expect(relFile, `Unmapped nav link: ${link.href}`).toBeDefined();
      if (relFile) {
        expect(existsSync(resolve(appDir, relFile)), `Missing page for ${link.href}`).toBe(true);
      }
    }
  });
});
