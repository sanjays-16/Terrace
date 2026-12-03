"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

export function NavLinks() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const items = [
    { href: "/", label: t("feed"), active: pathname === "/" },
    { href: "/fixtures", label: t("matches"), active: pathname.startsWith("/fixtures") || pathname.startsWith("/match") },
    { href: "/c", label: t("communities"), active: pathname.startsWith("/c") || pathname.startsWith("/p/") || pathname === "/submit" },
    { href: "/tactics", label: t("tactics"), active: pathname.startsWith("/tactics") },
    { href: "/history", label: t("history"), active: pathname.startsWith("/history") },
  ];
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-1.5">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={n.active ? "page" : undefined}
          className={`rounded-full px-4 py-2.5 text-sm transition-colors ${
            n.active ? "bg-raised font-semibold text-ink" : "font-medium text-muted hover:text-ink"
          }`}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
