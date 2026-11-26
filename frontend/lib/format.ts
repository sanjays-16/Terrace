import type { Match } from "./types";

export const pct = (v: number | undefined) => `${Math.round((v ?? 0) * 100)}%`;

export const score = (m: Pick<Match, "home_score" | "away_score">) => `${m.home_score}–${m.away_score}`;

export function statusKey(m: Pick<Match, "status">): "live" | "halfTime" | "fullTime" | "notStarted" {
  return m.status === "LIVE" ? "live" : m.status === "HT" ? "halfTime" : m.status === "FT" ? "fullTime" : "notStarted";
}
