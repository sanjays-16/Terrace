import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";
import { UserMenu } from "./UserMenu";

export function Header() {
  const t = useTranslations("Nav");
  return (
    <header className="flex flex-wrap items-center gap-6 border-b border-line px-5 py-4 md:px-10">
      <Link href="/" className="flex items-center gap-2.5 text-ink">
        <Logo />
        <span className="font-display text-[22px] font-bold tracking-[2px]">TERRACE</span>
      </Link>
      <NavLinks />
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
        <UserMenu />
      </div>
    </header>
  );
}
