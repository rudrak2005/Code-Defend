"use client";

import { LogOut, Menu, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { isNavLinkActive, TOP_NAV_LINKS } from "./nav-links";

export interface NavUser {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export interface TopNavProps {
  initialUser: NavUser | null;
}

function mapSupabaseUser(user: {
  id: string;
  user_metadata?: Record<string, unknown>;
  email?: string;
}): NavUser {
  const meta = user.user_metadata ?? {};
  const username = String(
    meta.user_name ?? meta.preferred_username ?? meta.name ?? user.email?.split("@")[0] ?? "user",
  );
  const avatarUrl = typeof meta.avatar_url === "string" ? meta.avatar_url : null;
  return { id: user.id, username, avatarUrl };
}

export function TopNav({ initialUser }: TopNavProps) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(initialUser);
  const [signingOut, setSigningOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  useEffect(() => {
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          setUser(mapSupabaseUser(session.user));
        } else {
          setUser(null);
        }
      });
      return () => subscription.unsubscribe();
    } catch {
      return undefined;
    }
  }, []);

  async function handleSignOut(): Promise<void> {
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      setUser(null);
      setMobileOpen(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--border)] bg-[var(--background)]">
      <div className="cd-container flex h-14 max-w-5xl items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 rounded-[8px] px-1 py-1 text-sm font-bold tracking-tight text-[var(--text)] transition-colors hover:text-[var(--accent)]"
        >
          <ShieldCheck
            className="h-5 w-5 text-[var(--accent)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>CodeDefend</span>
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-2 md:flex">
          {TOP_NAV_LINKS.map((item) => {
            const active = isNavLinkActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-[8px] px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-[var(--surface-raised)] text-[var(--accent)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]",
                )}
              >
                {item.label}
              </Link>
            );
          })}

          {user ? (
            <div className="ml-2 flex items-center gap-2 border-l border-[var(--border)] pl-3">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.username}
                  width={28}
                  height={28}
                  className="h-7 w-7 rounded-full border border-[var(--border)] object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-xs font-semibold text-[var(--text)]"
                >
                  {user.username.slice(0, 1).toUpperCase()}
                </span>
              )}
              <Button
                variant="secondary"
                size="sm"
                loading={signingOut}
                onClick={() => void handleSignOut()}
              >
                {!signingOut ? (
                  <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : null}
                <span>{signingOut ? "Signing out..." : "Sign out"}</span>
              </Button>
            </div>
          ) : (
            <Link
              href="/login"
              aria-current={isNavLinkActive(pathname, "/login") ? "page" : undefined}
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "ml-2")}
            >
              Sign in
            </Link>
          )}
        </nav>

        {/* Mobile menu trigger */}
        <Button
          variant="secondary"
          size="icon"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          title={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-menu"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          )}
        </Button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <nav
          id="mobile-nav-menu"
          aria-label="Mobile navigation"
          className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-2">
            {TOP_NAV_LINKS.map((item) => {
              const active = isNavLinkActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex min-h-[40px] items-center rounded-[8px] px-3 text-sm font-medium transition-colors",
                    active
                      ? "bg-[var(--surface-raised)] text-[var(--accent)]"
                      : "text-[var(--text)] hover:bg-[var(--surface-raised)]",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}

            <div className="mt-2 border-t border-[var(--border)] pt-4">
              {user ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.username}
                        width={28}
                        height={28}
                        className="h-7 w-7 shrink-0 rounded-full border border-[var(--border)] object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-xs font-semibold text-[var(--text)]"
                      >
                        {user.username.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate text-sm font-medium text-[var(--text)]">
                      @{user.username}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={signingOut}
                    onClick={() => void handleSignOut()}
                  >
                    {!signingOut ? (
                      <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : null}
                    <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                  </Button>
                </div>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className={cn(buttonVariants({ variant: "secondary", size: "md" }), "w-full")}
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
