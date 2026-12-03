"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/time";
import type { Post, PostComment } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { CommunityChip, MatchChip } from "./PostCard";
import { domainOf, RichText } from "./RichText";
import { Legend } from "./TacticsEditor";
import { TacticsPitch } from "./TacticsPitch";
import { TranslatableText } from "./TranslatableText";
import { VoteButtons } from "./VoteButtons";

const MAX_INDENT = 6;

export function PostView({ initial, initialComments }: { initial: Post; initialComments: PostComment[] }) {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [post, setPost] = useState(initial);
  const [comments, setComments] = useState(initialComments);
  const [sort, setSort] = useState<"top" | "new" | "old">("top");
  const [editing, setEditing] = useState(false);
  const [draftBody, setDraftBody] = useState(initial.body);
  const [askDelete, setAskDelete] = useState(false);

  useEffect(() => {
    if (!loading) api.post(initial.id).then(setPost).catch(() => undefined); // your vote
  }, [loading, user?.id, initial.id]);
  useEffect(() => {
    if (!loading) api.postComments(initial.id, sort).then(setComments).catch(() => undefined);
  }, [loading, user?.id, initial.id, sort]);

  const children = useMemo(() => {
    const map = new Map<number | null, PostComment[]>();
    comments.forEach((c) => map.set(c.parent_id, [...(map.get(c.parent_id) ?? []), c]));
    return map;
  }, [comments]);

  const added = (c: PostComment) => {
    setComments((cs) => [...cs, c]);
    setPost((p) => ({ ...p, comment_count: p.comment_count + 1 }));
  };
  const replaced = (c: PostComment) => setComments((cs) => cs.map((x) => (x.id === c.id ? c : x)));

  const mine = !!user && user.username === post.author && !post.deleted;

  return (
    <main className="mx-auto flex w-full max-w-[900px] flex-col gap-6 px-5 pt-6 pb-16 md:px-10">
      <Link href={`/c/${post.community}`} className="w-max text-sm text-lime hover:text-lime-hi">← c/{post.community}</Link>

      <article className="flex animate-rise gap-4 rounded-[22px] border border-line bg-surface p-5 md:p-7">
        <VoteButtons score={post.score} myVote={post.my_vote} vote={(v) => api.votePost(post.id, v)} />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            <CommunityChip slug={post.community} name={post.community_name} color={post.community_color} />
            <span aria-hidden="true">·</span>
            <span>{t("by", { author: post.author })}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={post.created_at}>{timeAgo(post.created_at, locale)}</time>
            {post.edited_at && <span>· {t("edited")}</span>}
          </div>
          <h1 className="font-display text-3xl leading-tight font-bold">
            <TranslatableText text={post.title} lang={post.lang} />
          </h1>

          {post.kind === "link" && post.link_url && (
            <a href={post.link_url} target="_blank" rel="nofollow ugc noopener noreferrer"
              className="flex w-max max-w-full items-center gap-2 truncate rounded-full border border-line-2 px-4 py-2 text-sm text-lime hover:border-lime">
              ↗ {domainOf(post.link_url)}
            </a>
          )}
          {post.kind === "match" && post.match && <MatchChip match={post.match} />}
          {post.kind === "tactic" && post.tactic && (
            <div className="flex flex-col gap-2">
              <div className="mx-auto w-full max-w-[420px] overflow-hidden rounded-[18px] border border-line">
                <TacticsPitch board={post.tactic.board} animateArrows label={post.tactic.title} />
              </div>
              <Legend />
              <Link href={`/tactics/${post.tactic.id}`} className="text-center text-sm font-semibold text-lime">{t("openBoard")} →</Link>
            </div>
          )}

          {post.deleted ? (
            <p className="text-muted italic">{t("postDeleted")}</p>
          ) : editing ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPost(await api.editPost(post.id, draftBody));
                setEditing(false);
              }}
              className="flex flex-col gap-2"
            >
              <textarea value={draftBody} onChange={(e) => setDraftBody(e.target.value)} rows={8} maxLength={20000}
                className="resize-y rounded-[14px] border border-line-2 bg-ground-2 px-4 py-3 text-ink" />
              <div className="flex gap-2">
                <button className="rounded-full bg-lime px-4 py-2 text-sm font-bold text-ground">{t("save")}</button>
                <button type="button" onClick={() => setEditing(false)} className="rounded-full px-4 py-2 text-sm text-muted hover:text-ink">{t("cancel")}</button>
              </div>
            </form>
          ) : (
            post.body && <div className="text-[16px] leading-relaxed text-ink-2"><BodyText text={post.body} lang={post.lang} /></div>
          )}

          <div className="flex flex-wrap items-center gap-3 text-[13px] font-semibold text-muted">
            <span>{t("comments", { count: post.comment_count })}</span>
            <button onClick={() => navigator.clipboard?.writeText(window.location.href)} className="hover:text-ink">{t("copyLink")}</button>
            {mine && !editing && <button onClick={() => setEditing(true)} className="hover:text-ink">{t("edit")}</button>}
            {mine && (
              <button
                onClick={async () => {
                  if (!askDelete) return setAskDelete(true);
                  await api.deletePost(post.id);
                  router.push(`/c/${post.community}`);
                }}
                className={askDelete ? "text-home-hi" : "hover:text-home-hi"}
              >
                {askDelete ? t("confirmDelete") : t("delete")}
              </button>
            )}
          </div>
        </div>
      </article>

      <section className="flex flex-col gap-4">
        {!post.deleted && (user ? (
          <CommentForm postId={post.id} onDone={added} />
        ) : !loading && (
          <button onClick={() => router.push({ pathname: "/login", query: { next: pathname } })}
            className="rounded-[18px] border border-dashed border-line-2 bg-surface p-4 text-sm font-semibold text-ink-2 hover:border-lime">
            {t("loginToComment")}
          </button>
        ))}

        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">{t("comments", { count: post.comment_count })}</h2>
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={t("sort")}
            className="rounded-full border border-line-2 bg-surface px-3 py-2 text-[13px] font-semibold text-ink">
            <option value="top">{t("sort_top")}</option>
            <option value="new">{t("sort_new")}</option>
            <option value="old">{t("sort_old")}</option>
          </select>
        </div>
        {(children.get(null) ?? []).length === 0 && <p className="text-sm text-muted">{t("noComments")}</p>}
        <div className="flex flex-col gap-1">
          {(children.get(null) ?? []).map((c) => (
            <CommentNode key={c.id} c={c} depth={0} childrenOf={children} postId={post.id} onAdd={added} onReplace={replaced} />
          ))}
        </div>
      </section>
    </main>
  );
}

function BodyText({ text, lang }: { text: string; lang: string }) {
  // Translate button for foreign-language posts, rich text otherwise.
  const locale = useLocale();
  if (lang !== locale) return <div className="whitespace-pre-line"><TranslatableText text={text} lang={lang} /></div>;
  return <RichText text={text} />;
}

function CommentForm({ postId, parentId = null, onDone, onCancel, autoFocus = false }: {
  postId: number; parentId?: number | null; onDone: (c: PostComment) => void; onCancel?: () => void; autoFocus?: boolean;
}) {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        setError(null);
        try {
          onDone(await api.addPostComment(postId, text.trim(), locale, parentId));
          setText("");
          onCancel?.();
        } catch {
          setError(t("tooFast"));
        } finally {
          setBusy(false);
        }
      }}
      className="flex flex-col gap-2"
    >
      <label className="sr-only" htmlFor={`reply-${parentId ?? "root"}`}>{t("writeComment")}</label>
      <textarea
        id={`reply-${parentId ?? "root"}`} autoFocus={autoFocus} rows={parentId ? 3 : 4} maxLength={10000} value={text}
        onChange={(e) => setText(e.target.value)} placeholder={t(parentId ? "writeReply" : "writeComment")}
        className="resize-y rounded-[14px] border border-line-2 bg-surface px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-lime"
      />
      {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy || !text.trim()} className="rounded-full bg-lime px-4 py-2 text-sm font-bold text-ground disabled:opacity-50">
          {t(parentId ? "reply" : "comment")}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-muted hover:text-ink">{t("cancel")}</button>}
      </div>
    </form>
  );
}

function CommentNode({ c, depth, childrenOf, postId, onAdd, onReplace }: {
  c: PostComment; depth: number; childrenOf: Map<number | null, PostComment[]>; postId: number;
  onAdd: (c: PostComment) => void; onReplace: (c: PostComment) => void;
}) {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const { user } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.text);
  const kids = childrenOf.get(c.id) ?? [];
  const mine = !!user && user.username === c.author && !c.deleted;

  return (
    <div className={`flex animate-rise gap-2 ${depth > 0 ? "pt-2" : "pt-3"}`}>
      <button
        onClick={() => setCollapsed((x) => !x)} aria-expanded={!collapsed} aria-label={t(collapsed ? "expand" : "collapse")}
        className="group flex w-7 flex-none flex-col items-center"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-raised text-[11px] font-bold text-lime" aria-hidden="true">
          {c.deleted ? "–" : c.author.slice(0, 2).toUpperCase()}
        </span>
        {!collapsed && <span className="mt-1 w-px flex-1 bg-line transition-colors group-hover:bg-lime" aria-hidden="true" />}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <span className="font-semibold text-ink">{c.author}</span>
          <time dateTime={c.created_at}>{timeAgo(c.created_at, locale)}</time>
          {c.edited_at && <span>· {t("edited")}</span>}
          {collapsed && <span>· {t("hiddenReplies", { count: kids.length + 1 })}</span>}
        </div>
        {!collapsed && (
          <>
            {c.deleted ? (
              <p className="text-sm text-muted italic">{t("commentDeleted")}</p>
            ) : editing ? (
              <form onSubmit={async (e) => { e.preventDefault(); onReplace(await api.editComment(c.id, draft, locale)); setEditing(false); }} className="flex flex-col gap-2">
                <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} className="rounded-[12px] border border-line-2 bg-surface px-3 py-2 text-sm text-ink" />
                <div className="flex gap-2">
                  <button className="rounded-full bg-lime px-3 py-1.5 text-xs font-bold text-ground">{t("save")}</button>
                  <button type="button" onClick={() => setEditing(false)} className="text-xs text-muted">{t("cancel")}</button>
                </div>
              </form>
            ) : (
              <div className="text-[15px] leading-relaxed whitespace-pre-line break-words"><TranslatableText text={c.text} lang={c.lang} /></div>
            )}
            {!c.deleted && (
              <div className="flex items-center gap-3 text-xs font-semibold text-muted">
                <VoteButtons horizontal size="sm" score={c.score} myVote={c.my_vote} vote={(v) => api.voteComment(c.id, v)} />
                {user && <button onClick={() => setReplying((r) => !r)} className="hover:text-ink">{t("reply")}</button>}
                {mine && <button onClick={() => setEditing(true)} className="hover:text-ink">{t("edit")}</button>}
                {mine && (
                  <button onClick={async () => { await api.deleteComment(c.id); onReplace({ ...c, deleted: true, text: "", author: "[deleted]" }); }} className="hover:text-home-hi">
                    {t("delete")}
                  </button>
                )}
              </div>
            )}
            {replying && <CommentForm postId={postId} parentId={c.id} onDone={onAdd} onCancel={() => setReplying(false)} autoFocus />}
            {kids.length > 0 && (
              <div className={depth + 1 >= MAX_INDENT ? "-ml-9" : ""}>
                {kids.map((k) => <CommentNode key={k.id} c={k} depth={depth + 1} childrenOf={childrenOf} postId={postId} onAdd={onAdd} onReplace={onReplace} />)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
