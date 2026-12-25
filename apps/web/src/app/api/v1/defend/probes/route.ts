import { redactSecrets } from "@codedefend/ast-engine";
import { generateProbes, type CodeSliceForProbes } from "@codedefend/rubric";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";

interface ProbesRequestBody {
  slices?: Array<{
    filePath?: unknown;
    name?: unknown;
    startLine?: unknown;
    endLine?: unknown;
    code?: unknown;
    complexityScore?: unknown;
  }>;
  model?: unknown;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: ProbesRequestBody;
  try {
    body = (await request.json()) as ProbesRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!Array.isArray(body.slices) || body.slices.length === 0 || body.slices.length > 5) {
    return NextResponse.json(
      { error: "Between 1 and 5 AST slices are required." },
      { status: 400 },
    );
  }

  const sanitizedSlices: CodeSliceForProbes[] = [];
  let totalRedacted = 0;

  for (const raw of body.slices) {
    if (
      typeof raw.filePath !== "string" ||
      typeof raw.name !== "string" ||
      typeof raw.code !== "string" ||
      typeof raw.startLine !== "number" ||
      typeof raw.endLine !== "number" ||
      raw.startLine <= 0 ||
      raw.endLine < raw.startLine
    ) {
      return NextResponse.json({ error: "Invalid AST slice shape." }, { status: 400 });
    }

    // Defense-in-depth: redact again server-side before any outbound LLM call.
    const redaction = redactSecrets(raw.code);
    totalRedacted += redaction.redactionCount;

    sanitizedSlices.push({
      filePath: raw.filePath,
      name: raw.name,
      startLine: Math.floor(raw.startLine),
      endLine: Math.floor(raw.endLine),
      code: redaction.redactedCode,
      complexityScore: typeof raw.complexityScore === "number" ? raw.complexityScore : 0,
    });
  }

  const byokKey = request.headers.get("x-byok-key")?.trim();
  const apiKey = byokKey || process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "Provide X-BYOK-Key header or configure GEMINI_API_KEY." },
      { status: 401 },
    );
  }

  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;

  try {
    const result = await generateProbes({
      slices: sanitizedSlices,
      apiKey,
      model,
    });

    return NextResponse.json(
      {
        probes: result.payload.probes,
        curveball: result.payload.curveball,
        grounding: result.grounding,
        model: result.model,
        latencyMs: result.latencyMs,
        redactedCount: totalRedacted,
      },
      { status: 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to generate probes";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
