"use client";

import { useLocale, useTranslations } from "next-intl";
import type { HeadToHead } from "@/lib/types";

/** W/D/L split bar + totals + recent meetings. Used on /history and in match rooms. */
export function HeadToHeadSummary({ h2h, compact = false }: { h2h: HeadToHead; compact?: boolean }) {
  const t = useTranslations("History");
  const locale = useLocale();
  const total = Math.max(1, h2h.played);
  const seg = (n: number) => `${(n / total) * 100}%`;
  const fmt = (d: string) => new Date(d).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  if (h2h.played === 0) return <p className="text-sm text-muted">{t("noMeetings", { a: h2h.team_a, b: h2h.team_b })}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col">
          <span className={`font-display font-bold text-home-hi ${compact ? "text-2xl" : "text-4xl"}`}>{h2h.a_wins}</span>
          <span className="text-xs text-muted">{t("winsFor", { team: h2h.team_a })}</span>
        </div>
        <div className="flex flex-col items-center">
          <span className={`font-display font-bold text-ink-2 ${compact ? "text-2xl" : "text-4xl"}`}>{h2h.draws}</span>
          <span className="text-xs text-muted">{t("draws")}</span>
        </div>
        <div className="flex flex-col items-end">
          <span className={`font-display font-bold text-away-hi ${compact ? "text-2xl" : "text-4xl"}`}>{h2h.b_wins}</span>
          <span className="text-right text-xs text-muted">{t("winsFor", { team: h2h.team_b })}</span>
        </div>
      </div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        <span className="origin-left animate-grow-x bg-home" style={{ width: seg(h2h.a_wins) }} />
        <span className="origin-left animate-grow-x bg-[#3a4a3f]" style={{ width: seg(h2h.draws), animationDelay: ".1s" }} />
        <span className="origin-left animate-grow-x bg-away" style={{ width: seg(h2h.b_wins), animationDelay: ".2s" }} />
      </div>
      <p className="text-sm text-muted">
        {t("summary", { played: h2h.played, since: h2h.first?.slice(0, 4) ?? "", ga: h2h.a_goals, gb: h2h.b_goals })}
      </p>
      <ul className="flex flex-col gap-1.5">
        {h2h.recent.slice(0, compact ? 3 : 10).map((m, i) => {
          const aWon = (m.home === h2h.team_a && m.home_goals > m.away_goals) || (m.away === h2h.team_a && m.away_goals > m.home_goals);
          const draw = m.home_goals === m.away_goals;
          return (
            <li
              key={`${m.date}-${m.home}`}
              style={{ animationDelay: `${i * 0.04}s` }}
              className="flex animate-rise flex-col gap-0.5 rounded-[12px] bg-ground-2 px-3 py-2 text-sm"
            >
              {!compact && <span className="text-[11px] text-muted">{fmt(m.date)} · {m.season}</span>}
              <span className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
                <span className={`h-2 w-2 rounded-full ${draw ? "bg-[#6b7d71]" : aWon ? "bg-home" : "bg-away"}`} aria-hidden="true" />
                <span className="truncate text-right">{m.home}</span>
                <span className="font-display font-bold text-lime">{m.home_goals}–{m.away_goals}</span>
                <span className="truncate">{m.away}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
