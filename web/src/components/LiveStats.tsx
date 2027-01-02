"use client";

import { useEffect, useState } from "react";
import { site } from "@/lib/site";
import type { PublicStats } from "@/lib/stats";

/**
 * Live social-proof line. Seeded with the server-rendered numbers when
 * available, then refreshed from /api/stats in the browser so a failed or
 * stale server fetch can never hide the counts (notably on mobile, where
 * this sits high in the hero). Renders nothing until real numbers exist —
 * never hardcoded.
 */
export function LiveStats({ initial }: { initial: PublicStats | null }) {
  const [stats, setStats] = useState<PublicStats | null>(initial);

  useEffect(() => {
    let cancelled = false;
    // Direct from the visitor's browser first (passes Cloudflare like any
    // real visit); same-origin proxy as fallback.
    fetch(`${site.api}/stats`, { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("stats"))))
      .catch(() =>
        fetch("/api/stats", { headers: { Accept: "application/json" } }).then((res) =>
          res.ok ? res.json() : null,
        ),
      )
      .then((data: Partial<PublicStats> | null) => {
        if (cancelled || !data) return;
        if (typeof data.users === "number" && data.users > 0 && typeof data.answers === "number") {
          setStats({ users: data.users, answers: data.answers });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!stats) return null;

  return (
    <p className="mt-5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-cyan/25 bg-panel/70 px-4 py-2 text-sm text-muted sm:justify-start">
      <span className="h-1.5 w-1.5 rounded-full bg-cyan" aria-hidden />
      <span>
        <span className="font-semibold text-text">{stats.users.toLocaleString()}</span> job seekers
        already using Ai.Intvra
      </span>
      {stats.answers > 0 && (
        <span>
          · <span className="font-semibold text-text">{stats.answers.toLocaleString()}</span> answers
          generated
        </span>
      )}
    </p>
  );
}
