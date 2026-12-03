"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import { compact } from "@/lib/time";
import type { Community } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { PostFeed } from "./PostFeed";

export function JoinButton({ community, onChange }: { community: Community; onChange: (c: Community) => void }) {
  const t = useTranslations("Forum");
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (!user) return router.push({ pathname: "/login", query: { next: pathname } });
    setBusy(true);
    const joining = !community.joined;
    onChange({ ...community, joined: joining, member_count: community.member_count + (joining ? 1 : -1) });
    try {
      onChange(await api.joinCommunity(community.slug, joining));
    } catch {
      onChange(community);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={toggle}
      disabled={busy}
      aria-pressed={community.joined}
      className={`relative z-10 rounded-full px-4 py-2 text-sm font-bold transition active:scale-95 ${
        community.joined ? "border border-line-2 text-ink-2 hover:border-home hover:text-home-hi" : "bg-lime text-ground hover:scale-[1.03]"
      }`}
    >
      {community.joined ? t("joined") : t("join")}
    </button>
  );
}

/** /c — every community, grouped by kind, plus "create your own". */
export function CommunityDirectory({ initial }: { initial: Community[] }) {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const { user, loading } = useAuth();
  const [items, setItems] = useState(initial);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!loading) api.communities().then(setItems).catch(() => undefined); // learn which ones you joined
  }, [loading, user?.id]);

  const update = (c: Community) => setItems((xs) => xs.map((x) => (x.id === c.id ? c : x)));
  const shown = items.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.slug.includes(q.toLowerCase()));
  const groups = (["league", "club", "topic"] as const).map((k) => ({ kind: k, items: shown.filter((c) => c.kind === k) }));

  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-8 px-5 pt-9 pb-16 md:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl font-bold">{t("communities")}</h1>
          <p className="max-w-xl text-muted">{t("communitiesIntro")}</p>
        </div>
        <label className="w-full max-w-xs">
          <span className="sr-only">{t("searchCommunities")}</span>
          <input
            value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchCommunities")}
            className="w-full rounded-full border border-line-2 bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-muted"
          />
        </label>
      </div>

      {groups.map((g) => g.items.length > 0 && (
        <section key={g.kind} className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-semibold text-ink-2">{t(`kind_group_${g.kind}`)}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
            {g.items.map((c, i) => (
              <div
                key={c.id}
                style={{ animationDelay: `${i * 0.03}s` }}
                className="group relative flex animate-rise items-center gap-3 rounded-[18px] border border-line bg-surface p-4 transition hover:border-line-2"
              >
                <span className="flex h-11 w-11 flex-none items-center justify-center rounded-[12px] font-display text-lg font-bold text-ground" style={{ background: c.color }} aria-hidden="true">
                  {c.name.slice(0, 1)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/c/${c.slug}`} className="truncate font-semibold after:absolute after:inset-0 after:rounded-[18px] group-hover:text-lime">
                    {c.name}
                  </Link>
                  <span className="text-xs text-muted">
                    c/{c.slug} · {t("members", { count: c.member_count, formatted: compact(c.member_count, locale) })}
                  </span>
                </div>
                <JoinButton community={c} onChange={update} />
              </div>
            ))}
          </div>
        </section>
      ))}

      {user && <CreateCommunity onCreated={(c) => setItems((xs) => [c, ...xs])} />}
    </main>
  );
}

function CreateCommunity({ onCreated }: { onCreated: (c: Community) => void }) {
  const t = useTranslations("Forum");
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const c = await api.createCommunity({ slug, name, description });
      onCreated(c);
      router.push(`/c/${c.slug}`);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t("slugTaken") : err instanceof ApiError && err.status === 429 ? t("tooManyCommunities") : t("checkFields"));
    } finally {
      setBusy(false);
    }
  };

  const field = "rounded-[12px] border border-line-2 bg-ground-2 px-3 py-2.5 text-sm text-ink placeholder:text-muted";
  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-3 rounded-[22px] border border-line bg-surface p-6">
      <h2 className="font-display text-xl font-semibold">{t("createCommunity")}</h2>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-1 basis-48 flex-col gap-1 text-xs text-muted">
          {t("communityName")}
          <input required minLength={3} maxLength={60} value={name} onChange={(e) => {
            setName(e.target.value);
            if (!slug || slug === toSlug(name)) setSlug(toSlug(e.target.value));
          }} className={field} />
        </label>
        <label className="flex flex-1 basis-48 flex-col gap-1 text-xs text-muted">
          {t("communitySlug")}
          <span className="flex items-center gap-1 rounded-[12px] border border-line-2 bg-ground-2 pl-3 text-sm text-muted">
            c/
            <input required minLength={3} maxLength={24} pattern="[a-z0-9_]+" value={slug} onChange={(e) => setSlug(toSlug(e.target.value))} className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 text-ink" />
          </span>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted">
        {t("communityDescription")}
        <input maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} className={field} />
      </label>
      {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
      <button disabled={busy} className="w-max rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ground disabled:opacity-60">{t("create")}</button>
    </form>
  );
}

const toSlug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);

/** /c/[slug] — banner + join + the community's posts. */
export function CommunityPage({ initial }: { initial: Community }) {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const { loading, user } = useAuth();
  const [c, setC] = useState(initial);

  useEffect(() => {
    if (!loading) api.community(initial.slug).then(setC).catch(() => undefined);
  }, [loading, user?.id, initial.slug]);

  return (
    <main className="flex flex-col pb-16">
      <div className="h-28 w-full animate-rise md:h-36" style={{ background: `linear-gradient(120deg, ${c.color}, ${c.color}33 70%, transparent)` }} aria-hidden="true" />
      <div className="mx-auto -mt-10 flex w-full max-w-[1100px] flex-col gap-6 px-5 md:px-10">
        <div className="flex flex-wrap items-end gap-4">
          <span className="flex h-20 w-20 items-center justify-center rounded-[20px] border-4 border-ground font-display text-3xl font-bold text-ground" style={{ background: c.color }} aria-hidden="true">
            {c.name.slice(0, 1)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="font-display text-3xl font-bold">{c.name}</h1>
            <span className="text-sm text-muted">
              c/{c.slug} · {t("members", { count: c.member_count, formatted: compact(c.member_count, locale) })} · {t("postsCount", { count: c.post_count })}
            </span>
          </div>
          <JoinButton community={c} onChange={setC} />
        </div>
        {c.description && <p className="max-w-2xl text-ink-2">{c.description}</p>}
        <PostFeed community={c.slug} />
      </div>
    </main>
  );
}
