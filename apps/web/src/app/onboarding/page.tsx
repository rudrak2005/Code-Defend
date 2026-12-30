import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export default async function OnboardingPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="cd-container flex min-h-[calc(100vh-3.5rem)] max-w-xl flex-col items-center justify-center py-12 sm:py-16">
      <Card variant="action" className="w-full">
        <p className="cd-caption">Before you start</p>
        <h1 className="cd-h1 mt-1 text-[var(--text)]">Verify age and privacy consent</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          Confirm the terms below to unlock your 10 free hosted defenses and dashboard.
        </p>

        <div className="mt-6 border-t border-[var(--border)] pt-6">
          <OnboardingForm />
        </div>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "link" }),
              "!inline-flex items-center gap-1.5 text-[var(--text-muted)] hover:text-[var(--text)]",
            )}
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Back home</span>
          </Link>
        </div>
      </Card>
    </main>
  );
}
