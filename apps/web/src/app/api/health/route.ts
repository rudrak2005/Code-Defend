import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      service: "codedefend-web",
      timestamp: new Date().toISOString(),
    },
    { status: 200 },
  );
}
