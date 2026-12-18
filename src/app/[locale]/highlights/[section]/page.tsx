import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/ProductCard";
import { getSection, getMyFavouriteIds, SECTIONS, type Section } from "@/lib/data";
import { makeT } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; section: string }> }): Promise<Metadata> {
  const { locale, section } = await params;
  return { title: makeT(locale)(`common.highlights.${section}`), alternates: alternates(locale, `/highlights/${section}`) };
}

export default async function Highlight({ params }: { params: Promise<{ locale: string; section: string }> }) {
  const { locale, section } = await params;
  if (!(SECTIONS as readonly string[]).includes(section)) notFound();
  const t = makeT(locale);
  const [items, favs, s] = await Promise.all([getSection(section as Section, 48), getMyFavouriteIds(), getSession()]);
  return (
    <div className="wrap py-8">
      <h1 className="h1">{t(`common.highlights.${section}`)}</h1>
      <p className="muted mb-6">{t(`common.highlights.basis.${section}`)}</p>
      <ProductGrid items={items} locale={locale} favs={favs} loggedIn={!!s.userId} />
    </div>
  );
}
