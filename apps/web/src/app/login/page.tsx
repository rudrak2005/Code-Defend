import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { GitHubLoginButton } from "@/components/auth/github-login-button";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-md flex-col items-center justify-center px-6 py-16">
      <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-2 text-sm font-medium text-[var(--primary)]">
          <ShieldCheck className="h-5 w-5" />
          <span>CodeDefend</span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight">Sign in to defend your PRs</h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          Authenticate with GitHub to verify PR understanding in 60 seconds. Zero raw source code or
          voice audio is stored on our servers.
        </p>

        {params.error ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300"
          >
            Authentication failed ({params.error}). Please try again.
          </div>
        ) : null}

        <div className="mt-6">
          <GitHubLoginButton />
        </div>

        <p className="mt-6 text-center text-xs text-[var(--muted-foreground)]">
          Includes 3 free hosted trial defenses + unlimited BYOK mode.{" "}
          <Link href="/" className="underline hover:text-zinc-200">
            Back home
          </Link>
        </p>
      </div>
    </main>
  );
}
