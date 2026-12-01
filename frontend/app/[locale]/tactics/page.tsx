import { setRequestLocale } from "next-intl/server";
import { TacticsList } from "@/components/TacticsList";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function TacticsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tactics = await safe(api.tactics(), []);
  return <TacticsList initial={tactics} />;
}
