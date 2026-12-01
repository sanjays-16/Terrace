"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/types";

const COUNTRIES = [
  ["DE", "+49"], ["AT", "+43"], ["CH", "+41"], ["GB", "+44"], ["IN", "+91"], ["US", "+1"], ["ES", "+34"],
  ["FR", "+33"], ["IT", "+39"], ["NL", "+31"], ["BE", "+32"], ["PT", "+351"], ["PL", "+48"], ["TR", "+90"],
] as const;
const DEFAULT_DIAL: Record<string, string> = { de: "+49", es: "+34", fr: "+33", en: "+49" };

type Step = "number" | "code" | "username";

/** Phone sign-in: number → 6-digit SMS code → (new accounts only) pick a username. */
export function PhoneAuth({ onDone }: { onDone: (user: User) => void }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [step, setStep] = useState<Step>("number");
  const [dial, setDial] = useState(DEFAULT_DIAL[locale] ?? "+49");
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState(""); // normalised by the server
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  const detail = (err: unknown) => (err instanceof ApiError ? (err.detail as Record<string, unknown>) : {}) ?? {};

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = number.trim().startsWith("+") ? number.trim() : `${dial}${number.replace(/^0+/, "")}`;
    setBusy(true);
    setError(null);
    try {
      const r = await api.phoneStart(raw);
      setPhone(r.phone);
      setDevCode(r.dev_code);
      setResendIn(r.resend_in);
      setCode("");
      setStep("code");
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      const d = detail(err);
      if (err instanceof ApiError && err.status === 422) setError(t("invalidPhone"));
      else if (err instanceof ApiError && err.status === 429) {
        setError(t("tooMany"));
        if (typeof d.retry_after === "number" && d.retry_after < 120) setResendIn(d.retry_after);
      } else setError(t("generic"));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.phoneVerify(phone, code);
      if (r.status === "logged_in" && r.user) return onDone(r.user);
      setToken(r.signup_token ?? "");
      setUsername(r.suggested_username ?? "");
      setStep("username");
    } catch (err) {
      const d = detail(err);
      if (d.code === "wrong") setError(t("wrongCode", { left: Number(d.attempts_left ?? 0) }));
      else if (d.code === "expired" || d.code === "locked") setError(t("codeExpired"));
      else setError(t("generic"));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const complete = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api.phoneComplete(token, username));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setError(t("taken_username"));
      else if (err instanceof ApiError && err.status === 400) {
        setError(t("codeExpired"));
        setStep("number");
      } else setError(t("invalid"));
    } finally {
      setBusy(false);
    }
  };

  const field = "rounded-[14px] border border-line-2 bg-ground-2 px-4 py-3 text-ink placeholder:text-muted focus:border-lime";
  const primary = "rounded-[14px] bg-lime py-3.5 font-bold text-ground transition active:scale-[0.98] disabled:opacity-60";

  return (
    <div className="flex flex-col gap-3">
      {step === "number" && (
        <form onSubmit={send} className="flex flex-col gap-3">
          <label htmlFor="phone" className="text-sm font-semibold text-ink-2">{t("phoneLabel")}</label>
          <div className="flex gap-2">
            <label htmlFor="dial" className="sr-only">{t("country")}</label>
            <select id="dial" value={dial} onChange={(e) => setDial(e.target.value)} className={`${field} w-[112px] px-3`}>
              {COUNTRIES.map(([cc, code]) => (
                <option key={cc} value={code}>{cc} {code}</option>
              ))}
            </select>
            <input
              id="phone" type="tel" inputMode="tel" autoComplete="tel-national" required value={number}
              onChange={(e) => setNumber(e.target.value)} placeholder="151 1234567" className={`${field} min-w-0 flex-1`}
            />
          </div>
          <span className="text-xs text-muted">{t("phoneHint")}</span>
          {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
          <button disabled={busy || !number.trim()} className={primary}>{busy ? t("sending") : t("sendCode")}</button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={verify} className="flex flex-col gap-3">
          <p className="text-sm text-ink-2">{t("codeSentTo", { phone })}</p>
          {devCode && (
            <p className="rounded-[12px] border border-dashed border-lime/60 bg-lime/10 px-3 py-2 text-xs text-lime">
              {t("devCode", { code: devCode })}
            </p>
          )}
          <label htmlFor="otp" className="sr-only">{t("codeLabel")}</label>
          <input
            id="otp" ref={codeRef} required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••"
            className={`${field} text-center font-display text-2xl tracking-[0.5em]`}
          />
          {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
          <button disabled={busy || code.length !== 6} className={primary}>{t("verify")}</button>
          <div className="flex justify-between text-sm">
            <button type="button" onClick={() => { setStep("number"); setError(null); }} className="text-muted hover:text-ink">
              ← {t("changeNumber")}
            </button>
            <button type="button" disabled={resendIn > 0 || busy} onClick={() => send()} className="font-semibold text-lime disabled:text-muted">
              {resendIn > 0 ? t("resendIn", { s: resendIn }) : t("resend")}
            </button>
          </div>
        </form>
      )}

      {step === "username" && (
        <form onSubmit={complete} className="flex flex-col gap-3">
          <div>
            <p className="font-semibold">{t("chooseUsername")}</p>
            <p className="text-sm text-muted">{t("chooseUsernameSub")}</p>
          </div>
          <label htmlFor="new-username" className="sr-only">{t("username")}</label>
          <input
            id="new-username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username"
            value={username} onChange={(e) => setUsername(e.target.value)} className={field}
          />
          <span className="text-xs text-muted">{t("usernameHint")}</span>
          {error && <p role="alert" className="text-sm text-home-hi">{error}</p>}
          <button disabled={busy} className={primary}>{t("createAccount")}</button>
        </form>
      )}
    </div>
  );
}
