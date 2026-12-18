"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export function LangSwitch({ locale, label }: { locale: string; label: string }) {
  const path = usePathname();
  const sp = useSearchParams();
  const other = locale === "en" ? "ms" : "en";
  const target = path.replace(/^\/(ms|en)(?=\/|$)/, `/${other}`) + (sp.toString() ? `?${sp}` : "");
  return <Link href={target} hrefLang={other} className="rounded-full border border-line px-3 py-1">{label}</Link>;
}
