import { asc, createDbClient, eq, fsrsConceptCards, users } from "@codedefend/db";
import { CheckCircle2, ShieldCheck, Sparkles } from "lucide-react";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PrDefenseList } from "@/components/dashboard/pr-defense-list";
import {
  WeeklyFsrsWidget,
  type WeeklyFsrsCardItem,
} from "@/components/dashboard/weekly-fsrs-widget";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }

  const { db, close } = createDbClient(databaseUrl);
  let profile:
    | {
        username: string;
        planTier: string;
        trialCredits: number;
        age18ConfirmedAt: Date | null;
      }
    | undefined;

  let fsrsCards: WeeklyFsrsCardItem[] = [];
  const nowMs = Date.now();

  try {
    const rows = await db
      .select({
        username: users.username,
        planTier: users.planTier,
        trialCredits: users.trialCredits,
        age18ConfirmedAt: users.age18ConfirmedAt,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    profile = rows[0];

    if (profile?.age18ConfirmedAt) {
      const cardRows = await db
        .select({
          id: fsrsConceptCards.id,
          conceptTag: fsrsConceptCards.conceptTag,
          stability: fsrsConceptCards.stability,
          difficulty: fsrsConceptCards.difficulty,
          dueAt: fsrsConceptCards.dueAt,
          reps: fsrsConceptCards.reps,
          lapses: fsrsConceptCards.lapses,
        })
        .from(fsrsConceptCards)
        .where(eq(fsrsConceptCards.userId, user.id))
        .orderBy(asc(fsrsConceptCards.dueAt))
        .limit(12);

      fsrsCards = cardRows.map((c) => ({
        ...c,
        dueAt: c.dueAt.toISOString(),
        isDueNow: c.dueAt.getTime() <= nowMs,
      }));
    }
  } finally {
    await close();
  }

  if (!profile?.age18ConfirmedAt) {
    redirect("/onboarding");
  }

  return (
    <main className="mx-auto min-h-[calc(100vh-3.5rem)] max-w-5xl px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-6">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 text-[var(--primary)]" />
          <div>
            <h1 className="text-xl font-bold tracking-tight">CodeDefend Dashboard</h1>
            <p className="text-xs text-[var(--muted-foreground)]">
              Signed in as <span className="text-zinc-200">@{profile.username}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800/60 bg-emerald-950/40 px-3 py-1 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            18+ DPDP Verified
          </span>
          <SignOutButton />
        </div>
      </header>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
          <p className="text-xs text-[var(--muted-foreground)]">Plan Tier</p>
          <p className="mt-1 text-2xl font-semibold capitalize">{profile.planTier}</p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
          <p className="text-xs text-[var(--muted-foreground)]">Hosted Trial Credits</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-[var(--primary)]">
            <Sparkles className="h-5 w-5" />
            {profile.trialCredits}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
          <p className="text-xs text-[var(--muted-foreground)]">Privacy Mode</p>
          <p className="mt-1 text-lg font-semibold text-emerald-300">Zero Raw Code</p>
        </div>
      </section>

      <WeeklyFsrsWidget cards={fsrsCards} />

      <PrDefenseList />
    </main>
  );
}
