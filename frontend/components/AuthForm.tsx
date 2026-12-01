"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import type { AuthProviders, User } from "@/lib/types";
import { safeNext, useAuth } from "./AuthProvider";
import { Logo } from "./Logo";
import { PhoneAuth } from "./PhoneAuth";

type Mode = "login" | "signup";
type Method = "choose" | "phone" | "email";

export function AuthForm({ mode }: { mode: Mode }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const { setSignedIn } = useAuth();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [method, setMethod] = useState<Method>("choose");
  const [providers, setProviders] = useState<AuthProviders | null>(null);

  useEffect(() => {
    api.providers().then(setProviders).catch(() => setProviders({ google: false, phone: true, phone_dev_mode: false, email: true }));
  }, []);

  const done = (user: User) => {
    setSignedIn(user);
    router.replace(next);
  };

  const nextQuery = next !== "/" ? { next } : undefined;
  const googleError = params.get("error") === "google";

  return (
    <main className="flex min-h-[calc(100vh-80px)] items-center justify-center px-5 py-12">
      <div className="flex w-full max-w-[420px] animate-rise flex-col gap-6 rounded-[26px] border border-line bg-surface p-8">
        <div className="flex flex-col gap-2">
          <Logo />
          <h1 className="font-display text-3xl font-bold">{t(mode === "login" ? "loginTitle" : "signupTitle")}</h1>
          <p className="text-sm text-muted">{t(mode === "login" ? "loginSub" : "signupSub")}</p>
        </div>

        {googleError && (
          <p role="alert" className="rounded-[12px] border border-home/50 bg-home/10 px-4 py-3 text-sm text-home-hi">
            {t("googleFailed")}
          </p>
        )}

        {method === "choose" && (
          <div className="flex flex-col gap-3">
            {/* Full-page navigation: the API sends the browser to Google and back. */}
            {providers?.google ? (
              <a
                href={api.googleStartUrl(next, locale)}
                className="flex items-center justify-center gap-3 rounded-[14px] bg-white py-3.5 font-semibold text-[#1f1f1f] transition active:scale-[0.98]"
              >
                <GoogleMark />
                {t("continueGoogle")}
              </a>
            ) : (
              <div className="flex flex-col gap-1">
                <button disabled className="flex items-center justify-center gap-3 rounded-[14px] bg-white/60 py-3.5 font-semibold text-[#1f1f1f]">
                  <GoogleMark />
                  {t("continueGoogle")}
                </button>
                {providers && <span className="text-center text-xs text-muted">{t("googleNotConfigured")}</span>}
              </div>
            )}

            <button
              onClick={() => setMethod("phone")}
              className="flex items-center justify-center gap-3 rounded-[14px] border border-line-2 bg-ground-2 py-3.5 font-semibold text-ink transition hover:border-lime active:scale-[0.98]"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="6" y="2" width="12" height="20" rx="2.5" />
                <path d="M11 18h2" strokeLinecap="round" />
              </svg>
              {t("continuePhone")}
            </button>

            <button onClick={() => setMethod("email")} className="mt-1 text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
              {t("useEmail")}
            </button>
          </div>
        )}

        {method !== "choose" && (
          <div className="flex flex-col gap-4">
            {method === "phone" ? <PhoneAuth onDone={done} /> : <EmailForm mode={mode} onDone={() => router.replace(next)} />}
            <button onClick={() => setMethod("choose")} className="text-sm text-muted hover:text-ink">
              ← {t("otherOptions")}
            </button>
          </div>
        )}

        {(method === "email" || method === "choose") && (
          <p className="text-center text-sm text-muted">
            {t(mode === "login" ? "noAccount" : "haveAccount")}{" "}
            <Link href={{ pathname: mode === "login" ? "/signup" : "/login", query: nextQuery }} className="font-semibold text-lime hover:text-lime-hi">
              {t(mode === "login" ? "signup" : "login")}
            </Link>
          </p>
        )}
        {method === "phone" && <p className="text-center text-xs text-muted">{t("phoneSameFlow")}</p>}
      </div>
    </main>
  );
}

type FieldErrors = Partial<Record<"login" | "username" | "email" | "password", boolean>>;

function EmailForm({ mode, onDone }: { mode: Mode; onDone: () => void }) {
  const t = useTranslations("Auth");
  const auth = useAuth();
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
      onDone();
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
      <label htmlFor={name} className="text-sm font-semibold text-ink-2">{label}</label>
      <input
        id={name} name={name} required aria-invalid={fields[name] || undefined} aria-describedby={hint ? `${name}-hint` : undefined}
        className={`rounded-[14px] border bg-ground-2 px-4 py-3 text-ink placeholder:text-muted ${fields[name] ? "border-home" : "border-line-2 focus:border-lime"}`}
        {...props}
      />
      {hint && <span id={`${name}-hint`} className="text-xs text-muted">{hint}</span>}
    </div>
  );

  return (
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
      {error && <p role="alert" className="rounded-[12px] border border-home/50 bg-home/10 px-4 py-3 text-sm text-home-hi">{error}</p>}
      <button disabled={busy} className="rounded-[14px] bg-lime py-3.5 font-bold text-ground transition active:scale-[0.98] disabled:opacity-60">
        {t(mode === "login" ? "submitLogin" : "submitSignup")}
      </button>
    </form>
  );
}

/** Google's "G" mark, as their sign-in branding guidelines require on the button. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.2 1.5-5 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
