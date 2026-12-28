import { asc, createDbClient, eq, fsrsConceptCards, users } from "@codedefend/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PrDefenseList } from "@/components/dashboard/pr-defense-list";
import { StartDefenseCard } from "@/components/dashboard/start-defense-card";
import {
  WeeklyFsrsWidget,
  type WeeklyFsrsCardItem,
} from "@/components/dashboard/weekly-fsrs-widget";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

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
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-5xl space-y-6 py-8 sm:py-10">
      <header className="border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">Dashboard</h1>
        <p className="cd-body mt-1 text-[var(--text-muted)]">
          Signed in as <span className="font-medium text-[var(--text)]">@{profile.username}</span>
        </p>
      </header>

      {/* Most prominent block on Dashboard */}
      <StartDefenseCard />

      <Card variant="stat" className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="cd-caption">Free credits left</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {profile.trialCredits}
          </p>
        </div>
        <p className="cd-body max-w-md text-[var(--text-muted)]">
          Each credit runs one free defense without an API key — add your own Gemini key in{" "}
          <Link href="/settings" className={cn(buttonVariants({ variant: "link" }))}>
            Settings
          </Link>{" "}
          for unlimited runs.
        </p>
      </Card>

      <PrDefenseList />

      <WeeklyFsrsWidget cards={fsrsCards} />
    </main>
  );
}
