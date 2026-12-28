import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TopNav, type NavUser } from "@/components/nav/top-nav";
import { ToastProvider } from "@/components/ui/toast";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "CodeDefend — Defend every AI PR in 60 seconds",
  description:
    "Pick a pull request, answer 3 short questions about the tricky parts, and earn a signed badge proving you understand the code.",
};

async function getCurrentNavUser(): Promise<NavUser | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const username = String(
      meta.user_name ?? meta.preferred_username ?? meta.name ?? user.email?.split("@")[0] ?? "user",
    );
    const avatarUrl = typeof meta.avatar_url === "string" ? meta.avatar_url : null;
    return { id: user.id, username, avatarUrl };
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const initialUser = await getCurrentNavUser();

  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col antialiased">
        <ToastProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--text-on-accent)]"
          >
            Skip to main content
          </a>
          <TopNav initialUser={initialUser} />
          <div id="main-content" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
