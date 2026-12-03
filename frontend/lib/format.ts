import type { Match } from "./types";

export const pct = (v: number | undefined) => `${Math.round((v ?? 0) * 100)}%`;

export const score = (m: Pick<Match, "home_score" | "away_score">) => `${m.home_score}–${m.away_score}`;

export function statusKey(m: Pick<Match, "status">): "live" | "halfTime" | "fullTime" | "notStarted" | "postponed" {
  return m.status === "LIVE" ? "live" : m.status === "HT" ? "halfTime" : m.status === "FT" ? "fullTime" : m.status === "PST" ? "postponed" : "notStarted";
}

/** "Sat 6 Dec, 15:30" in the reader's language and time zone. */
export const kickoffLabel = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const kickoffTime = (iso: string, locale: string) =>
  new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });