"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { pct, score } from "@/lib/format";
import type { Match } from "@/lib/types";
import { useSocket } from "@/lib/useSocket";

/** Ticker + "Live now" cards. Updates arrive over /ws/live, no page refresh. */
export function LiveBoard({ initial }: { initial: Match[] }) {
  const t = useTranslations("Home");
  const tm = useTranslations("Match");
  const [matches, setMatches] = useState<Record<string, Match>>(() => Object.fromEntries(initial.map((m) => [m.id, m])));
  const [flash, setFlash] = useState<Record<string, number>>({});

  useSocket("/ws/live", (msg) => {
    if (msg.type !== "match_update") return;
    setMatches((prev) => {
      const old = prev[msg.match.id];
      if (old && score(old) !== score(msg.match)) setFlash((f) => ({ ...f, [msg.match.id]: Date.now() }));
      return { ...prev, [msg.match.id]: msg.match };
    });
  });

  const list = Object.values(matches).filter((m) => m.status === "LIVE" || m.status === "HT");
  const stateLabel = (m: Match) => (m.status === "HT" ? tm("halfTime") : tm("live", { minute: m.minute }));

  return (
    <>
      {list.length > 0 && (
      <div className="overflow-hidden border-b border-line bg-ground-2">
        <div className="flex w-max animate-tick gap-10 py-3 text-sm whitespace-nowrap hover:[animation-play-state:paused]">
          {[...list, ...list].map((m, i) => (
            <Link key={`${m.id}-${i}`} href={`/match/${m.id}`} className="flex items-center gap-2.5 text-ink" tabIndex={i >= list.length ? -1 : 0}>
              <span className={`text-xs font-bold ${m.status === "LIVE" ? "text-home" : "text-muted"}`}>{stateLabel(m)}</span>
              <span>{m.home}</span>
              <span className="font-display font-bold text-lime">{score(m)}</span>
              <span>{m.away}</span>
            </Link>
          ))}
        </div>
      </div>
      )}

      <section id="live" className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 px-5 pt-9 md:px-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="flex items-center gap-3 font-display text-3xl font-bold">
            <span className="inline-block h-3 w-3 animate-pulse-live rounded-full bg-home" />
            {t("liveNow")}
          </h2>
          <span className="text-sm text-muted">{t("liveHint")}</span>
        </div>
        {list.length === 0 && <p className="text-muted">{t("noLive")}</p>}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
          {list.map((m, i) => (
            <Link
              key={m.id}
              href={`/match/${m.id}`}
              style={{ animationDelay: `${i * 0.08}s` }}
              className="group flex animate-rise flex-col gap-4 rounded-[22px] border border-line bg-surface p-5 text-ink transition duration-300 hover:-translate-y-1 hover:border-lime"
            >
              <div className="flex justify-between text-[13px] text-muted">
                <span>{m.league}</span>
                <span className={`font-bold ${m.status === "LIVE" ? "text-home" : ""}`}>{stateLabel(m)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex-1 text-lg font-semibold">{m.home}</span>
                <span
                  key={flash[m.id] ?? 0}
                  className={`rounded-lg px-2 font-display text-[34px] font-bold text-lime ${flash[m.id] ? "animate-flash" : ""}`}
                >
                  {score(m)}
                </span>
                <span className="flex-1 text-right text-lg font-semibold">{m.away}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-xs text-muted">
                  <span>{t("winProbability")}</span>
                  <span>
                    {pct(m.win_prob.home)} · {pct(m.win_prob.draw)} · {pct(m.win_prob.away)}
                  </span>
                </div>
                <div className="flex h-1.5 gap-0.5 overflow-hidden rounded">
                  <span className="bg-home transition-[width] duration-700" style={{ width: pct(m.win_prob.home) }} />
                  <span className="bg-[#3a4a3f] transition-[width] duration-700" style={{ width: pct(m.win_prob.draw) }} />
                  <span className="bg-away transition-[width] duration-700" style={{ width: pct(m.win_prob.away) }} />
                </div>
              </div>
              <span className="flex h-[22px] items-end gap-[3px]" aria-hidden="true">
                {[0, 0.15, 0.3, 0.45, 0.6].map((d) => (
                  <span key={d} className="block h-[22px] w-1 origin-bottom animate-spark rounded-sm bg-lime" style={{ animationDelay: `${d}s` }} />
                ))}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
