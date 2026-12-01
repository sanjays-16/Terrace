"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { FORMATIONS } from "@/lib/formations";
import type { Tactic } from "@/lib/types";
import { TacticsPitch } from "./TacticsPitch";

export function TacticsList({ initial }: { initial: Tactic[] }) {
  const t = useTranslations("Tactics");
  const [sort, setSort] = useState<"new" | "top">("new");
  const [formation, setFormation] = useState<string>("");
  const [items, setItems] = useState(initial);
  const [first, setFirst] = useState(true);

  useEffect(() => {
    if (first) return setFirst(false);
    api.tactics({ sort, formation }).then(setItems).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, formation]);

  const pill = (active: boolean) =>
    `rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors ${active ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"}`;

  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 pt-9 pb-16 md:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl font-bold">{t("heading")}</h1>
          <p className="max-w-xl text-muted">{t("intro")}</p>
        </div>
        <Link href="/tactics/new" className="rounded-full bg-lime px-5 py-3 text-sm font-bold text-ground transition-transform hover:scale-[1.03] active:scale-95">
          + {t("newBoard")}
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("sort")} className="flex gap-2">
          <button onClick={() => setSort("new")} aria-pressed={sort === "new"} className={pill(sort === "new")}>{t("sortNew")}</button>
          <button onClick={() => setSort("top")} aria-pressed={sort === "top"} className={pill(sort === "top")}>{t("sortTop")}</button>
        </div>
        <span className="mx-1 h-6 w-px bg-line" />
        <div role="group" aria-label={t("formations")} className="flex flex-wrap gap-2">
          <button onClick={() => setFormation("")} aria-pressed={!formation} className={pill(!formation)}>{t("allFormations")}</button>
          {FORMATIONS.map((f) => (
            <button key={f} onClick={() => setFormation(f)} aria-pressed={formation === f} className={`${pill(formation === f)} font-display`}>{f}</button>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-[22px] border border-dashed border-line-2 bg-surface p-8">
          <p className="font-display text-xl font-semibold">{t("emptyTitle")}</p>
          <p className="text-muted">{t("emptyBody")}</p>
          <Link href="/tactics/new" className="rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ground">{t("newBoard")}</Link>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
          {items.map((tc, i) => <TacticCard key={tc.id} tactic={tc} delay={i * 0.05} />)}
        </div>
      )}
    </main>
  );
}

export function TacticCard({ tactic, delay = 0 }: { tactic: Tactic; delay?: number }) {
  const t = useTranslations("Tactics");
  return (
    <Link
      href={`/tactics/${tactic.id}`}
      style={{ animationDelay: `${delay}s` }}
      className="group flex animate-rise flex-col overflow-hidden rounded-[22px] border border-line bg-surface text-ink transition duration-300 hover:-translate-y-1 hover:border-lime"
    >
      <div className="relative bg-[#10291a] px-8 pt-5">
        <TacticsPitch board={tactic.board} compact label={tactic.title} />
        <span className="absolute top-3 left-3 rounded-full bg-ground/85 px-2.5 py-1 font-display text-xs font-bold text-lime">
          {tactic.formation}
          {tactic.board.show_away && tactic.board.away_formation ? ` v ${tactic.board.away_formation}` : ""}
        </span>
      </div>
      <div className="flex flex-col gap-2 p-4">
        <h3 className="font-display text-lg leading-snug font-semibold group-hover:text-lime">{tactic.title}</h3>
        {tactic.parent_title && <span className="text-xs text-muted">↳ {t("remixOf")} {tactic.parent_title}</span>}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-muted">
          <span>{t("by", { author: tactic.author })}</span>
          <span>♥ {tactic.likes}</span>
          <span>{t("commentsCount", { count: tactic.comments })}</span>
          {tactic.remixes > 0 && <span>{t("remixesCount", { count: tactic.remixes })}</span>}
        </div>
      </div>
    </Link>
  );
}
