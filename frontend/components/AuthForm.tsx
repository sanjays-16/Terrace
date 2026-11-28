"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError } from "@/lib/api";
import { safeNext, useAuth } from "./AuthProvider";
import { Logo } from "./Logo";

type Mode = "login" | "signup";
type FieldErrors = Partial<Record<"login" | "username" | "email" | "password", boolean>>;

export function AuthForm({ mode }: { mode: Mode }) {
  const t = useTranslations("Auth");
  const auth = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    setBusy(true);
    setError(null);
    setFields({});
    try {
      if (mode === "login") await auth.login(get("login"), get("password"));
      else await auth.register(get("username"), get("email"), get("password"));
      router.replace(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(t("wrongCredentials"));
        setFields({ login: true, password: true });
      } else if (err instanceof ApiError && err.status === 409) {
        const field = (err.detail as { field?: "username" | "email" })?.field ?? "username";
        setError(t(field === "email" ? "taken_email" : "taken_username"));
        setFields({ [field]: true });
      } else if (err instanceof ApiError && err.status === 422) {
        const bad = Array.isArray(err.detail) ? (err.detail as { loc?: string[] }[]).map((d) => d.loc?.at(-1)) : [];
        setError(t("invalid"));
        setFields(Object.fromEntries(bad.filter(Boolean).map((k) => [k, true])));
      } else {
        setError(t("generic"));
      }
    } finally {
      setBusy(false);
    }
  };

  const input = (name: keyof FieldErrors, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-semibold text-ink-2">
        {label}
      </label>
      <input
        id={name}
        name={name}
        required
        aria-invalid={fields[name] || undefined}
        aria-describedby={hint ? `${name}-hint` : undefined}
        className={`rounded-[14px] border bg-ground-2 px-4 py-3 text-ink placeholder:text-muted ${
          fields[name] ? "border-home" : "border-line-2 focus:border-lime"
        }`}
        {...props}
      />
      {hint && (
        <span id={`${name}-hint`} className="text-xs text-muted">
          {hint}
        </span>
      )}
    </div>
  );

  const nextQuery = next !== "/" ? { next } : undefined;

  return (
    <main className="flex min-h-[calc(100vh-80px)] items-center justify-center px-5 py-12">
      <div className="flex w-full max-w-[420px] animate-rise flex-col gap-6 rounded-[26px] border border-line bg-surface p-8">
        <div className="flex flex-col gap-2">
          <Logo />
          <h1 className="font-display text-3xl font-bold">{t(mode === "login" ? "loginTitle" : "signupTitle")}</h1>
          <p className="text-sm text-muted">{t(mode === "login" ? "loginSub" : "signupSub")}</p>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {mode === "login" ? (
            <>
              {input("login", t("loginField"), { autoComplete: "username", maxLength: 254 })}
              {input("password", t("password"), { type: "password", autoComplete: "current-password" })}
            </>
          ) : (
            <>
              {input("username", t("username"), { autoComplete: "username", minLength: 3, maxLength: 24, pattern: "[A-Za-z0-9_]+" }, t("usernameHint"))}
              {input("email", t("email"), { type: "email", autoComplete: "email" })}
              {input("password", t("password"), { type: "password", autoComplete: "new-password", minLength: 8, maxLength: 128 }, t("passwordHint"))}
            </>
          )}

          {error && (
            <p role="alert" className="rounded-[12px] border border-home/50 bg-home/10 px-4 py-3 text-sm text-home-hi">
              {error}
            </p>
          )}

          <button
            disabled={busy}
            className="rounded-[14px] bg-lime py-3.5 font-bold text-ground transition active:scale-[0.98] disabled:opacity-60"
          >
            {t(mode === "login" ? "submitLogin" : "submitSignup")}
          </button>
        </form>

        <p className="text-center text-sm text-muted">
          {t(mode === "login" ? "noAccount" : "haveAccount")}{" "}
          <Link href={{ pathname: mode === "login" ? "/signup" : "/login", query: nextQuery }} className="font-semibold text-lime hover:text-lime-hi">
            {t(mode === "login" ? "signup" : "login")}
          </Link>
        </p>
      </div>
    </main>
  );
}
