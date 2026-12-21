import { NextResponse, type NextRequest } from "next/server";
import { fetchPullRequestDiff } from "@/lib/github/diff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const VALID_GH_SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Streams a filtered PR diff directly to the browser using the user's GitHub OAuth token
 * (when available for private repos) with ETag caching. Zero raw code DB persistence.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const owner = searchParams.get("owner")?.trim() ?? "";
  const repo = searchParams.get("repo")?.trim() ?? "";
  const prRaw = searchParams.get("pr")?.trim() ?? "";
  const prNumber = Number(prRaw);

  if (
    !owner ||
    !repo ||
    !VALID_GH_SEGMENT.test(owner) ||
    !VALID_GH_SEGMENT.test(repo) ||
    !Number.isInteger(prNumber) ||
    prNumber <= 0
  ) {
    return NextResponse.json(
      { error: "Valid owner, repo, and positive integer pr query params are required" },
      { status: 400 },
    );
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const githubToken = session?.provider_token ?? null;
  const clientEtag = request.headers.get("if-none-match");

  try {
    const result = await fetchPullRequestDiff({
      owner,
      repo,
      prNumber,
      githubToken,
      clientEtag,
    });

    const responseHeaders = new Headers({
      "Cache-Control": "private, max-age=60",
    });
    if (result.etag) {
      responseHeaders.set("ETag", result.etag);
    }

    return NextResponse.json(
      {
        owner,
        repo,
        prNumber,
        diff: result.filteredDiff,
        keptFiles: result.keptFiles,
        skippedFiles: result.skippedFiles,
        cached: result.cached,
        fallbackUsed: result.fallbackUsed,
        stats: {
          bytesBefore: result.totalBytesBefore,
          bytesAfter: result.totalBytesAfter,
          keptCount: result.keptFiles.length,
          skippedCount: result.skippedFiles.length,
        },
      },
      { status: 200, headers: responseHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch PR diff";
    const status = message.includes("(404)") ? 404 : message.includes("(403)") ? 403 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
