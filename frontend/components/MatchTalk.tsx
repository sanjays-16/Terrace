"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import type { Match, Post, Tactic } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { PostCard } from "./PostCard";
import { TacticCard } from "./TacticsList";

const COMMUNITY_FOR: Record<string, string> = { PL: "premierleague", CL: "ucl", BL1: "bundesliga", PD: "laliga", SA: "seriea", FL1: "ligue1" };

/** Everything fans made about this match: lineup boards and discussion posts. */
export function MatchTalk({ match }: { match: Match }) {
  const t = useTranslations("Fixtures");
  const { loading, user } = useAuth();
  const [boards, setBoards] = useState<Tactic[] | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);

  useEffect(() => {
    if (loading) return;
    api.tactics({ match: match.id, sort: "top" }).then(setBoards).catch(() => setBoards([]));
    api.posts({ match: match.id, sort: "top", t: "all" }).then(setPosts).catch(() => setPosts([]));
  }, [match.id, loading, user?.id]);

  const community = (match.competition_code && COMMUNITY_FOR[match.competition_code]) || "tactics";

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold">{t("tacticsForMatch")}</h2>
          <Link href={{ pathname: "/tactics/new", query: { match: match.id } }} className="rounded-full bg-lime px-4 py-2 text-[13px] font-bold text-ground transition-transform hover:scale-[1.03]">
            + {t("drawLineup")}
          </Link>
        </div>
        {boards && boards.length === 0 && <p className="rounded-[18px] border border-dashed border-line-2 bg-surface p-5 text-sm text-muted">{t("noBoardsYet")}</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {boards?.map((b, i) => <TacticCard key={b.id} tactic={b} delay={i * 0.05} />)}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold">{t("postsForMatch")}</h2>
          <Link
            href={{ pathname: "/submit", query: { kind: "match", match: match.id, c: community } }}
            className="rounded-full border border-lime px-4 py-2 text-[13px] font-bold text-lime transition-colors hover:bg-lime hover:text-ground"
          >
            + {t("startDiscussion")}
          </Link>
        </div>
        {posts && posts.length === 0 && <p className="rounded-[18px] border border-dashed border-line-2 bg-surface p-5 text-sm text-muted">{t("noPostsYet")}</p>}
        <div className="flex flex-col gap-3">
          {posts?.map((p, i) => <PostCard key={p.id} post={p} delay={i * 0.04} />)}
        </div>
      </section>
    </div>
  );
}
