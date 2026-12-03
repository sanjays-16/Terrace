"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { kickoffTime, score } from "@/lib/format";
import type { Competition, Match } from "@/lib/types";
import { useSocket } from "@/lib/useSocket";

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string, locale: string) {
  const d = new Date(iso);
  const today = new Date();
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
    new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  const date = d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  if (Math.abs(diff) <= 1) {
    const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(diff, "day");
    return `${rel.charAt(0).toUpperCase()}${rel.slice(1)} · ${date}`;
  }
  return date;
}

export function FixtureRow({ m, showCompetition }: { m: Match; showCompetition: boolean }) {
  const t = useTranslations("Fixtures");
  const tm = useTranslations("Match");
  const locale = useLocale();
  const live = m.status === "LIVE" || m.status === "HT";
  const played = live || m.status === "FT";
  return (
    <Link
      href={`/match/${m.id}`}
      className="group grid animate-rise grid-cols-[64px_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-[14px] px-3 py-3 transition-colors hover:bg-raised md:grid-cols-[72px_minmax(0,1fr)_auto_minmax(0,1fr)_140px]"
    >
      <span className={`text-xs font-bold ${live ? "text-home" : "text-muted"}`}>
        {m.status === "LIVE" ? (
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 animate-pulse-live rounded-full bg-home" />{m.minute}&apos;</span>
        ) : m.status === "HT" ? tm("halfTime") : m.status === "FT" ? tm("fullTime") : m.status === "PST" ? t("postponed") : m.kickoff ? kickoffTime(m.kickoff, locale) : "–"}
      </span>
      <span className="truncate text-right font-semibold">{m.home}</span>
      <span className={`min-w-[56px] rounded-[8px] px-2 py-1 text-center font-display font-bold ${played ? "bg-ground-2 text-lime" : "text-muted"}`}>
        {played ? score(m) : t("vs")}
      </span>
      <span className="truncate font-semibold">{m.away}</span>
      {showCompetition && <span className="hidden truncate text-right text-xs text-muted md:block">{m.league}</span>}
    </Link>
  );
}

export function FixturesPage({ initial, competitions }: { initial: Match[]; competitions: Competition[] }) {
  const t = useTranslations("Fixtures");
  const locale = useLocale();
  const [comp, setComp] = useState("");
  const [matches, setMatches] = useState(initial);
  const [first, setFirst] = useState(true);

  useEffect(() => {
    if (first) return setFirst(false);
    api.fixtures(comp || undefined).then(setMatches).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comp]);

  useSocket("/ws/live", (msg) => {
    if (msg.type === "match_update") setMatches((ms) => ms.map((m) => (m.id === msg.match.id ? msg.match : m)));
  });

  const live = matches.filter((m) => m.status === "LIVE" || m.status === "HT");
  const days = useMemo(() => {
    const groups = new Map<string, { label: string; items: Match[] }>();
    matches.filter((m) => m.kickoff && !(m.status === "LIVE" || m.status === "HT")).forEach((m) => {
      const k = dayKey(m.kickoff!);
      if (!groups.has(k)) groups.set(k, { label: dayLabel(m.kickoff!, locale), items: [] });
      groups.get(k)!.items.push(m);
    });
    return [...groups.values()];
  }, [matches, locale]);

  const pill = (active: boolean) =>
    `rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors ${active ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"}`;

  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-col gap-6 px-5 pt-9 pb-16 md:px-10">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-4xl font-bold">{t("heading")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </div>

      <div role="group" aria-label={t("competition")} className="flex flex-wrap gap-2">
        <button onClick={() => setComp("")} aria-pressed={!comp} className={pill(!comp)}>{t("all")}</button>
        {competitions.map((c) => (
          <button key={c.code} onClick={() => setComp(c.code)} aria-pressed={comp === c.code} className={pill(comp === c.code)}>{c.name}</button>
        ))}
      </div>

      {live.length > 0 && (
        <section className="flex flex-col gap-1 rounded-[22px] border border-home/40 bg-surface p-3">
          <h2 className="flex items-center gap-2 px-3 py-2 font-display text-lg font-semibold">
            <span className="h-2.5 w-2.5 animate-pulse-live rounded-full bg-home" />{t("liveNow")}
          </h2>
          {live.map((m) => <FixtureRow key={m.id} m={m} showCompetition={!comp} />)}
        </section>
      )}

      {days.length === 0 && live.length === 0 && <p className="text-muted">{t("noFixtures")}</p>}
      {days.map((d) => (
        <section key={d.label} className="flex flex-col gap-1 rounded-[22px] border border-line bg-surface p-3">
          <h2 className="px-3 py-2 font-display text-lg font-semibold">{d.label}</h2>
          {d.items.map((m) => <FixtureRow key={m.id} m={m} showCompetition={!comp} />)}
        </section>
      ))}
    </main>
  );
}

/** Home page strip: the next few kickoffs. */
export function UpcomingStrip({ matches }: { matches: Match[] }) {
  const t = useTranslations("Fixtures");
  const locale = useLocale();
  if (!matches.length) return null;
  return (
    <section className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 px-5 pt-10 md:px-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl font-bold">{t("upcoming")}</h2>
        <Link href="/fixtures" className="text-sm font-semibold text-lime hover:text-lime-hi">{t("allFixtures")} →</Link>
      </div>
      <div className="flex snap-x gap-3 overflow-x-auto pb-2">
        {matches.map((m, i) => (
          <Link
            key={m.id}
            href={`/match/${m.id}`}
            style={{ animationDelay: `${i * 0.05}s` }}
            className="flex w-[240px] flex-none animate-rise snap-start flex-col gap-3 rounded-[20px] border border-line bg-surface p-4 transition hover:-translate-y-1 hover:border-lime"
          >
            <div className="flex justify-between text-xs text-muted">
              <span className="truncate">{m.league}</span>
              <span className="font-semibold text-ink-2">
                {m.kickoff && new Date(m.kickoff).toLocaleDateString(locale, { weekday: "short", day: "numeric" })} · {m.kickoff && kickoffTime(m.kickoff, locale)}
              </span>
            </div>
            <span className="truncate font-semibold">{m.home}</span>
            <span className="truncate font-semibold">{m.away}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
