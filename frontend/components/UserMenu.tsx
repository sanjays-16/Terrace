"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useAuth } from "./AuthProvider";

export function UserMenu() {
  const t = useTranslations("Auth");
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const next = pathname === "/login" || pathname === "/signup" ? undefined : { next: pathname };

  if (loading) return <span className="h-[42px] w-[150px] animate-pulse rounded-full bg-surface" aria-hidden="true" />;

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link href={{ pathname: "/login", query: next }} className="rounded-full px-4 py-2.5 text-sm font-semibold text-ink hover:text-lime">
          {t("login")}
        </Link>
        <Link
          href={{ pathname: "/signup", query: next }}
          className="rounded-full bg-lime px-4 py-2.5 text-sm font-bold text-ground transition-transform hover:scale-[1.03] active:scale-95"
        >
          {t("signup")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-1 pl-1">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-lime font-display text-sm font-bold text-ground" aria-hidden="true">
        {user.username.slice(0, 2).toUpperCase()}
      </span>
      <span className="px-1 text-sm font-semibold">{user.username}</span>
      <button onClick={() => logout()} className="rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-ink">
        {t("logout")}
      </button>
    </div>
  );
}
