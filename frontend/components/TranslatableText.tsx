"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/**
 * User-written text with a "Translate" toggle when it isn't in the reader's language.
 * `auto` translates immediately (used by the chat's "translate all" switch).
 */
export function TranslatableText({ text, lang, auto = false }: { text: string; lang: string; auto?: boolean }) {
  const t = useTranslations("Match");
  const locale = useLocale();
  const [translated, setTranslated] = useState<string | null>(null);
  const [showing, setShowing] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "off" | "error">("idle");
  const foreign = lang !== locale;

  const run = async () => {
    if (translated) return setShowing(true);
    setState("loading");
    try {
      const r = await api.translate(text, locale, lang);
      if (r.provider === "none") return setState("off");
      setTranslated(r.translated);
      setShowing(true);
      setState("idle");
    } catch {
      setState("error");
    }
  };

  useEffect(() => {
    if (auto && foreign) void run();
    if (!auto) setShowing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, foreign, locale]);

  useEffect(() => {
    setTranslated(null);
  }, [locale]);

  return (
    <>
      <span>{showing && translated ? translated : text}</span>
      {foreign && (
        <span className="mt-1 flex items-center gap-2 font-sans text-xs font-medium">
          <button
            type="button"
            onClick={() => (showing ? setShowing(false) : run())}
            className="text-lime underline-offset-2 hover:underline disabled:opacity-60"
            disabled={state === "loading"}
          >
            {showing ? t("showOriginal") : t("translate")} · {lang.toUpperCase()}
          </button>
          {state === "off" && <span className="text-muted">{t("translationOff")}</span>}
        </span>
      )}
    </>
  );
}
