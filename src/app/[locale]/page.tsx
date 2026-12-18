import Link from "next/link";
import { Bottle } from "@/components/Bottle";
import { ProductGrid } from "@/components/ProductCard";
import { SectionHead } from "@/components/ui";
import { getSection, getStores, getTaxonomy, getMyFavouriteIds, mediaUrl, type Section } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { date } from "@/lib/format";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const s = await getSession();
  const favs = await getMyFavouriteIds();

  let sections: { key: string; enabled: boolean }[] = [];
  type Banner = { id: string; cta_url: string | null; t: { locale: string; title: string; body: string }[] };
  let banner = null as Banner | null;
  let posts: { id: string; title: string; created_at: string }[] = [];
  let spotlight: { title_ms: string; title_en: string; body_ms: string | null; body_en: string | null; store_id: string | null } | null = null;
  if (hasSupabaseEnv()) {
    const sb = await createClient();
    const [hs, an, fp, sp] = await Promise.all([
      sb.from("homepage_section_settings").select("key, enabled").order("sort"),
      sb.from("announcements").select("id, cta_url, t:announcement_translations(locale,title,body)").eq("show_homepage_banner", true).order("pinned", { ascending: false }).order("priority", { ascending: false }).limit(1).maybeSingle(),
      sb.from("forum_posts").select("id, title, created_at").eq("status", "published").order("created_at", { ascending: false }).limit(4),
      sb.from("marketing_campaigns").select("title_ms, title_en, body_ms, body_en, store_id").eq("kind", "seller_spotlight").limit(1).maybeSingle(),
    ]);
    sections = hs.data ?? [];
    banner = an.data as Banner | null;
    posts = fp.data ?? [];
    spotlight = sp.data;
  }
  const on = (k: string) => !sections.length || sections.find((x) => x.key === k)?.enabled !== false;
  const order = sections.length ? sections.map((x) => x.key) : [];
  const stores = await getStores();
  const tax = await getTaxonomy();
  const productSections: Section[] = ["best_sellers", "community_favourites", "trending", "new_arrivals", "hidden_gems", "editors_picks"];
  const data = Object.fromEntries(await Promise.all(productSections.filter(on).map(async (k) => [k, await getSection(k, 8)] as const)));
  const bt = banner?.t?.find((x) => x.locale === locale) ?? banner?.t?.[0];
  const spotStore = spotlight?.store_id ? stores.find((x) => x.id === spotlight!.store_id) : stores[0];

  const blocks: Record<string, React.ReactNode> = {
    hero: (
      <section className="bg-emerald text-warm">
        <div className="wrap grid items-center gap-8 py-14 md:grid-cols-2">
          <div>
            <p className="text-sm tracking-[0.3em] text-gold">{t("common.brand.slogan")}</p>
            <h1 className="h1 mt-3">{t("common.home.heroTitle")}</h1>
            <p className="mt-4 max-w-lg opacity-90">{t("common.home.heroText")}</p>
            {on("search") && (
              <form action={L("/explore")} className="mt-6 flex max-w-lg gap-2" role="search">
                <label htmlFor="hq" className="sr-only">{t("common.home.search")}</label>
                <input id="hq" name="q" className="input text-ink" placeholder={t("common.home.searchPlaceholder")} />
                <button className="btn-gold">{t("common.home.search")}</button>
              </form>
            )}
          </div>
          <div className="mx-auto flex items-end gap-2" aria-hidden>
            <Bottle color="#5A2F3A" label="KA" className="h-40" /><Bottle color="#3B2A1E" label="GL" className="h-56" /><Bottle color="#C5A477" label="MC" className="h-40" />
          </div>
        </div>
      </section>
    ),
    announcement_banner: bt ? (
      <div className="wrap mt-6"><div className="notice flex flex-wrap items-center justify-between gap-3"><div><b>{bt.title}</b><p className="mt-1">{bt.body}</p></div>
        <Link href={banner?.cta_url || L("/announcements")} className="btn btn-sm">{t("common.ann.more")}</Link></div></div>
    ) : null,
    find_your_fragrance: (
      <section className="wrap mt-12"><div className="card flex flex-wrap items-center justify-between gap-4 bg-beige/50">
        <div><h2 className="h2">{t("common.find.title")}</h2><p className="muted">{t("common.home.findText")}</p></div>
        <Link href={L("/find")} className="btn-primary">{t("common.home.findCta")}</Link></div></section>
    ),
    explore_notes: (
      <section className="wrap mt-12"><SectionHead title={t("common.home.exploreNotes")} more={L("/categories")} moreLabel={t("common.home.viewAll")} />
        <div className="flex flex-wrap gap-2">{tax.notes.map((n) => <Link key={n.id} className="chip" href={L(`/explore?${n.tier}=${encodeURIComponent(n.name)}`)}>{n.name}</Link>)}</div></section>
    ),
    explore_occasion: (
      <section className="wrap mt-12"><SectionHead title={t("common.home.exploreOccasion")} />
        <div className="flex flex-wrap gap-2">{tax.usage.map((u) => <Link key={u.id} className="chip" href={L(`/explore?usage=${u.slug}`)}>{pick(locale, u.name_ms, u.name_en)}</Link>)}</div></section>
    ),
    local_brands: (
      <section className="wrap mt-12"><SectionHead title={t("common.home.localBrands")} more={L("/brands")} moreLabel={t("common.home.viewAll")} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{stores.slice(0, 8).map((st) => (
          <Link key={st.id} href={L(`/stores/${st.slug}`)} className="card flex items-center gap-3 p-3 hover:border-gold">
            {mediaUrl(st.logo_path) ? <img src={mediaUrl(st.logo_path)!} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-full text-sm text-warm" style={{ background: st.brand_color ?? "#173A30" }}>{st.store_name.slice(0, 2)}</span>}
            <span><b className="block text-sm">{st.store_name}</b><span className="text-xs text-soft">{st.state}</span></span></Link>))}</div></section>
    ),
    forum: (
      <section className="wrap mt-12"><SectionHead title={t("common.home.forum")} more={L("/forum")} moreLabel={t("common.home.viewAll")} />
        <ul className="grid gap-3 sm:grid-cols-2">{posts.map((p) => <li key={p.id} className="card p-4"><Link href={L(`/forum/${p.id}`)} className="font-medium hover:underline">{p.title}</Link><p className="text-xs text-soft">{date(p.created_at, locale)}</p></li>)}</ul></section>
    ),
    seller_spotlight: spotStore ? (
      <section className="wrap mt-12"><div className="card grid gap-4 md:grid-cols-[1fr_2fr]" style={{ borderColor: spotStore.brand_color ?? undefined }}>
        <div className="grid min-h-32 place-items-center rounded-xl text-warm" style={{ background: spotStore.brand_color ?? "#173A30" }}><span className="serif text-3xl">{spotStore.store_name}</span></div>
        <div><p className="text-sm text-gold">{t("common.home.spotlight")}</p><h3 className="serif text-3xl">{spotlight ? pick(locale, spotlight.title_ms, spotlight.title_en) : spotStore.store_name}</h3>
          <p className="muted mt-2">{spotlight ? pick(locale, spotlight.body_ms, spotlight.body_en) : pick(locale, spotStore.brand_story_ms, spotStore.brand_story_en)}</p>
          <Link href={L(`/stores/${spotStore.slug}`)} className="btn mt-3">{t("common.home.viewAll")}</Link></div></div></section>
    ) : null,
    become_seller: (
      <section className="wrap mt-12"><div className="card flex flex-wrap items-center justify-between gap-4 bg-emerald text-warm">
        <div><h2 className="h2">{t("common.home.sellerCtaTitle")}</h2><p className="opacity-90">{t("common.home.sellerCtaText")}</p></div>
        <Link href={L("/become-seller")} className="btn-gold">{t("common.nav.becomeSeller")}</Link></div></section>
    ),
  };
  for (const k of productSections) {
    if (!data[k]) continue;
    blocks[k] = (
      <section className="wrap mt-12">
        <SectionHead title={t(`common.highlights.${k}`)} sub={t(`common.highlights.basis.${k}`)} more={L(`/highlights/${k}`)} moreLabel={t("common.home.viewAll")} />
        <ProductGrid items={data[k]!.slice(0, 4)} locale={locale} favs={favs} loggedIn={!!s.userId} />
      </section>
    );
  }
  const keys = order.length ? order : Object.keys(blocks);
  return <>{keys.filter((k) => k !== "search" && on(k)).map((k) => <div key={k}>{blocks[k]}</div>)}</>;
}
