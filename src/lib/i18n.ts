import msCommon from "@locales/ms/common.json";
import msSeller from "@locales/ms/seller.json";
import msAdmin from "@locales/ms/admin.json";
import msForum from "@locales/ms/forum.json";
import msAnalytics from "@locales/ms/analytics.json";
import msSupport from "@locales/ms/support.json";
import enCommon from "@locales/en/common.json";
import enSeller from "@locales/en/seller.json";
import enAdmin from "@locales/en/admin.json";
import enForum from "@locales/en/forum.json";
import enAnalytics from "@locales/en/analytics.json";
import enSupport from "@locales/en/support.json";

export const locales = ["ms", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ms"; // Bahasa Melayu ialah bahasa lalai (22)

const dictionaries = {
  ms: { common: msCommon, seller: msSeller, admin: msAdmin, forum: msForum, analytics: msAnalytics, support: msSupport },
  en: { common: enCommon, seller: enSeller, admin: enAdmin, forum: enForum, analytics: enAnalytics, support: enSupport },
};
export type Dict = (typeof dictionaries)["ms"];

export function isLocale(x: string | undefined): x is Locale {
  return !!x && (locales as readonly string[]).includes(x);
}

export function getDict(locale: string): Dict {
  return dictionaries[isLocale(locale) ? locale : defaultLocale] as Dict;
}

/** t(dict, "common.nav.explore", { n: 3 }) — kunci yang tiada dipulangkan seadanya supaya mudah dikesan. */
export function t(dict: Dict, key: string, vars?: Record<string, string | number>): string {
  const val = key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), dict);
  let s = typeof val === "string" ? val : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function makeT(locale: string) {
  const d = getDict(locale);
  return (key: string, vars?: Record<string, string | number>) => t(d, key, vars);
}
export type T = ReturnType<typeof makeT>;

/** Pilih medan dwibahasa daripada pangkalan data: pick(locale, row.name_ms, row.name_en) */
export function pick(locale: string, ms?: string | null, en?: string | null): string {
  return (locale === "en" ? en || ms : ms || en) ?? "";
}

/** Laluan dengan awalan bahasa */
export function href(locale: string, path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `/${locale}${path === "/" ? "" : path}`;
}
