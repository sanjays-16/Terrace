import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { MatchRoom } from "@/components/MatchRoom";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function MatchPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const match = await safe(api.match(id), null);
  if (!match) notFound();
  const comments = await safe(api.comments(id), []);
  return <MatchRoom initialMatch={match} initialComments={comments} />;
}
