"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import type { Debate } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { TranslatableText } from "./TranslatableText";

const LEAGUES = ["All", "Premier League", "Bundesliga", "La Liga", "Serie A"];

export function DebateFeed({ initial }: { initial: Debate[] }) {
  const t = useTranslations("Home");
  const ta = useTranslations("Auth");
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [league, setLeague] = useState("All");
  const [debates, setDebates] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);

  // The server render can't see your session, so fetch again once we know who you are (shows your votes).
  useEffect(() => {
    if (loading) return;
    api.debates(league).then(setDebates).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading]);

  const pick = async (l: string) => {
    setLeague(l);
    try {
      setDebates(await api.debates(l));
    } catch {
      setDebates(initial.filter((d) => l === "All" || d.league === l));
    }
  };

  const vote = async (d: Debate, side: "a" | "b") => {
    if (!user) return router.push({ pathname: "/login", query: { next: pathname } });
    if (d.my_vote === side || busy === d.id) return;
    // Optimistic: move the bar now (switching sides moves one vote across), then take the server's numbers.
    const optimistic: Debate = {
      ...d,
      my_vote: side,
      votes_a: d.votes_a + (side === "a" ? 1 : 0) - (d.my_vote === "a" ? 1 : 0),
      votes_b: d.votes_b + (side === "b" ? 1 : 0) - (d.my_vote === "b" ? 1 : 0),
    };
    setDebates((ds) => ds.map((x) => (x.id === d.id ? optimistic : x)));
    setBusy(d.id);
    try {
      const fresh = await api.vote(d.id, side);
      setDebates((ds) => ds.map((x) => (x.id === d.id ? fresh : x)));
    } catch {
      setDebates((ds) => ds.map((x) => (x.id === d.id ? d : x))); // roll back
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl font-bold">{t("hotDebates")}</h2>
        <div role="group" aria-label={t("filterLeague")} className="flex flex-wrap gap-2">
          {LEAGUES.map((l) => (
            <button
              key={l}
              onClick={() => pick(l)}
              aria-pressed={league === l}
              className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${
                league === l ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"
              }`}
            >
              {l === "All" ? t("all") : l}
            </button>
          ))}
        </div>
      </div>

      {debates.map((d, i) => {
        const total = d.votes_a + d.votes_b || 1;
        const a = Math.round((d.votes_a / total) * 100);
        return (
          <article
            key={d.id}
            style={{ animationDelay: `${i * 0.06}s` }}
            className="flex animate-rise flex-col gap-4 rounded-[22px] border border-line bg-surface p-6 transition duration-300 hover:-translate-y-1 hover:border-lime"
          >
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-muted">
              <span className="rounded-full bg-raised px-2.5 py-1 font-semibold text-lime">{d.league}</span>
              <span>{t("by", { author: d.author })}</span>
              <span>·</span>
              <span>{t("votes", { count: d.votes_a + d.votes_b })}</span>
            </div>
            <h3 className="font-display text-2xl leading-tight font-semibold">
              <TranslatableText text={d.title} lang={d.lang} />
            </h3>
            <div className="flex flex-wrap gap-2.5">
              {(["a", "b"] as const).map((side) => (
                <button
                  key={side}
                  onClick={() => vote(d, side)}
                  aria-pressed={d.my_vote === side}
                  title={user ? undefined : ta("voteNeedsLogin")}
                  className={`flex flex-[1_1_200px] justify-between rounded-[14px] border px-4 py-3.5 text-left text-[15px] font-semibold transition active:scale-[0.98] ${
                    side === "a" ? "border-home bg-home/10" : "border-away bg-away/10"
                  } ${d.my_vote === side ? "ring-2 ring-lime" : ""}`}
                >
                  <span>{side === "a" ? d.side_a : d.side_b}</span>
                  <span className={side === "a" ? "text-home-hi" : "text-away-hi"}>{side === "a" ? a : 100 - a}%</span>
                </button>
              ))}
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-away">
              <span className="bg-home transition-[width] duration-700 ease-out" style={{ width: `${a}%` }} />
            </div>
            {d.bot_note && (
              <div className="flex items-start gap-3 rounded-[14px] border border-dashed border-line-2 bg-ground-2 p-3.5">
                <span className="rounded-lg bg-lime px-2 py-1 text-[11px] font-bold text-ground">STATBOT</span>
                <span className="text-sm leading-relaxed text-ink-2">{d.bot_note}</span>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
