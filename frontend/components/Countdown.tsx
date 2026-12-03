"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

/** Ticking "2d 04h 13m 09s" until kickoff. Renders nothing once it's time. */
export function Countdown({ to, compact = false }: { to: string; compact?: boolean }) {
  const t = useTranslations("Fixtures");
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (now === null) return null; // avoid a server/client mismatch on first paint
  let s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  if (s === 0) return <span className="font-semibold text-home">{t("startingNow")}</span>;
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const parts: [number, string][] = [[d, t("unit_d")], [h, t("unit_h")], [m, t("unit_m")], [s, t("unit_s")]];
  const shown = d > 0 ? parts.slice(0, 3) : parts.slice(1);

  if (compact) return <span className="font-display tabular-nums">{shown.map(([v, u]) => `${v}${u}`).join(" ")}</span>;
  return (
    <span className="flex gap-2" aria-label={t("countdownLabel")}>
      {shown.map(([v, u]) => (
        <span key={u} className="flex min-w-[52px] flex-col items-center rounded-[12px] bg-ground-2 px-2 py-1.5">
          <span className="font-display text-2xl font-bold tabular-nums text-lime">{String(v).padStart(2, "0")}</span>
          <span className="text-[10px] font-semibold tracking-wider text-muted uppercase">{u}</span>
        </span>
      ))}
    </span>
  );
}
