import type { Metadata } from "next";
import Link from "next/link";
import { FiltersForm } from "@/components/Filters";
import { ProductGrid } from "@/components/ProductCard";
import { searchProducts, getMyFavouriteIds, PAGE_SIZE, type Filters } from "@/lib/data";
import { href, makeT } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("common.explore.title"), alternates: alternates(locale, "/explore") };
}

export default async function Explore({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Filters> }) {
  const { locale } = await params;
  const f = await searchParams;
  const t = makeT(locale);
  const [{ items, total }, favs, s] = await Promise.all([searchProducts(f), getMyFavouriteIds(), getSession()]);
  const page = Math.max(1, parseInt(f.page ?? "1") || 1);
  const pages = Math.ceil(total / PAGE_SIZE);
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]); u.set("page", String(p)); return `?${u}`; };
  return (
    <div className="wrap py-8">
      <h1 className="h1">{t("common.explore.title")}</h1>
      <p className="muted mb-6">{t("common.explore.results", { n: total })}</p>
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside><FiltersForm locale={locale} f={f} action={href(locale, "/explore")} /></aside>
        <div>
          <ProductGrid items={items} locale={locale} favs={favs} loggedIn={!!s.userId} empty={t("common.explore.none")} />
          {pages > 1 && (
            <nav className="mt-6 flex items-center gap-3" aria-label="pagination">
              {page > 1 && <Link className="btn btn-sm" href={qs(page - 1)}>{t("common.explore.prev")}</Link>}
              <span className="text-sm">{t("common.explore.page", { n: page })} / {pages}</span>
              {page < pages && <Link className="btn btn-sm" href={qs(page + 1)}>{t("common.explore.next")}</Link>}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
