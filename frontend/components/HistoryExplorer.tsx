"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { HeadToHead, HistoryLeague, Standings } from "@/lib/types";
import { HeadToHeadSummary } from "./HeadToHeadSummary";

const FORM_COLOR = { W: "bg-lime text-ground", D: "bg-[#3e5245] text-ink", L: "bg-home/80 text-ground" } as const;

export function HistoryExplorer({ leagues }: { leagues: HistoryLeague[] }) {
  const t = useTranslations("History");
  const [league, setLeague] = useState(leagues[0]?.code ?? "");
  const current = leagues.find((l) => l.code === league);
  const [season, setSeason] = useState(current?.seasons[0] ?? "");
  const [table, setTable] = useState<Standings | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const l = leagues.find((x) => x.code === league);
    if (l && !l.seasons.includes(season)) setSeason(l.seasons[0]);
  }, [league, leagues, season]);

  useEffect(() => {
    if (!league || !season) return;
    setLoading(true);
    api.historyTable(league, season).then(setTable).catch(() => setTable(null)).finally(() => setLoading(false));
  }, [league, season]);

  if (!leagues.length) {
    return (
      <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 px-5 pt-9 pb-16 md:px-10">
        <h1 className="font-display text-4xl font-bold">{t("heading")}</h1>
        <div className="flex flex-col gap-3 rounded-[22px] border border-dashed border-line-2 bg-surface p-8">
          <p className="font-display text-xl font-semibold">{t("emptyTitle")}</p>
          <p className="text-muted">{t("emptyBody")}</p>
          <code className="w-max max-w-full overflow-x-auto rounded-[10px] bg-ground-2 px-3 py-2 text-sm text-lime">
            python -m app.importers.football_data
          </code>
        </div>
      </main>
    );
  }

  const pill = (active: boolean) =>
    `rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors ${active ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"}`;

  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-8 px-5 pt-9 pb-16 md:px-10">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-4xl font-bold">{t("heading")}</h1>
        <p className="max-w-2xl text-muted">{t("intro")}</p>
      </div>

      <div className="flex flex-wrap items-start gap-8">
        {/* League table */}
        <section className="flex min-w-0 flex-[999_1_600px] flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={t("league")} className="flex flex-wrap gap-2">
              {leagues.map((l) => (
                <button key={l.code} onClick={() => setLeague(l.code)} aria-pressed={league === l.code} className={pill(league === l.code)}>
                  {l.name}
                </button>
              ))}
            </div>
            <label className="ml-auto flex items-center gap-2 text-sm text-muted">
              {t("season")}
              <select
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                className="rounded-full border border-line-2 bg-surface px-3 py-2 font-display text-sm font-semibold text-ink"
              >
                {current?.seasons.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>

          <div className={`overflow-x-auto rounded-[22px] border border-line bg-surface transition-opacity ${loading ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[620px] text-sm">
              <caption className="sr-only">{t("tableCaption", { league: current?.name ?? league, season })}</caption>
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-3 pl-5 font-semibold">#</th>
                  <th className="py-3 font-semibold">{t("team")}</th>
                  {(["P", "W", "D", "L", "GD"] as const).map((h) => (
                    <th key={h} className="py-3 text-center font-semibold" title={t(`col_${h}`)}>{t(`abbr_${h}`)}</th>
                  ))}
                  <th className="py-3 text-center font-semibold">{t("abbr_Pts")}</th>
                  <th className="py-3 pr-5 font-semibold">{t("form")}</th>
                </tr>
              </thead>
              <tbody key={`${league}-${season}`}>
                {table?.rows.map((r, i) => (
                  <tr key={r.team} style={{ animationDelay: `${i * 0.025}s` }} className="animate-rise border-t border-line">
                    <td className="py-2.5 pl-5">
                      <span className={`inline-flex h-7 w-7 items-center justify-center rounded-[8px] font-display text-[13px] font-bold ${
                        r.pos <= 4 ? "bg-lime text-ground" : r.pos > (table?.rows.length ?? 0) - 3 ? "bg-home/25 text-home-hi" : "text-ink-2"
                      }`}>
                        {r.pos}
                      </span>
                    </td>
                    <td className="py-2.5 font-semibold">{r.team}</td>
                    <td className="py-2.5 text-center text-ink-2">{r.played}</td>
                    <td className="py-2.5 text-center text-ink-2">{r.won}</td>
                    <td className="py-2.5 text-center text-ink-2">{r.drawn}</td>
                    <td className="py-2.5 text-center text-ink-2">{r.lost}</td>
                    <td className="py-2.5 text-center text-ink-2">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                    <td className="py-2.5 text-center font-display text-base font-bold">{r.points}</td>
                    <td className="py-2.5 pr-5">
                      <span className="flex gap-1">
                        {r.form.map((f, j) => (
                          <span key={j} className={`flex h-5 w-5 items-center justify-center rounded-[5px] text-[10px] font-bold ${FORM_COLOR[f]}`}>
                            {t(`form_${f}`)}
                          </span>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table && (
            <p className="text-xs text-muted">
              {t("tableNote", { ppw: table.points_per_win })}
            </p>
          )}
        </section>

        {/* Head-to-head */}
        <section className="flex min-w-0 flex-[1_1_340px] flex-col gap-4 rounded-[22px] border border-line bg-surface p-5">
          <h2 className="font-display text-xl font-semibold">{t("h2hHeading")}</h2>
          <H2HTool />
        </section>
      </div>

      <p className="text-xs text-muted">
        {t("source")}{" "}
        <a href="https://www.football-data.co.uk" target="_blank" rel="noopener noreferrer" className="text-lime hover:text-lime-hi">
          football-data.co.uk
        </a>
      </p>
    </main>
  );
}

function TeamInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const [options, setOptions] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const update = (v: string) => {
    onChange(v);
    clearTimeout(timer.current);
    if (v.trim().length < 2) return setOptions([]);
    timer.current = setTimeout(() => api.historyTeams(v).then(setOptions).catch(() => undefined), 200);
  };
  return (
    <label htmlFor={id} className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
      {label}
      <input
        id={id} list={`${id}-list`} value={value} onChange={(e) => update(e.target.value)} autoComplete="off"
        className="w-full min-w-0 rounded-[12px] border border-line-2 bg-ground-2 px-3 py-2.5 text-sm text-ink"
      />
      <datalist id={`${id}-list`}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </label>
  );
}

function H2HTool() {
  const t = useTranslations("History");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [result, setResult] = useState<HeadToHead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const compare = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResult(await api.historyH2H(a, b));
    } catch (err) {
      setResult(null);
      setError(err instanceof ApiError && err.status === 404 ? t("teamNotFound") : t("error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={compare} className="flex flex-col gap-3">
        <div className="flex gap-2">
          <TeamInput id="team-a" label={t("teamA")} value={a} onChange={setA} />
          <TeamInput id="team-b" label={t("teamB")} value={b} onChange={setB} />
        </div>
        <button disabled={busy || a.trim().length < 2 || b.trim().length < 2} className="rounded-[14px] bg-lime py-3 font-bold text-ground transition active:scale-[0.98] disabled:opacity-50">
          {t("compare")}
        </button>
      </form>
      {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
      {result && <HeadToHeadSummary key={`${result.team_a}-${result.team_b}`} h2h={result} />}
    </div>
  );
}
