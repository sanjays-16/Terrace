import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r="13" fill="none" stroke="#c8f03c" strokeWidth="2.5" />
      <path d="M15 6 L22 11 L19 20 L11 20 L8 11 Z" fill="#c8f03c" />
    </svg>
  );
}

export function Header() {
  const t = useTranslations("Nav");
  const nav = [
    { href: "/", label: t("feed"), active: true },
    { href: "/#live", label: t("liveRooms") },
    { href: "/#arena", label: t("arena") },
  ];
  return (
    <header className="flex flex-wrap items-center gap-6 border-b border-line px-5 py-4 md:px-10">
      <Link href="/" className="flex items-center gap-2.5 text-ink">
        <Logo />
        <span className="font-display text-[22px] font-bold tracking-[2px]">TERRACE</span>
      </Link>
      <nav aria-label="Main" className="flex flex-wrap gap-1.5">
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`rounded-full px-4 py-2.5 text-sm transition-colors ${
              n.active ? "bg-raised font-semibold text-ink" : "font-medium text-muted hover:text-ink"
            }`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="flex flex-1 basis-[260px] flex-wrap items-center justify-end gap-3">
        <label htmlFor="search" className="sr-only">
          {t("search")}
        </label>
        <input
          id="search"
          placeholder={t("search")}
          className="w-[260px] max-w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-muted"
        />
        <LanguageSwitcher />
        <button className="rounded-full bg-lime px-4 py-2.5 text-sm font-bold text-ground transition-transform hover:scale-[1.03] active:scale-95">
          {t("startDebate")}
        </button>
      </div>
    </header>
  );
}
