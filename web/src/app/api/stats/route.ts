import { NextResponse } from "next/server";
import { site } from "@/lib/site";

// Same-origin proxy for the public stats so the browser can refresh the
// hero counts without CORS, and a stale/failed server render can't hide them.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(`${site.api}/stats`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return NextResponse.json({ error: "stats unavailable" }, { status: 502 });
    const data = (await res.json()) as { users?: unknown; answers?: unknown };
    if (typeof data.users !== "number" || typeof data.answers !== "number" || data.users <= 0) {
      return NextResponse.json({ error: "stats unavailable" }, { status: 502 });
    }
    return NextResponse.json(
      { users: data.users, answers: data.answers },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
    );
  } catch {
    return NextResponse.json({ error: "stats unavailable" }, { status: 502 });
  }
}
