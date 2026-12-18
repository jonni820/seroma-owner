import Link from "next/link";
import { ProductGrid } from "@/components/ProductCard";
import { searchProducts, getMyFavouriteIds } from "@/lib/data";
import { href, makeT } from "@/lib/i18n";
import { requireUser } from "@/lib/auth";

export default async function Favourites({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireUser(locale, "/favourites");
  const t = makeT(locale);
  const favs = await getMyFavouriteIds();
  const ids = [...favs];
  const { items } = ids.length ? await searchProducts({ ids: ids.join(",") }) : { items: [] };
  return (
    <div className="wrap py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">{t("common.fav.title")}</h1>
        {items.length > 1 && <Link className="btn" href={href(locale, `/compare?ids=${items.slice(0, 4).map((p) => p.id).join(",")}`)}>{t("common.fav.compareAll")}</Link>}
      </div>
      <ProductGrid items={items} locale={locale} favs={favs} loggedIn empty={t("common.fav.empty")} />
    </div>
  );
}
