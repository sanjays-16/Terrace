import { setRequestLocale } from "next-intl/server";
import { HistoryExplorer } from "@/components/HistoryExplorer";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HistoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const leagues = await safe(api.historyLeagues(), []);
  return <HistoryExplorer leagues={leagues} />;
}
