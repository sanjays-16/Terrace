"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Debate } from "@/lib/types";
import { DebateFeed } from "./DebateFeed";
import { PostFeed } from "./PostFeed";

/** Home page main column: your posts feed, or the quick-vote debates. */
export function HomeTabs({ debates }: { debates: Debate[] }) {
  const t = useTranslations("Home");
  const [tab, setTab] = useState<"posts" | "debates">("posts");
  return (
    <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
      <div role="tablist" className="flex gap-6 border-b border-line">
        {(["posts", "debates"] as const).map((k) => (
          <button
            key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 pb-3 font-display text-2xl font-bold transition-colors ${tab === k ? "border-lime text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t(k === "posts" ? "tabPosts" : "tabDebates")}
          </button>
        ))}
      </div>
      {tab === "posts" ? <PostFeed feed /> : <DebateFeed initial={debates} />}
    </section>
  );
}
