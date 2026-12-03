"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import type { Community, Match, PostKind, Tactic } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { TacticsPitch } from "./TacticsPitch";

const KINDS: PostKind[] = ["text", "link", "tactic", "match"];

export function PostComposer() {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user, loading } = useAuth();

  const [communities, setCommunities] = useState<Community[]>([]);
  const [community, setCommunity] = useState(params.get("c") ?? "");
  const [kind, setKind] = useState<PostKind>((params.get("kind") as PostKind) || "text");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [tactics, setTactics] = useState<Tactic[]>([]);
  const [tacticId, setTacticId] = useState<number | null>(Number(params.get("tactic")) || null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [matchId, setMatchId] = useState<string | null>(params.get("match"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace({ pathname: "/login", query: { next: `${pathname}?${params.toString()}` } });
  }, [loading, user, router, pathname, params]);

  useEffect(() => {
    api.communities().then((cs) => {
      setCommunities(cs);
      setCommunity((cur) => cur || cs.find((c) => c.joined)?.slug || cs[0]?.slug || "");
    }).catch(() => undefined);
    api.fixtures().then((ms) => setMatches(ms.filter((m) => m.status !== "FT" && m.status !== "PST").slice(0, 40))).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (user) api.tactics({ sort: "new" }).then((all) => setTactics(all.filter((x) => x.author === user.username))).catch(() => undefined);
  }, [user]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const p = await api.createPost({
        community, kind, title: title.trim(), body: body.trim(), lang: locale,
        link_url: kind === "link" ? link.trim() : null, tactic_id: kind === "tactic" ? tacticId : null, match_id: kind === "match" ? matchId : null,
      });
      router.push(`/p/${p.id}`);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t("tooFast") : t("checkFields"));
      setBusy(false);
    }
  };

  const ready = community && title.trim().length >= 3 &&
    (kind !== "link" || /^https?:\/\/\S+$/.test(link.trim())) && (kind !== "tactic" || tacticId) && (kind !== "match" || matchId);
  const field = "rounded-[14px] border border-line-2 bg-ground-2 px-4 py-3 text-ink placeholder:text-muted focus:border-lime";

  return (
    <main className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-5 pt-9 pb-16">
      <h1 className="font-display text-3xl font-bold">{t("createPost")}</h1>
      <form onSubmit={submit} className="flex animate-rise flex-col gap-4 rounded-[22px] border border-line bg-surface p-6">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
          {t("postTo")}
          <select value={community} onChange={(e) => setCommunity(e.target.value)} className={field}>
            {communities.map((c) => <option key={c.slug} value={c.slug}>c/{c.slug} · {c.name}</option>)}
          </select>
        </label>

        <div role="tablist" aria-label={t("postType")} className="grid grid-cols-4 gap-1 rounded-[14px] bg-ground-2 p-1">
          {KINDS.map((k) => (
            <button
              key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={`rounded-[10px] py-2 text-sm font-semibold transition-colors ${kind === k ? "bg-lime text-ground" : "text-ink-2 hover:bg-raised"}`}
            >
              {t(`kind_${k}`)}
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
          {t("title")}
          <input required minLength={3} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("titlePlaceholder")} className={field} />
        </label>

        {kind === "link" && (
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            {t("linkUrl")}
            <input type="url" required value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" className={field} />
          </label>
        )}

        {kind === "tactic" && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-ink-2">{t("pickBoard")}</span>
            {tactics.length === 0 ? (
              <p className="text-sm text-muted">{t("noBoards")}</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
                {tactics.map((tc) => (
                  <button
                    key={tc.id} type="button" onClick={() => setTacticId(tc.id)} aria-pressed={tacticId === tc.id}
                    className={`flex flex-col gap-1 rounded-[14px] border p-2 text-left text-xs transition ${tacticId === tc.id ? "border-lime ring-2 ring-lime/40" : "border-line-2 hover:border-lime"}`}
                  >
                    <span className="rounded-[10px] bg-[#10291a] px-3 pt-2"><TacticsPitch board={tc.board} compact label={tc.title} /></span>
                    <span className="line-clamp-2 font-semibold">{tc.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {kind === "match" && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-ink-2">{t("pickMatch")}</span>
            {matches.length === 0 && <p className="text-sm text-muted">{t("noMatches")}</p>}
            {matches.map((m) => (
              <button
                key={m.id} type="button" onClick={() => setMatchId(m.id)} aria-pressed={matchId === m.id}
                className={`flex items-center gap-3 rounded-[14px] border px-4 py-3 text-sm transition ${matchId === m.id ? "border-lime ring-2 ring-lime/40" : "border-line-2 hover:border-lime"}`}
              >
                <span className="w-24 text-left text-xs text-muted">{m.league}</span>
                <span className="flex-1 truncate text-right font-semibold">{m.home}</span>
                <span className="font-display font-bold text-lime">{m.home_score}–{m.away_score}</span>
                <span className="flex-1 truncate text-left font-semibold">{m.away}</span>
              </button>
            ))}
          </div>
        )}

        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
          {kind === "text" ? t("body") : t("bodyOptional")}
          <textarea rows={kind === "text" ? 8 : 4} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("bodyPlaceholder")} className={`${field} resize-y`} />
        </label>

        {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
        <button disabled={busy || !ready} className="rounded-[14px] bg-lime py-3.5 font-bold text-ground transition active:scale-[0.98] disabled:opacity-50">
          {t("publish")}
        </button>
      </form>
    </main>
  );
}
