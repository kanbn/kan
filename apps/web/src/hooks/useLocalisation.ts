import type { Locale as DateFnsLocale } from "date-fns";
import { useLingui } from "@lingui/react";
import {
  da,
  de,
  enGB,
  es,
  fr,
  it,
  nl,
  pl,
  ptBR,
  ru,
  tr,
} from "date-fns/locale";

import type { Locale } from "~/locales";
import { useLinguiContext } from "~/providers/lingui";
import { activateLocale } from "~/utils/i18n";

export function useLocalisation() {
  const { i18n } = useLingui();
  const { locale, setLocale, availableLocales } = useLinguiContext();

  const dateLocaleMap: Partial<Record<Locale, DateFnsLocale>> = {
    en: enGB,
    fr,
    de,
    es,
    it,
    nl,
    ru,
    pl,
    "pt-BR": ptBR,
    da,
    tr,
  };

  const currentDateLocale = dateLocaleMap[locale] ?? enGB;

  const handleSetLocale = async (newLocale: Locale) => {
    await activateLocale(newLocale);
    setLocale(newLocale);
  };

  return {
    locale,
    dateLocale: currentDateLocale,
    setLocale: handleSetLocale,
    availableLocales,
    formatNumber: i18n.number.bind(i18n),
  };
}
