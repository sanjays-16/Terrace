import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { PostView } from "@/components/PostView";
import { api, safe } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function PostPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!/^\d+$/.test(id)) notFound();
  const post = await safe(api.post(id), null);
  if (!post) notFound();
  const comments = await safe(api.postComments(id), []);
  return <PostView initial={post} initialComments={comments} />;
}