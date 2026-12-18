export function rm(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return "RM" + v.toLocaleString("en-MY", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
export function date(d: string | Date | null | undefined, locale = "ms"): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(locale === "en" ? "en-MY" : "ms-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
}
export function dateTime(d: string | Date | null | undefined, locale = "ms"): string {
  if (!d) return "—";
  return new Date(d).toLocaleString(locale === "en" ? "en-MY" : "ms-MY", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" });
}
export function num(n: number | string | null | undefined): string {
  return Number(n ?? 0).toLocaleString("en-MY");
}
export function slugify(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
}
/** Tarikh hari ini di Malaysia (YYYY-MM-DD) */
export function todayMY(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
}
