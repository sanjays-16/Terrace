import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "de", "es", "fr"],
  defaultLocale: "en",
  // English lives at "/", other languages at "/de", "/es", "/fr".
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
