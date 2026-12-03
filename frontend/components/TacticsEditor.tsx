"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import { FORMATIONS, applyFormation, boardForEdit, boardForSave, emptyBoard } from "@/lib/formations";
import type { Board, Match } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { TacticsPitch, type Tool } from "./TacticsPitch";

const TOOLS: { id: Tool; icon: React.ReactNode }[] = [
  { id: "move", icon: <path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" /> },
  { id: "run", icon: <path d="M4 20 L18 6 M18 6 h-6 M18 6 v6" strokeDasharray="3 2.5" /> },
  { id: "pass", icon: <path d="M4 20 L18 6 M18 6 h-6 M18 6 v6" /> },
  { id: "press", icon: <path d="M4 12h12M16 12l-4-4M16 12l-4 4M20 5v14" /> },
  { id: "erase", icon: <path d="M7 21h10M5 15l9-9 5 5-9 9H7z" /> },
];

const DRAFT_KEY = "terrace:tactic-draft";

export function TacticsEditor() {
  const t = useTranslations("Tactics");
  const ta = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const { user, loading } = useAuth();
  const params = useSearchParams();
  const fromId = params.get("from");
  const matchParam = params.get("match");
  const [forMatch, setForMatch] = useState<Match | null>(null);

  const [board, setBoard] = useState<Board>(() => emptyBoard());
  const [history, setHistory] = useState<Board[]>([]);
  const [tool, setTool] = useState<Tool>("move");
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [parent, setParent] = useState<{ id: number; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const restored = useRef(false);

  // "Draw your lineup" from a match room: link the board to that match.
  useEffect(() => {
    if (!matchParam) return;
    api.match(matchParam).then((m) => {
      setForMatch(m);
      setTitle((cur) => cur || t("matchPlanTitle", { home: m.home, away: m.away }).slice(0, 140));
      setBoard((b) => ({ ...b, show_away: true }));
    }).catch(() => undefined);
  }, [matchParam, t]);

  // Coming back from the login page: restore the board drawn before logging in.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      sessionStorage.removeItem(DRAFT_KEY);
      const d = JSON.parse(raw);
      restored.current = true;
      setBoard(d.board);
      setTitle(d.title ?? "");
      setDescription(d.description ?? "");
      setParent(d.parent ?? null);
      setForMatch(d.forMatch ?? null);
    } catch {
      /* storage unavailable or old draft: start fresh */
    }
  }, []);

  // Remix: start from someone else's board.
  useEffect(() => {
    if (!fromId || restored.current) return; // a restored draft wins over the original
    api
      .tactic(fromId)
      .then((src) => {
        setBoard(boardForEdit(src.board));
        setParent({ id: src.id, title: src.title });
        setTitle(t("remixTitle", { title: src.title }).slice(0, 140));
      })
      .catch(() => undefined);
  }, [fromId, t]);

  const snapshot = useCallback(() => setHistory((h) => [...h.slice(-49), board]), [board]);
  const edit = (next: Board) => {
    snapshot();
    setBoard(next);
  };
  const undo = () => {
    if (!history.length) return;
    setBoard(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };

  const player = board.players.find((p) => p.id === selected) ?? null;
  const updatePlayer = (patch: Partial<{ label: string; num: number }>) =>
    setBoard((b) => ({ ...b, players: b.players.map((p) => (p.id === selected ? { ...p, ...patch } : p)) }));

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ board, title, description, parent, forMatch }));
      } catch {
        /* the drawing is lost if storage is blocked, but login still works */
      }
      return router.push({ pathname: "/login", query: { next: forMatch ? `/tactics/new?match=${forMatch.id}` : "/tactics/new" } });
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api.createTactic({
        title: title.trim(), description: description.trim(), lang: locale, board: boardForSave(board), parent_id: parent?.id ?? null,
        match_id: forMatch?.id ?? null,
      });
      router.push(`/tactics/${saved.id}`);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 422 ? t("invalidBoard") : t("saveFailed"));
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 pt-6 pb-16 md:px-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Link href="/tactics" className="text-sm text-lime hover:text-lime-hi">← {t("allBoards")}</Link>
          <h1 className="font-display text-3xl font-bold md:text-4xl">{t(parent ? "remixHeading" : "newHeading")}</h1>
          {forMatch && (
            <Link href={`/match/${forMatch.id}`} className="flex w-max items-center gap-2 rounded-full border border-line-2 px-3 py-1.5 text-sm hover:border-lime">
              <span className="text-muted">{t("planFor")}</span>
              <span className="font-semibold">{forMatch.home} – {forMatch.away}</span>
            </Link>
          )}
          {parent && (
            <p className="text-sm text-muted">
              {t("remixOf")}{" "}
              <Link href={`/tactics/${parent.id}`} className="font-semibold text-lime">{parent.title}</Link>
            </p>
          )}
        </div>
        <p className="max-w-md text-sm text-muted">{t("editorHint")}</p>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        {/* Pitch */}
        <section className="flex min-w-0 flex-[1_1_420px] flex-col gap-3">
          <div role="toolbar" aria-label={t("tools")} className="flex flex-wrap items-center gap-2 rounded-[18px] border border-line bg-surface p-2">
            {TOOLS.map((tl) => (
              <button
                key={tl.id}
                type="button"
                onClick={() => setTool(tl.id)}
                aria-pressed={tool === tl.id}
                className={`flex items-center gap-2 rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors ${
                  tool === tl.id ? "bg-lime text-ground" : "text-ink-2 hover:bg-raised"
                }`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {tl.icon}
                </svg>
                {t(`tool_${tl.id}`)}
              </button>
            ))}
            <span className="mx-1 h-6 w-px bg-line" />
            <button type="button" onClick={undo} disabled={!history.length} className="rounded-[12px] px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-raised disabled:opacity-40">
              ↶ {t("undo")}
            </button>
            <button type="button" onClick={() => edit({ ...board, arrows: [] })} disabled={!board.arrows.length} className="rounded-[12px] px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-raised disabled:opacity-40">
              {t("clearArrows")}
            </button>
          </div>
          <div className="mx-auto w-full max-w-[640px] animate-rise overflow-hidden rounded-[22px] border border-line">
            <TacticsPitch
              board={board}
              editable
              tool={tool}
              selectedId={selected}
              onSelect={setSelected}
              onChange={setBoard}
              onBeforeEdit={snapshot}
            />
          </div>
          <Legend />
        </section>

        {/* Controls */}
        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">{t("formations")}</h2>
            <FormationPicker label={t("yourTeam")} color="bg-home" value={board.home_formation} onPick={(f) => edit(applyFormation(board, "home", f))} />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" checked={board.show_away} onChange={(e) => edit({ ...board, show_away: e.target.checked })} className="h-4 w-4 accent-[#c8f03c]" />
              {t("showOpponent")}
            </label>
            {board.show_away && (
              <FormationPicker label={t("opponent")} color="bg-away" value={board.away_formation ?? "4-4-2"} onPick={(f) => edit(applyFormation(board, "away", f))} />
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">{t("player")}</h2>
            {player ? (
              <div className="flex gap-3">
                <label className="flex w-20 flex-col gap-1 text-xs text-muted">
                  {t("number")}
                  <input
                    type="number" min={1} max={99} value={player.num}
                    onChange={(e) => updatePlayer({ num: Math.min(99, Math.max(1, Number(e.target.value) || 1)) })}
                    className="rounded-[10px] border border-line-2 bg-ground-2 px-3 py-2 text-sm text-ink"
                  />
                </label>
                <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
                  {t("nameOrRole")}
                  <input
                    value={player.label} maxLength={20} onChange={(e) => updatePlayer({ label: e.target.value })}
                    className="rounded-[10px] border border-line-2 bg-ground-2 px-3 py-2 text-sm text-ink"
                  />
                </label>
              </div>
            ) : (
              <p className="text-sm text-muted">{t("selectHint")}</p>
            )}
          </section>

          <form onSubmit={publish} className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">{t("publish")}</h2>
            <label className="flex flex-col gap-1 text-xs text-muted">
              {t("title")}
              <input
                required minLength={3} maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("titlePlaceholder")}
                className="rounded-[12px] border border-line-2 bg-ground-2 px-3 py-2.5 text-sm text-ink placeholder:text-muted"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              {t("explain")}
              <textarea
                rows={5} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("explainPlaceholder")}
                className="resize-y rounded-[12px] border border-line-2 bg-ground-2 px-3 py-2.5 text-sm text-ink placeholder:text-muted"
              />
            </label>
            {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
            <button disabled={saving || loading} className="rounded-[14px] bg-lime py-3 font-bold text-ground transition active:scale-[0.98] disabled:opacity-60">
              {user ? t("publishButton") : ta("login")}
            </button>
            {!user && !loading && <p className="text-xs text-muted">{t("loginToPublish")}</p>}
          </form>
        </aside>
      </div>
    </main>
  );
}

function FormationPicker({ label, color, value, onPick }: { label: string; color: string; value: string; onPick: (f: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-2 text-xs font-semibold text-muted">
        <span className={`h-2.5 w-2.5 rounded-full ${color}`} /> {label}
      </span>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {FORMATIONS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => onPick(f)}
            aria-pressed={value === f}
            className={`rounded-full border px-3 py-1.5 font-display text-sm font-semibold transition-colors ${
              value === f ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"
            }`}
          >
            {f}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Legend() {
  const t = useTranslations("Tactics");
  const items = [
    { k: "run", stroke: "#c8f03c", dash: "5 4" },
    { k: "pass", stroke: "#eef3ee" },
    { k: "press", stroke: "#ff4d4d", dash: "1.5 3" },
  ];
  return (
    <div className="flex flex-wrap justify-center gap-4 text-xs text-muted">
      {items.map((i) => (
        <span key={i.k} className="flex items-center gap-2">
          <svg width="28" height="8" aria-hidden="true">
            <line x1="1" y1="4" x2="27" y2="4" stroke={i.stroke} strokeWidth="2.5" strokeDasharray={i.dash} strokeLinecap="round" />
          </svg>
          {t(`tool_${i.k}`)}
        </span>
      ))}
    </div>
  );
}
