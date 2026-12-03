"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { kickoffLabel, pct, score } from "@/lib/format";
import type { Comment, HeadToHead, Match, MoodBucket } from "@/lib/types";
import { useSocket } from "@/lib/useSocket";
import { useAuth } from "./AuthProvider";
import { Countdown } from "./Countdown";
import { HeadToHeadSummary } from "./HeadToHeadSummary";
import { MatchTalk } from "./MatchTalk";
import { PredictionCard } from "./PredictionCard";
import { TranslatableText } from "./TranslatableText";

const STAT_ROWS = [
  ["possession", "statPossession"],
  ["xg", "statXg"],
  ["shots", "statShots"],
  ["shots_on_target", "statShotsOnTarget"],
  ["corners", "statCorners"],
] as const;

export function MatchRoom({ initialMatch, initialComments }: { initialMatch: Match; initialComments: Comment[] }) {
  const t = useTranslations("Match");
  const ta = useTranslations("Auth");
  const locale = useLocale();
  const { user, loading } = useAuth();
  const [match, setMatch] = useState(initialMatch);
  const [comments, setComments] = useState(initialComments);
  const [mood, setMood] = useState<MoodBucket[]>([]);
  const [tab, setTab] = useState<"chat" | "stats" | "talk">(initialMatch.status === "NS" ? "talk" : "chat");
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  const refreshMood = useCallback(() => {
    api.mood(match.id).then(setMood).catch(() => undefined);
  }, [match.id]);

  useEffect(() => {
    refreshMood();
  }, [refreshMood]);

  const status = useSocket(`/ws/matches/${encodeURIComponent(match.id)}`, (msg) => {
    if (msg.type === "match_update") setMatch(msg.match);
    if (msg.type === "comment") {
      setComments((cs) => (cs.some((c) => c.id === msg.comment.id) ? cs : [...cs, msg.comment].slice(-200)));
      if (!msg.comment.is_bot) refreshMood();
    }
  });

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect must not return one.
    void chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [comments.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await api.postComment(match.id, { text, lang: locale });
      setDraft("");
    } catch {
      /* the session may have expired; the form below switches to the login prompt */
    } finally {
      setSending(false);
    }
  };

  const tf = useTranslations("Fixtures");
  const upcoming = match.status === "NS" || match.status === "PST";
  const hasStats = Object.keys(match.stats ?? {}).length > 0;
  const tabs = (["chat", ...(hasStats ? ["stats"] : []), "talk"] as ("chat" | "stats" | "talk")[]);
  const stateLabel =
    match.status === "LIVE" ? t("live", { minute: match.minute }) : match.status === "HT" ? t("halfTime") : match.status === "FT" ? t("fullTime")
      : match.status === "PST" ? tf("postponed") : match.kickoff ? kickoffLabel(match.kickoff, locale) : t("notStarted");
  const goals = (side: "home" | "away") =>
    match.events.filter((e) => e.type === "goal" && e.team === side).map((e) => `${e.player ?? "?"} ${e.minute}'`).join(" · ");

  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 pt-6 pb-12 md:px-10">
      <Link href="/fixtures" className="flex w-max items-center gap-2 text-sm text-lime hover:text-lime-hi">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3 L5 8 L10 13" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        {tf("allFixtures")}
      </Link>

      <section className="flex animate-rise flex-col gap-5 rounded-[26px] border border-line bg-surface p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <span>{match.league}</span>
          <span className={`flex items-center gap-2.5 font-bold ${match.status === "LIVE" ? "text-home" : ""}`}>
            {match.status === "LIVE" && <span className="inline-block h-2.5 w-2.5 animate-pulse-live rounded-full bg-home" />}
            {stateLabel}
            {status !== "open" && <span className="font-medium text-muted">· {t(status === "connecting" ? "connecting" : "reconnecting")}</span>}
          </span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="font-display text-2xl font-bold md:text-[34px]">{match.home}</span>
            <span className="text-[13px] text-muted">{goals("home")}</span>
          </div>
          {upcoming ? (
            <div className="flex flex-col items-center gap-2 text-center">
              <span className="font-display text-3xl font-bold text-muted md:text-4xl">{tf("vs")}</span>
              {match.status === "NS" && match.kickoff && <Countdown to={match.kickoff} />}
            </div>
          ) : (
            <div key={score(match)} className="animate-rise text-center font-display text-5xl font-bold tracking-[4px] text-lime md:text-7xl" aria-live="polite">
              {score(match)}
            </div>
          )}
          <div className="flex flex-col items-end gap-1.5 text-right">
            <span className="font-display text-2xl font-bold md:text-[34px]">{match.away}</span>
            <span className="text-[13px] text-muted">{goals("away")}</span>
          </div>
        </div>
        {hasStats && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {STAT_ROWS.slice(0, 4).map(([key, label]) => {
            const v = match.stats[key];
            return (
              <div key={key} className="flex flex-col gap-1 rounded-[14px] bg-ground-2 p-3.5">
                <span className="text-xs text-muted">{t(label)}</span>
                <span className="font-display text-xl font-bold">{v ? `${fmt(key, v[0])} – ${fmt(key, v[1])}` : "–"}</span>
              </div>
            );
          })}
        </div>}
      </section>

      <div className="flex flex-wrap items-start gap-6">
        <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <div role="tablist" className="flex flex-wrap items-center gap-2">
            {tabs.map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`rounded-full border px-4.5 py-2.5 text-sm font-semibold transition-colors ${
                  tab === k ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"
                }`}
              >
                {k === "talk" ? tf("matchTalk") : t(k)}
              </button>
            ))}
            {tab === "chat" && (
              <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-ink-2">
                <input type="checkbox" checked={autoTranslate} onChange={(e) => setAutoTranslate(e.target.checked)} className="h-4 w-4 accent-[#c8f03c]" />
                {t("autoTranslate")}
              </label>
            )}
          </div>

          {tab === "chat" ? (
            <div className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
              <div className="flex max-h-[560px] flex-col gap-2 overflow-y-auto pr-1">
                {comments.length === 0 && <p className="text-muted">{t("emptyChat")}</p>}
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className={`flex animate-rise items-start gap-3 rounded-[14px] p-3 ${c.is_bot ? "border border-dashed border-lime bg-ground-2" : ""}`}
                  >
                    <span
                      className={`flex h-9 w-9 flex-none items-center justify-center rounded-[10px] text-[13px] font-bold ${
                        c.is_bot ? "bg-lime text-ground" : "bg-raised text-lime"
                      }`}
                      aria-hidden="true"
                    >
                      {c.is_bot ? "AI" : c.author.replace(/^@/, "").slice(0, 2).toUpperCase()}
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-[13px] text-muted">
                        <span className="font-semibold text-ink">{c.author}</span> · {c.match_minute}&apos;
                      </span>
                      <span className="text-[15px] leading-relaxed break-words">
                        <TranslatableText text={c.text} lang={c.lang} auto={autoTranslate} />
                      </span>
                    </div>
                  </div>
                ))}
                <div ref={chatEnd} />
              </div>
              {user ? (
              <form onSubmit={send} className="flex flex-wrap gap-2.5">
                <label htmlFor="msg" className="sr-only">{t("message")}</label>
                <input
                  id="msg"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t("messagePlaceholder")}
                  maxLength={1000}
                  className="min-w-0 flex-1 basis-56 rounded-[14px] border border-line-2 bg-ground-2 px-4 py-3 text-sm text-ink placeholder:text-muted"
                />
                <button disabled={sending || !draft.trim()} className="rounded-[14px] bg-lime px-5 py-3 text-sm font-bold text-ground transition active:scale-95 disabled:opacity-50">
                  {t("send")}
                </button>
              </form>
              ) : (
                !loading && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-dashed border-line-2 bg-ground-2 p-4">
                    <div className="flex flex-col">
                      <span className="font-semibold">{ta("joinChat")}</span>
                      <span className="text-sm text-muted">{ta("joinChatSub")}</span>
                    </div>
                    <div className="flex gap-2">
                      <Link href={{ pathname: "/login", query: { next: `/match/${match.id}` } }} className="rounded-full px-4 py-2.5 text-sm font-semibold hover:text-lime">
                        {ta("login")}
                      </Link>
                      <Link href={{ pathname: "/signup", query: { next: `/match/${match.id}` } }} className="rounded-full bg-lime px-4 py-2.5 text-sm font-bold text-ground">
                        {ta("signup")}
                      </Link>
                    </div>
                  </div>
                )
              )}
            </div>
          ) : tab === "stats" ? (
            <StatsPanel match={match} />
          ) : (
            <MatchTalk match={match} />
          )}
        </section>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <PredictionCard match={match} />
          {!upcoming && <WinProbCard match={match} />}
          {!upcoming && <MoodCard mood={mood} minute={match.minute} />}
          {!upcoming && <MomentsCard match={match} />}
          <H2HCard home={match.home} away={match.away} />
        </aside>
      </div>
    </main>
  );
}

function fmt(key: string, v: number) {
  return key === "possession" ? `${Math.round(v)}%` : key === "xg" ? v.toFixed(2) : String(Math.round(v));
}

function StatsPanel({ match }: { match: Match }) {
  const t = useTranslations("Match");
  const rows = STAT_ROWS.filter(([k]) => match.stats[k]);
  if (!rows.length) return <p className="rounded-[22px] border border-line bg-surface p-6 text-muted">{t("noStats")}</p>;
  return (
    <div className="flex flex-col gap-4 rounded-[22px] border border-line bg-surface p-6">
      {rows.map(([key, label], i) => {
        const [h, a] = match.stats[key]!;
        const w = h + a > 0 ? (h / (h + a)) * 100 : 50;
        return (
          <div key={key} className="flex animate-rise flex-col gap-1.5" style={{ animationDelay: `${i * 0.05}s` }}>
            <div className="flex justify-between text-sm">
              <span className="font-bold text-home-hi">{fmt(key, h)}</span>
              <span className="text-muted">{t(label)}</span>
              <span className="font-bold text-away-hi">{fmt(key, a)}</span>
            </div>
            <div className="flex h-2 overflow-hidden rounded bg-away">
              <span className="bg-home transition-[width] duration-700" style={{ width: `${w}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WinProbCard({ match }: { match: Match }) {
  const t = useTranslations("Match");
  const hist = match.win_prob_history;
  const W = 300, H = 120;
  const x = (m: number) => (Math.min(m, 90) / 90) * W;
  const y = (p: number) => H - p * H;
  const points = hist.map((p) => `${x(p.minute).toFixed(1)},${y(p.home).toFixed(1)}`).join(" ");
  const goals = match.events.filter((e) => e.type === "goal");
  const at = (m: number) => hist.reduce((best, p) => (Math.abs(p.minute - m) < Math.abs(best.minute - m) ? p : best), hist[0]);

  return (
    <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-lg font-semibold">{t("winProbability")}</h2>
        <span className="text-[13px] font-bold">
          <span className="text-home-hi">{pct(match.win_prob.home)}</span>
          <span className="text-muted"> · {pct(match.win_prob.draw)} · </span>
          <span className="text-away-hi">{pct(match.win_prob.away)}</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${match.home} ${pct(match.win_prob.home)}`}>
        <line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke="#2e3d33" strokeDasharray="4 4" />
        {hist.length > 1 && (
          <polyline key={hist.length < 3 ? "a" : "b"} points={points} fill="none" stroke="#ff7a45" strokeWidth="3" strokeLinejoin="round" className="animate-draw" style={{ strokeDasharray: 1200 }} />
        )}
        {hist.length > 0 &&
          goals.map((g, i) => (
            <circle key={i} cx={x(g.minute)} cy={y(at(g.minute).home)} r="4" fill={g.team === "home" ? "#c8f03c" : "#5aa9ff"} />
          ))}
      </svg>
      <span className="text-xs text-muted">{t("winProbHint")}</span>
    </section>
  );
}

function MoodCard({ mood, minute }: { mood: MoodBucket[]; minute: number }) {
  const t = useTranslations("Match");
  const visible = mood.filter((b) => b.start_minute <= Math.max(minute, 5));
  const max = Math.max(1, ...visible.map((b) => b.comments));
  const recent = visible.filter((b) => b.comments).slice(-3);
  const avg = recent.length ? recent.reduce((s, b) => s + b.sentiment, 0) / recent.length : 0;
  const label = avg > 0.2 ? t("moodPositive") : avg < -0.2 ? t("moodNegative") : t("moodNeutral");

  return (
    <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-lg font-semibold">{t("sentiment")}</h2>
        <span className={`text-[13px] font-bold ${avg > 0.2 ? "text-lime" : avg < -0.2 ? "text-away-hi" : "text-muted"}`}>{label}</span>
      </div>
      <div className="flex h-[90px] items-end gap-1" aria-hidden="true">
        {visible.map((b, i) => (
          <span
            key={b.start_minute}
            className="flex-1 origin-bottom animate-grow rounded-[3px] transition-[height] duration-500"
            style={{
              height: `${8 + (b.comments / max) * 92}%`,
              background: b.comments === 0 ? "#1f2a23" : b.sentiment > 0.2 ? "#c8f03c" : b.sentiment < -0.2 ? "#5aa9ff" : "#3e5245",
              animationDelay: `${i * 0.03}s`,
            }}
          />
        ))}
      </div>
      <div className="flex justify-between text-xs text-muted">
        <span>0&apos;</span>
        <span>{t("sentimentHint")}</span>
        <span>{minute}&apos;</span>
      </div>
    </section>
  );
}

function MomentsCard({ match }: { match: Match }) {
  const t = useTranslations("Match");
  const events = [...match.events].reverse().slice(0, 8);
  const color = { goal: "#c8f03c", yellow: "#f5c542", red: "#ff4d4d", sub: "#9aa89f", var: "#5aa9ff" } as const;
  return (
    <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
      <h2 className="font-display text-lg font-semibold">{t("keyMoments")}</h2>
      {events.length === 0 && <p className="text-sm text-muted">{t("noMoments")}</p>}
      {events.map((e, i) => (
        <div key={`${e.minute}-${i}`} className="flex animate-rise items-center gap-3 text-sm">
          <span className="w-10 font-display font-bold text-lime">{e.minute}&apos;</span>
          <span className="h-2 w-2 rounded-full" style={{ background: color[e.type] }} />
          <span>
            {t(e.type)} — {e.player ?? ""} ({e.team === "home" ? match.home : match.away})
          </span>
        </div>
      ))}
    </section>
  );
}

/** Shown only when the archive knows both clubs (real data, not the simulated teams). */
function H2HCard({ home, away }: { home: string; away: string }) {
  const t = useTranslations("History");
  const [h2h, setH2h] = useState<HeadToHead | null>(null);
  useEffect(() => {
    api.historyH2H(home, away, 3).then(setH2h).catch(() => setH2h(null));
  }, [home, away]);
  if (!h2h || h2h.played === 0) return null;
  return (
    <section className="flex animate-rise flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
      <h2 className="font-display text-lg font-semibold">{t("h2hHeading")}</h2>
      <HeadToHeadSummary h2h={h2h} compact />
      <Link href="/history" className="text-sm font-semibold text-lime hover:text-lime-hi">{t("moreHistory")} →</Link>
    </section>
  );
}
