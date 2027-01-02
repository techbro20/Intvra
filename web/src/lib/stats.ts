import { site } from "./site";

export type PublicStats = {
  users: number;
  answers: number;
};

// Live social-proof numbers from the accounts server (GET /stats returns
// aggregate counts only). Returns null on any failure so the landing page
// hides the line instead of showing stale or invented numbers.
export async function getPublicStats(): Promise<PublicStats | null> {
  try {
    const res = await fetch(`${site.api}/stats`, {
      headers: {
        Accept: "application/json",
        // Cloudflare in front of the API challenges default server fetch agents;
        // without this the fetch intermittently fails and the hero line hides.
        "User-Agent": "Ai.Intvra web (ai.intvra.com) stats",
      },
      // 5 minutes: real numbers, refreshed often enough to feel live
      // without hitting the server on every page view.
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;

    const data = (await res.json()) as Partial<PublicStats>;
    if (typeof data.users !== "number" || typeof data.answers !== "number") return null;
    if (data.users <= 0) return null;

    return { users: data.users, answers: data.answers };
  } catch {
    return null;
  }
}
