"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/time";
import type { EmbeddedMatch, Post } from "@/lib/types";
import { domainOf } from "./RichText";
import { TacticsPitch } from "./TacticsPitch";
import { VoteButtons } from "./VoteButtons";

export function CommunityChip({ slug, name, color }: { slug: string; name: string; color: string }) {
  return (
    <Link href={`/c/${slug}`} className="relative z-10 flex items-center gap-1.5 font-semibold text-ink hover:text-lime">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
      c/{slug}
      <span className="sr-only">{name}</span>
    </Link>
  );
}

export function MatchChip({ match }: { match: EmbeddedMatch }) {
  const t = useTranslations("Match");
  const state = match.status === "LIVE" ? t("live", { minute: match.minute }) : match.status === "HT" ? t("halfTime") : match.status === "FT" ? t("fullTime") : t("notStarted");
  return (
    <Link
      href={`/match/${match.id}`}
      className="relative z-10 flex items-center gap-3 rounded-[14px] border border-line-2 bg-ground-2 px-4 py-3 text-sm transition-colors hover:border-lime"
    >
      <span className={`text-xs font-bold ${match.status === "LIVE" ? "text-home" : "text-muted"}`}>{state}</span>
      <span className="flex-1 truncate text-right font-semibold">{match.home}</span>
      <span className="font-display text-lg font-bold text-lime">{match.home_score}–{match.away_score}</span>
      <span className="flex-1 truncate font-semibold">{match.away}</span>
    </Link>
  );
}

/** One post in a list. The whole card links to the post; inner links sit above that link. */
export function PostCard({ post, showCommunity = true, delay = 0 }: { post: Post; showCommunity?: boolean; delay?: number }) {
  const t = useTranslations("Forum");
  const locale = useLocale();

  return (
    <article
      style={{ animationDelay: `${delay}s` }}
      className="group relative flex animate-rise gap-3 rounded-[22px] border border-line bg-surface p-4 transition duration-300 hover:border-line-2 md:p-5"
    >
      <div className="relative z-10">
        <VoteButtons score={post.score} myVote={post.my_vote} vote={(v) => api.votePost(post.id, v)} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
          {showCommunity && <CommunityChip slug={post.community} name={post.community_name} color={post.community_color} />}
          {showCommunity && <span aria-hidden="true">·</span>}
          <span>{t("by", { author: post.author })}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.created_at}>{timeAgo(post.created_at, locale)}</time>
          {post.kind !== "text" && (
            <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] font-semibold text-ink-2">{t(`kind_${post.kind}`)}</span>
          )}
        </div>

        <h3 className="font-display text-xl leading-snug font-semibold">
          <Link href={`/p/${post.id}`} className="after:absolute after:inset-0 after:rounded-[22px] group-hover:text-lime">
            {post.title}
          </Link>
        </h3>

        {post.kind === "link" && post.link_url && (
          <a
            href={post.link_url} target="_blank" rel="nofollow ugc noopener noreferrer"
            className="relative z-10 flex w-max max-w-full items-center gap-2 truncate rounded-full border border-line-2 px-3 py-1.5 text-[13px] text-lime hover:border-lime"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
            </svg>
            {domainOf(post.link_url)}
          </a>
        )}
        {post.kind === "match" && post.match && <MatchChip match={post.match} />}
        {post.kind === "tactic" && post.tactic && (
          <div className="w-[150px] overflow-hidden rounded-[14px] border border-line bg-[#10291a] px-3 pt-2">
            <TacticsPitch board={post.tactic.board} compact label={post.tactic.title} />
          </div>
        )}
        {post.body && <p className="line-clamp-3 text-[15px] leading-relaxed text-ink-2">{post.body}</p>}

        <div className="flex items-center gap-4 text-[13px] font-semibold text-muted">
          <span className="flex items-center gap-1.5">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
            </svg>
            {t("comments", { count: post.comment_count })}
          </span>
        </div>
      </div>
    </article>
  );
}
