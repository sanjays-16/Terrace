import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CommunityPage } from "@/components/Communities";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function CommunityRoute({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const community = await safe(api.community(slug), null);
  if (!community) notFound();
  return <CommunityPage initial={community} />;
}