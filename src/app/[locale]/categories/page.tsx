import type { Metadata } from "next";
import Link from "next/link";
import { getTaxonomy } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("common.categories.title"), alternates: alternates(locale, "/categories") };
}

export default async function Categories({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const tax = await getTaxonomy();
  const tiers = [["top", t("common.product.top")], ["middle", t("common.product.middle")], ["base", t("common.product.base")]] as const;
  return (
    <div className="wrap py-8">
      <h1 className="h1 mb-6">{t("common.categories.title")}</h1>
      <h2 className="h2 mt-8 mb-3">{t("common.categories.families")}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{tax.families.map((f) => <Link key={f.id} href={L(`/explore?family=${f.slug}`)} className="card p-4 hover:border-gold"><span className="serif text-xl">{pick(locale, f.name_ms, f.name_en)}</span></Link>)}</div>
      <h2 className="h2 mt-10 mb-3">{t("common.categories.notes")}</h2>
      {tiers.map(([tier, label]) => (
        <div key={tier} className="mb-4"><p className="mb-2 font-medium">{label}</p>
          <div className="flex flex-wrap gap-2">{tax.notes.filter((n) => n.tier === tier).map((n) => <Link key={n.id} className="chip" href={L(`/explore?${tier}=${encodeURIComponent(n.name)}`)}>{n.name}</Link>)}</div></div>
      ))}
      <h2 className="h2 mt-10 mb-3">{t("common.categories.occasions")}</h2>
      <div className="flex flex-wrap gap-2">{tax.usage.map((u) => <Link key={u.id} className="chip" href={L(`/explore?usage=${u.slug}`)}>{pick(locale, u.name_ms, u.name_en)}</Link>)}</div>
    </div>
  );
}
