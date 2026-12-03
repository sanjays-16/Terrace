"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import type { Post, PostSort, TopWindow } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { PostCard } from "./PostCard";

const PAGE = 20;

/** Sortable, paginated list of posts: one community, or your personal feed. */
export function PostFeed({ community, feed = false, initial = [] }: { community?: string; feed?: boolean; initial?: Post[] }) {
  const t = useTranslations("Forum");
  const { user, loading } = useAuth();
  const [sort, setSort] = useState<PostSort>("hot");
  const [win, setWin] = useState<TopWindow>("week");
  const [posts, setPosts] = useState<Post[]>(initial);
  const [more, setMore] = useState(initial.length >= PAGE);
  const [busy, setBusy] = useState(false);

  // Refetch when the sort changes, and once we know who's logged in (your votes, your feed).
  useEffect(() => {
    if (loading) return;
    let gone = false;
    setBusy(true);
    api.posts({ community, feed, sort, t: sort === "top" ? win : undefined, limit: PAGE })
      .then((r) => { if (!gone) { setPosts(r); setMore(r.length >= PAGE); } })
      .catch(() => undefined)
      .finally(() => !gone && setBusy(false));
    return () => { gone = true; };
  }, [community, feed, sort, win, loading, user?.id]);

  const loadMore = async () => {
    setBusy(true);
    try {
      const r = await api.posts({ community, feed, sort, t: sort === "top" ? win : undefined, offset: posts.length, limit: PAGE });
      setPosts((p) => [...p, ...r.filter((x) => !p.some((y) => y.id === x.id))]);
      setMore(r.length >= PAGE);
    } finally {
      setBusy(false);
    }
  };

  const pill = (active: boolean) =>
    `rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${active ? "border-lime bg-lime text-ground" : "border-line-2 text-ink-2 hover:border-lime"}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("sort")} className="flex gap-2">
          {(["hot", "new", "top"] as const).map((s) => (
            <button key={s} onClick={() => setSort(s)} aria-pressed={sort === s} className={pill(sort === s)}>{t(`sort_${s}`)}</button>
          ))}
        </div>
        {sort === "top" && (
          <select
            value={win} onChange={(e) => setWin(e.target.value as TopWindow)} aria-label={t("timeWindow")}
            className="rounded-full border border-line-2 bg-surface px-3 py-2 text-[13px] font-semibold text-ink"
          >
            {(["day", "week", "month", "year", "all"] as const).map((w) => <option key={w} value={w}>{t(`window_${w}`)}</option>)}
          </select>
        )}
        <Link
          href={community ? { pathname: "/submit", query: { c: community } } : "/submit"}
          className="ml-auto rounded-full bg-lime px-4 py-2 text-[13px] font-bold text-ground transition-transform hover:scale-[1.03] active:scale-95"
        >
          + {t("createPost")}
        </Link>
      </div>

      <div className={`flex flex-col gap-3 transition-opacity ${busy && !posts.length ? "opacity-50" : ""}`}>
        {posts.map((p, i) => <PostCard key={p.id} post={p} showCommunity={!community} delay={Math.min(i, 10) * 0.04} />)}
      </div>

      {!busy && posts.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-[22px] border border-dashed border-line-2 bg-surface p-8">
          <p className="font-display text-xl font-semibold">{t("emptyTitle")}</p>
          <p className="text-muted">{t(community ? "emptyCommunity" : "emptyFeed")}</p>
          <Link href={community ? { pathname: "/submit", query: { c: community } } : "/submit"} className="rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ground">
            {t("createPost")}
          </Link>
        </div>
      )}
      {more && posts.length > 0 && (
        <button onClick={loadMore} disabled={busy} className="rounded-full border border-line-2 py-3 text-sm font-semibold text-ink-2 hover:border-lime disabled:opacity-50">
          {t("loadMore")}
        </button>
      )}
    </div>
  );
}
