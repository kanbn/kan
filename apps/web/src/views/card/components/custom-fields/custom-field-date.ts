import type { Locale } from "date-fns";
import { format } from "date-fns";

export const formatCustomFieldDate = (value: string, dateLocale: Locale) =>
  format(new Date(value), "PPp", { locale: dateLocale });
