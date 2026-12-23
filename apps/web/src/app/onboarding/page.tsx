import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function OnboardingPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-xl flex-col items-center justify-center px-6 py-16">
      <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-xl">
        <div className="mb-4 flex items-center gap-2 text-sm font-medium text-[var(--primary)]">
          <ShieldCheck className="h-5 w-5" />
          <span>Step 1 of 1 — DPDP 18+ Consent Gate</span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight">Verify age & privacy consent</h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          Confirm the terms below to unlock your 3 free hosted trial defenses and dashboard.
        </p>

        <div className="mt-6">
          <OnboardingForm />
        </div>

        <div className="mt-5 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
