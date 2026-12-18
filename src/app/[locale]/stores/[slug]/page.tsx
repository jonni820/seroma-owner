import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/ProductCard";
import { Tracker } from "@/components/Tracker";
import { getStores, searchProducts, getMyFavouriteIds, mediaUrl } from "@/lib/data";
import { makeT, pick } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { date } from "@/lib/format";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = (await getStores()).find((x) => x.slug === slug);
  return { title: s?.store_name ?? "SEROMA", description: s ? pick(locale, s.brand_story_ms, s.brand_story_en).slice(0, 160) : undefined, alternates: alternates(locale, `/stores/${slug}`) };
}

export default async function StorePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const t = makeT(locale);
  const store = (await getStores()).find((x) => x.slug === slug);
  if (!store) notFound();
  const [{ items }, favs, s] = await Promise.all([searchProducts({ seller: store.seller_id }), getMyFavouriteIds(), getSession()]);
  const social = Object.entries(store.social_links ?? {});
  return (
    <div>
      <Tracker storeId={store.id} />
      <div className="relative h-48 w-full overflow-hidden" style={{ background: store.brand_color ?? "#173A30" }}>
        {mediaUrl(store.banner_path) && <img src={mediaUrl(store.banner_path)!} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="wrap -mt-10 pb-10">
        <div className="card flex flex-wrap items-center gap-4">
          {mediaUrl(store.logo_path) ? <img src={mediaUrl(store.logo_path)!} alt="" className="h-20 w-20 rounded-full border-4 border-white object-cover" />
            : <span className="grid h-20 w-20 place-items-center rounded-full border-4 border-white text-2xl text-warm" style={{ background: store.brand_color ?? "#173A30" }}>{store.store_name.slice(0, 2)}</span>}
          <div className="flex-1">
            <h1 className="h1">{store.store_name}</h1>
            <p className="muted">{[store.district, store.city, store.state].filter(Boolean).join(", ")} · {t("common.store.joined", { d: date(store.joined_at, locale) })}</p>
            {store.is_verified && <span className="tag-gold mt-1">✓ {t("common.brands.verified")}</span>}
          </div>
          <div className="flex flex-wrap gap-2">{social.map(([k, v]) => <a key={k} className="chip" href={v.startsWith("http") ? v : `https://${k === "instagram" ? "instagram.com/" + v.replace("@", "") : k === "tiktok" ? "tiktok.com/@" + v.replace("@", "") : v}`} target="_blank" rel="noopener noreferrer nofollow">{k}</a>)}</div>
        </div>
        {(store.brand_story_ms || store.brand_story_en) && <section className="mt-8 max-w-3xl"><h2 className="h2">{t("common.store.story")}</h2><p className="whitespace-pre-line">{pick(locale, store.brand_story_ms, store.brand_story_en)}</p></section>}
        <section className="mt-8"><h2 className="h2 mb-4">{t("common.store.products")}</h2><ProductGrid items={items} locale={locale} favs={favs} loggedIn={!!s.userId} /></section>
      </div>
    </div>
  );
}
