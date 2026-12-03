"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import type { Tactic, TacticComment } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { Legend } from "./TacticsEditor";
import { TacticCard } from "./TacticsList";
import { TacticsPitch } from "./TacticsPitch";
import { TranslatableText } from "./TranslatableText";

export function TacticDetail({ initial, initialComments }: { initial: Tactic; initialComments: TacticComment[] }) {
  const t = useTranslations("Tactics");
  const ta = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [tactic, setTactic] = useState(initial);
  const [comments, setComments] = useState(initialComments);
  const [remixes, setRemixes] = useState<Tactic[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  // Server render can't see the session: refresh to learn whether *you* liked it.
  useEffect(() => {
    if (!loading) api.tactic(initial.id).then(setTactic).catch(() => undefined);
  }, [loading, user?.id, initial.id]);
  useEffect(() => {
    api.tacticRemixes(initial.id).then(setRemixes).catch(() => undefined);
  }, [initial.id]);

  const needLogin = () => router.push({ pathname: "/login", query: { next: pathname } });

  const like = async () => {
    if (!user) return needLogin();
    setTactic((x) => ({ ...x, liked: !x.liked, likes: x.likes + (x.liked ? -1 : 1) }));
    try {
      setTactic(await api.likeTactic(tactic.id));
    } catch {
      setTactic(tactic);
    }
  };

  const remove = async () => {
    if (!confirmDelete()) return;
    await api.deleteTactic(tactic.id).catch(() => undefined);
    router.push("/tactics");
  };
  const [askDelete, setAskDelete] = useState(false);
  const confirmDelete = () => {
    if (askDelete) return true;
    setAskDelete(true);
    return false;
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const c = await api.addTacticComment(tactic.id, text, locale);
      setComments((cs) => [...cs, c]);
      setDraft("");
    } finally {
      setSending(false);
    }
  };

  const mine = user?.username === tactic.author;
  const date = new Date(tactic.created_at).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 pt-6 pb-16 md:px-10">
      <Link href="/tactics" className="w-max text-sm text-lime hover:text-lime-hi">← {t("allBoards")}</Link>

      <div className="flex flex-wrap items-start gap-8">
        <section className="flex min-w-0 flex-[1_1_420px] flex-col gap-3">
          <div className="mx-auto w-full max-w-[600px] animate-rise overflow-hidden rounded-[22px] border border-line">
            <TacticsPitch board={tactic.board} animateArrows label={tactic.title} />
          </div>
          <Legend />
        </section>

        <aside className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <span className="rounded-full bg-raised px-2.5 py-1 font-display font-bold text-lime">
                {tactic.formation}
                {tactic.board.show_away && tactic.board.away_formation ? ` v ${tactic.board.away_formation}` : ""}
              </span>
              <span>{t("by", { author: tactic.author })}</span>
              <span>· {date}</span>
            </div>
            <h1 className="font-display text-3xl leading-tight font-bold md:text-4xl">
              <TranslatableText text={tactic.title} lang={tactic.lang} />
            </h1>
            {tactic.match_id && (
              <Link href={`/match/${tactic.match_id}`} className="w-max rounded-full border border-line-2 px-3 py-1.5 text-sm text-ink-2 hover:border-lime">
                ⚽ {t("forThisMatch")}
              </Link>
            )}
            {tactic.parent_id && tactic.parent_title && (
              <p className="text-sm text-muted">
                ↳ {t("remixOf")} <Link href={`/tactics/${tactic.parent_id}`} className="font-semibold text-lime">{tactic.parent_title}</Link>
              </p>
            )}
            {tactic.description && (
              <div className="text-[15px] leading-relaxed whitespace-pre-line text-ink-2">
                <TranslatableText text={tactic.description} lang={tactic.lang} />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={like}
              aria-pressed={tactic.liked}
              className={`flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition active:scale-95 ${
                tactic.liked ? "border-home bg-home/15 text-home-hi" : "border-line-2 hover:border-home"
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill={tactic.liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 21s-7.5-4.6-9.5-9.1C1 8.5 3.3 5 6.8 5c2 0 3.5 1.1 4.2 2.4h2C13.7 6.1 15.2 5 17.2 5 20.7 5 23 8.5 21.5 11.9 19.5 16.4 12 21 12 21z" />
              </svg>
              {tactic.likes}
            </button>
            <Link href={{ pathname: "/tactics/new", query: { from: String(tactic.id) } }} className="rounded-full bg-lime px-4 py-2.5 text-sm font-bold text-ground transition-transform hover:scale-[1.03] active:scale-95">
              ⑂ {t("remix")}
            </Link>
            {mine && (
              <button onClick={remove} className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors ${askDelete ? "border-home bg-home text-ground" : "border-line-2 text-muted hover:border-home hover:text-home-hi"}`}>
                {askDelete ? t("confirmDelete") : t("delete")}
              </button>
            )}
          </div>

          <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">{t("discussion", { count: comments.length })}</h2>
            {comments.length === 0 && <p className="text-sm text-muted">{t("noComments")}</p>}
            <div className="flex max-h-[460px] flex-col gap-2 overflow-y-auto">
              {comments.map((c) => (
                <div key={c.id} className="flex animate-rise items-start gap-3 rounded-[14px] p-2">
                  <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[10px] bg-raised text-xs font-bold text-lime" aria-hidden="true">
                    {c.author.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[13px] font-semibold">{c.author}</span>
                    <span className="text-[15px] leading-relaxed break-words">
                      <TranslatableText text={c.text} lang={c.lang} />
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {user ? (
              <form onSubmit={send} className="flex gap-2">
                <label htmlFor="tactic-comment" className="sr-only">{t("commentLabel")}</label>
                <input
                  id="tactic-comment" value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} placeholder={t("commentPlaceholder")}
                  className="min-w-0 flex-1 rounded-[14px] border border-line-2 bg-ground-2 px-4 py-3 text-sm text-ink placeholder:text-muted"
                />
                <button disabled={sending || !draft.trim()} className="rounded-[14px] bg-lime px-4 py-3 text-sm font-bold text-ground disabled:opacity-50">
                  {t("post")}
                </button>
              </form>
            ) : (
              !loading && (
                <button onClick={needLogin} className="rounded-[14px] border border-dashed border-line-2 bg-ground-2 p-3 text-sm font-semibold text-ink-2 hover:border-lime">
                  {ta("joinChat")}
                </button>
              )
            )}
          </section>
        </aside>
      </div>

      {remixes.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-bold">{t("remixesHeading", { count: remixes.length })}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5">
            {remixes.map((r, i) => <TacticCard key={r.id} tactic={r} delay={i * 0.05} />)}
          </div>
        </section>
      )}
    </main>
  );
}
