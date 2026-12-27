import { and, asc, createDbClient, eq, fsrsConceptCards, inArray } from "@codedefend/db";
import { getDueConceptCards, normalizeConceptTag, scheduleWeakConcepts } from "@codedefend/rubric";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface SaveFsrsBody {
  weakConcepts?: unknown;
  overallScore?: unknown;
}

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "DATABASE_URL is not configured" }, { status: 500 });
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const cards = await db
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
      .orderBy(asc(fsrsConceptCards.dueAt));

    const due = getDueConceptCards(cards);
    return NextResponse.json(
      {
        cards,
        dueCards: due,
        dueCount: due.length,
        totalCount: cards.length,
      },
      { status: 200 },
    );
  } finally {
    await close();
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: SaveFsrsBody;
  try {
    body = (await request.json()) as SaveFsrsBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!Array.isArray(body.weakConcepts) || body.weakConcepts.length === 0) {
    return NextResponse.json(
      { error: "weakConcepts must be a non-empty array of strings." },
      { status: 400 },
    );
  }

  if (
    typeof body.overallScore !== "number" ||
    !Number.isFinite(body.overallScore) ||
    body.overallScore < 0 ||
    body.overallScore > 100
  ) {
    return NextResponse.json(
      { error: "overallScore must be a number between 0 and 100." },
      { status: 400 },
    );
  }

  const normalizedTags = Array.from(
    new Set(
      body.weakConcepts
        .filter((t): t is string => typeof t === "string")
        .map(normalizeConceptTag)
        .filter((t) => t.length > 0),
    ),
  ).slice(0, 12);

  if (normalizedTags.length === 0) {
    return NextResponse.json({ error: "No valid concept tags provided." }, { status: 400 });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "DATABASE_URL is not configured" }, { status: 500 });
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const existingRows = await db
      .select({
        conceptTag: fsrsConceptCards.conceptTag,
        stability: fsrsConceptCards.stability,
        difficulty: fsrsConceptCards.difficulty,
        dueAt: fsrsConceptCards.dueAt,
        reps: fsrsConceptCards.reps,
        lapses: fsrsConceptCards.lapses,
      })
      .from(fsrsConceptCards)
      .where(
        and(
          eq(fsrsConceptCards.userId, user.id),
          inArray(fsrsConceptCards.conceptTag, normalizedTags),
        ),
      );

    const scheduled = scheduleWeakConcepts(normalizedTags, existingRows, body.overallScore);
    const updatedCards = [];

    for (const card of scheduled) {
      const rows = await db
        .insert(fsrsConceptCards)
        .values({
          userId: user.id,
          conceptTag: card.conceptTag,
          stability: card.stability,
          difficulty: card.difficulty,
          dueAt: card.dueAt,
          reps: card.reps,
          lapses: card.lapses,
        })
        .onConflictDoUpdate({
          target: [fsrsConceptCards.userId, fsrsConceptCards.conceptTag],
          set: {
            stability: card.stability,
            difficulty: card.difficulty,
            dueAt: card.dueAt,
            reps: card.reps,
            lapses: card.lapses,
          },
        })
        .returning({
          id: fsrsConceptCards.id,
          conceptTag: fsrsConceptCards.conceptTag,
          stability: fsrsConceptCards.stability,
          difficulty: fsrsConceptCards.difficulty,
          dueAt: fsrsConceptCards.dueAt,
          reps: fsrsConceptCards.reps,
          lapses: fsrsConceptCards.lapses,
        });

      if (rows[0]) {
        updatedCards.push({
          ...rows[0],
          intervalDays: card.intervalDays,
        });
      }
    }

    return NextResponse.json({ updatedCards, count: updatedCards.length }, { status: 200 });
  } finally {
    await close();
  }
}
