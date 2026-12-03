"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { compact } from "@/lib/time";
import { useAuth } from "./AuthProvider";

type Value = -1 | 0 | 1;

/** Up/down arrows with an optimistic, animated score. `vote` sends the new value and returns the server's truth. */
export function VoteButtons({
  score, myVote, vote, horizontal = false, size = "md",
}: {
  score: number; myVote: Value; vote: (v: Value) => Promise<{ score: number; my_vote: Value }>; horizontal?: boolean; size?: "sm" | "md";
}) {
  const t = useTranslations("Forum");
  const locale = useLocale();
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState({ score, myVote });
  const [bump, setBump] = useState(0);

  const click = async (dir: 1 | -1) => {
    if (!user) return router.push({ pathname: "/login", query: { next: pathname } });
    const prev = state;
    const next: Value = state.myVote === dir ? 0 : dir;
    setState({ score: state.score + (next - state.myVote), myVote: next });
    setBump((b) => b + 1);
    try {
      const r = await vote(next);
      setState({ score: r.score, myVote: r.my_vote });
    } catch {
      setState(prev);
    }
  };

  const icon = size === "sm" ? 16 : 20;
  const btn = (dir: 1 | -1) => {
    const active = state.myVote === dir;
    return (
      <button
        type="button"
        onClick={() => click(dir)}
        aria-pressed={active}
        aria-label={t(dir === 1 ? "upvote" : "downvote")}
        className={`flex items-center justify-center rounded-[8px] p-1 transition active:scale-90 ${
          active ? (dir === 1 ? "text-lime" : "text-away") : "text-muted hover:bg-raised hover:text-ink"
        }`}
      >
        <svg width={icon} height={icon} viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d={dir === 1 ? "M12 4 L20 13 H15 V20 H9 V13 H4 Z" : "M12 20 L20 11 H15 V4 H9 V11 H4 Z"} />
        </svg>
      </button>
    );
  };

  return (
    <div className={`flex items-center ${horizontal ? "flex-row gap-1" : "flex-col gap-0.5"}`}>
      {btn(1)}
      <span
        key={bump}
        className={`min-w-[2ch] animate-rise text-center font-display font-bold ${size === "sm" ? "text-xs" : "text-sm"} ${
          state.myVote === 1 ? "text-lime" : state.myVote === -1 ? "text-away" : "text-ink"
        }`}
        aria-live="polite"
      >
        {compact(state.score, locale)}
      </span>
      {btn(-1)}
    </div>
  );
}
