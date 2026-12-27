export interface NavLinkItem {
  label: string;
  href: string;
}

export const TOP_NAV_LINKS: readonly NavLinkItem[] = [
  { label: "Home", href: "/" },
  { label: "Dashboard", href: "/dashboard" },
  { label: "Defend", href: "/defend/pending" },
  { label: "Settings", href: "/settings" },
  { label: "Sign In", href: "/login" },
] as const;

export function isNavLinkActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/defend/pending") return pathname.startsWith("/defend");
  return pathname === href || pathname.startsWith(`${href}/`);
}
