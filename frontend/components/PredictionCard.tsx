"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import type { Match, Predictions } from "@/lib/types";
import { useAuth } from "./AuthProvider";

const PICKS = ["H", "D", "A"] as const;

/** "Who wins?" poll. Percentages show after you pick (or once predictions close at kickoff). */
export function PredictionCard({ match }: { match: Match }) {
  const t = useTranslations("Fixtures");
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [p, setP] = useState<Predictions | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading) api.predictions(match.id).then(setP).catch(() => undefined);
  }, [match.id, match.status, loading, user?.id]);

  if (!p) return null;
  const reveal = !!p.mine || !p.open;
  const count = { H: p.home, D: p.draw, A: p.away };
  const pct = (k: "H" | "D" | "A") => (p.total ? Math.round((count[k] / p.total) * 100) : 0);
  const label = { H: match.home, D: t("draw"), A: match.away };
  const color = { H: "bg-home", D: "bg-[#3e5245]", A: "bg-away" };

  const pick = async (k: "H" | "D" | "A") => {
    if (!user) return router.push({ pathname: "/login", query: { next: pathname } });
    if (!p.open || busy) return;
    setBusy(true);
    try {
      setP(await api.predict(match.id, k));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setP({ ...p, open: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex animate-rise flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-lg font-semibold">{t("predictTitle")}</h2>
        <span className="text-xs text-muted">{t("votes", { count: p.total })}</span>
      </div>
      <div className="flex flex-col gap-2">
        {PICKS.map((k) => (
          <button
            key={k}
            onClick={() => pick(k)}
            disabled={!p.open || busy}
            aria-pressed={p.mine === k}
            className={`relative overflow-hidden rounded-[12px] border px-3 py-2.5 text-left text-sm font-semibold transition active:scale-[0.99] disabled:cursor-default ${
              p.mine === k ? "border-lime" : "border-line-2 enabled:hover:border-lime"
            }`}
          >
            {reveal && (
              <span className={`absolute inset-y-0 left-0 origin-left animate-grow-x opacity-35 ${color[k]}`} style={{ width: `${pct(k)}%` }} aria-hidden="true" />
            )}
            <span className="relative flex justify-between gap-3">
              <span className="truncate">{k === "D" ? label[k] : t("teamWins", { team: label[k] })}</span>
              {reveal && <span className="font-display">{pct(k)}%</span>}
            </span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">{p.open ? (p.mine ? t("changeUntilKickoff") : user ? t("pickToSee") : t("loginToPredict")) : t("predictionsClosed")}</p>
    </section>
  );
}
