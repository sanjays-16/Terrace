import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { TacticsEditor } from "@/components/TacticsEditor";

export default async function NewTacticPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense>
      <TacticsEditor />
    </Suspense>
  );
}