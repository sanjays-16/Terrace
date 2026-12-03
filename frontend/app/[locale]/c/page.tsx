import { setRequestLocale } from "next-intl/server";
import { CommunityDirectory } from "@/components/Communities";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function CommunitiesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CommunityDirectory initial={await safe(api.communities(), [])} />;
}