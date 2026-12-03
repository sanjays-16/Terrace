import { setRequestLocale } from "next-intl/server";
import { FixturesPage } from "@/components/FixturesPage";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function FixturesRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [fixtures, competitions] = await Promise.all([safe(api.fixtures(), []), safe(api.activeCompetitions(), [])]);
  return <FixturesPage initial={fixtures} competitions={competitions} />;
}