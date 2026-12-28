import Link from "next/link";
import { GitHubLoginButton } from "@/components/auth/github-login-button";
import { StatusAlert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface LoginPageProps {
  searchParams: Promise<{ error?: string; detail?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <main className="cd-container flex min-h-[calc(100vh-3.5rem)] max-w-md flex-col items-center justify-center py-12 sm:py-16">
      <Card variant="action" className="w-full">
        <h1 className="cd-h1 text-[var(--text)]">Sign in to defend your PRs</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Sign in with GitHub to explain your pull requests in 60 seconds. Your source code and
          voice recordings are never saved on our servers.
        </p>

        {params.error ? (
          <StatusAlert tone="error" className="mt-4">
            <p className="font-medium">Authentication failed ({params.error}).</p>
            {params.detail ? <p className="mt-1">{params.detail}</p> : null}
          </StatusAlert>
        ) : null}

        <div className="mt-6">
          <GitHubLoginButton />
        </div>

        <p className="mt-6 text-center text-sm text-[var(--text-muted)]">
          Free and open source.{" "}
          <Link href="/" className={cn(buttonVariants({ variant: "link" }))}>
            Back home
          </Link>
        </p>
      </Card>
    </main>
  );
}
