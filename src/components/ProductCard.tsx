import Link from "next/link";
import { Bottle } from "./Bottle";
import { FavButton } from "./FavButton";
import { CompareToggle } from "./CompareToggle";
import { mediaUrl, type ProductCardData } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { rm, num } from "@/lib/format";

export function ProductCard({ p, locale, fav, loggedIn }: { p: ProductCardData; locale: string; fav?: boolean; loggedIn?: boolean }) {
  const t = makeT(locale);
  const img = mediaUrl(p.image);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <Link href={href(locale, `/products/${p.slug}`)} className="block aspect-[4/5] bg-beige/50 p-4">
        {img ? <img src={img} alt={p.name} className="h-full w-full object-cover" loading="lazy" /> : <Bottle color={p.store?.brand_color ?? "#173A30"} label={p.store?.store_name ?? p.name} className="mx-auto h-full" />}
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-xs uppercase tracking-wide text-soft">{p.store?.store_name}</p>
        <Link href={href(locale, `/products/${p.slug}`)} className="serif text-xl leading-tight hover:underline">{p.name}</Link>
        <p className="text-sm text-soft">{p.family ? pick(locale, p.family.name_ms, p.family.name_en) : ""} · {p.concentration} · {p.size_ml}ml</p>
        <p className="font-medium">{rm(p.price)}</p>
        <p className="text-xs text-soft">{p.store ? `${p.store.city}, ${p.store.state}` : ""}</p>
        <div className="mt-1 flex flex-wrap gap-1 text-xs">
          {p.verified_units > 0 && <span className="tag-gold" title={t("common.product.verifiedSalesNote")}>✓ {t("common.product.units", { n: num(p.verified_units) })}</span>}
          {p.avg_rating != null && <span className="tag">★ {p.avg_rating}</span>}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <FavButton productId={p.id} initial={!!fav} count={p.favourite_count} loggedIn={!!loggedIn} locale={locale} />
          <CompareToggle id={p.id} label={t("common.product.addCompare")} activeLabel={t("common.product.inCompare")} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ items, locale, favs, loggedIn, empty }: { items: ProductCardData[]; locale: string; favs?: Set<string>; loggedIn?: boolean; empty?: string }) {
  if (!items.length) return <p className="muted">{empty ?? makeT(locale)("common.home.empty")}</p>;
  return <div className="grid-cards">{items.map((p) => <ProductCard key={p.id} p={p} locale={locale} fav={favs?.has(p.id)} loggedIn={loggedIn} />)}</div>;
}
