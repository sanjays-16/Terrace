import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { UpcomingStrip } from "@/components/FixturesPage";
import { HomeTabs } from "@/components/HomeTabs";
import { LiveBoard } from "@/components/LiveBoard";
import { Link } from "@/i18n/navigation";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [live, debates, fixtures] = await Promise.all([safe(api.liveMatches(), []), safe(api.debates(), []), safe(api.fixtures(), [])]);
  const upcoming = fixtures.filter((m) => m.status === "NS").slice(0, 8);

  return (
    <main className="pb-16">
      <LiveBoard initial={live} />
      <UpcomingStrip matches={upcoming} />
      <div className="mx-auto mt-11 flex w-full max-w-[1320px] flex-wrap items-start gap-8 px-5 md:px-10">
        <HomeTabs debates={debates} />
        <Aside />
      </div>
    </main>
  );
}

function Aside() {
  const t = useTranslations("Home");
  return (
    <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
      <section id="arena" className="flex flex-col gap-3 rounded-[22px] bg-lime p-6 text-ground">
        <span className="text-xs font-bold tracking-[1.5px]">{t("arenaLabel")}</span>
        <h3 className="font-display text-[26px] leading-tight font-bold">{t("arenaTitle")}</h3>
        <p className="text-sm">{t("arenaBody")}</p>
        <button className="rounded-xl bg-ground py-3 text-sm font-bold text-lime transition-transform active:scale-95">
          {t("arenaCta")}
        </button>
      </section>
      <section className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-6">
        <span className="text-xs font-bold tracking-[1.5px] text-lime">{t("tacticsLabel")}</span>
        <h3 className="font-display text-[22px] leading-tight font-bold">{t("tacticsTitle")}</h3>
        <p className="text-sm text-muted">{t("tacticsBody")}</p>
        <Link href="/tactics/new" className="rounded-xl border border-lime py-3 text-center text-sm font-bold text-lime transition-colors hover:bg-lime hover:text-ground">
          {t("tacticsCta")}
        </Link>
      </section>
      <section className="flex flex-col gap-2 rounded-[22px] border border-line bg-surface p-6">
        <h3 className="font-display text-xl font-semibold">{t("punditTitle")}</h3>
        <span className="font-display text-[44px] font-bold text-lime">—</span>
        <p className="text-[13px] text-muted">{t("punditBody")}</p>
      </section>
    </aside>
  );
}