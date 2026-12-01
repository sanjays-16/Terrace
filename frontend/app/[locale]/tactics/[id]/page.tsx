import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { TacticDetail } from "@/components/TacticDetail";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function TacticPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!/^\d+$/.test(id)) notFound();
  const tactic = await safe(api.tactic(id), null);
  if (!tactic) notFound();
  const comments = await safe(api.tacticComments(id), []);
  return <TacticDetail initial={tactic} initialComments={comments} />;
}
