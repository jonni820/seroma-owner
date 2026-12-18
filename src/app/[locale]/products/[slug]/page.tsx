import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bottle } from "@/components/Bottle";
import { FavButton } from "@/components/FavButton";
import { CompareToggle } from "@/components/CompareToggle";
import { ShareButton } from "@/components/ShareButton";
import { ProductGrid } from "@/components/ProductCard";
import { Tracker } from "@/components/Tracker";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Stars } from "@/components/ui";
import { hydrate, mediaUrl, searchProducts, getMyFavouriteIds } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth";
import { rm, num, date } from "@/lib/format";
import { alternates } from "@/lib/seo";
import { submitReview, reportReview, respondToReview } from "@/app/actions/public";

async function load(slug: string) {
  if (!hasSupabaseEnv()) return null;
  const sb = await createClient();
  const { data } = await sb.from("products").select(`id, slug, name, price, size_ml, concentration, gender, published_at, seller_id, status, description_ms, description_en,
    characteristics, in_stock, whatsapp_url, external_url, family_id, family:fragrance_families(slug,name_ms,name_en), category:categories(name_ms,name_en),
    images:product_images(path,sort), variants:product_variants(size_ml,price), pn:product_fragrance_notes(fragrance_notes(name,tier,sort)),
    pu:product_usage_categories(recommended_usage_categories(slug,name_ms,name_en)), perf:product_performance_attributes(attribute,value,source)`).eq("slug", slug).maybeSingle();
  return data as unknown as null | (Parameters<typeof hydrate>[0][number] & {
    status: string; description_ms: string | null; description_en: string | null; characteristics: string[]; in_stock: boolean;
    whatsapp_url: string | null; external_url: string | null; family_id: string | null; category: { name_ms: string; name_en: string } | null;
    variants: { size_ml: number; price: number }[]; pn: { fragrance_notes: { name: string; tier: string; sort: number } }[];
    pu: { recommended_usage_categories: { slug: string; name_ms: string; name_en: string } }[]; perf: { attribute: string; value: string; source: string }[];
  });
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug);
  if (!p) return {};
  const desc = pick(locale, p.description_ms, p.description_en).slice(0, 160);
  const img = mediaUrl(p.images?.[0]?.path);
  return { title: p.name, description: desc, alternates: alternates(locale, `/products/${slug}`), openGraph: { title: p.name, description: desc, images: img ? [img] : undefined } };
}

export default async function ProductPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const t = makeT(locale);
  const raw = await load(slug);
  if (!raw) notFound();
  const [p] = await hydrate([raw]);
  const s = await getSession();
  const favs = await getMyFavouriteIds();
  const sb = await createClient();
  const { data: reviews } = await sb.from("product_reviews").select("id, user_id, rating, body, experience, image_path, seller_response, created_at, status").eq("product_id", p.id).in("status", ["published", "reported"]).order("created_at", { ascending: false }).limit(50);
  const { data: names } = await sb.from("public_profiles").select("id, display_name").in("id", (reviews ?? []).map((r) => r.user_id));
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.display_name]));
  const isOwner = !!s.sellerId && s.sellerId === p.seller_id;
  const myReview = (reviews ?? []).some((r) => r.user_id === s.userId);
  const related = (await searchProducts({ family: (raw.family as unknown as { slug: string } | null)?.slug })).items.filter((x) => x.id !== p.id).slice(0, 4);
  const tiers = ["top", "middle", "base"] as const;
  const notes = (tier: string) => raw.pn.filter((x) => x.fragrance_notes.tier === tier).sort((a, b) => a.fragrance_notes.sort - b.fragrance_notes.sort).map((x) => x.fragrance_notes.name);
  const imgs = (raw.images ?? []).slice().sort((a, b) => a.sort - b.sort);
  return (
    <div className="wrap py-8">
      <Tracker productId={p.id} />
      {raw.status !== "published" && <p className="notice mb-4">{t(`common.status.${raw.status}`)}</p>}
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <div className="aspect-square rounded-2xl bg-beige/50 p-6">
            {imgs[0] ? <img src={mediaUrl(imgs[0].path)!} alt={p.name} className="h-full w-full object-contain" /> : <Bottle color={p.store?.brand_color ?? undefined} label={p.store?.store_name ?? p.name} className="mx-auto h-full" />}
          </div>
          {imgs.length > 1 && <div className="mt-2 grid grid-cols-4 gap-2">{imgs.slice(1).map((i) => <img key={i.path} src={mediaUrl(i.path)!} alt="" className="aspect-square rounded-xl object-cover" />)}</div>}
        </div>
        <div>
          {p.store && <Link href={href(locale, `/stores/${p.store.slug}`)} className="text-sm uppercase tracking-wide text-soft hover:underline">{p.store.store_name}</Link>}
          <h1 className="h1">{p.name}</h1>
          <p className="mt-1 text-2xl">{rm(p.price)} <span className="text-base text-soft">· {p.size_ml}ml · {p.concentration}</span></p>
          {raw.variants.length > 1 && <p className="mt-1 text-sm">{t("common.product.variants")}: {raw.variants.sort((a, b) => a.size_ml - b.size_ml).map((v) => `${v.size_ml}ml ${rm(v.price)}`).join(" · ")}</p>}
          <p className="mt-2 text-sm">{raw.in_stock ? <span className="tag-ok">{t("common.product.inStock")}</span> : <span className="tag-bad">{t("common.product.outOfStock")}</span>}
            {p.store && <span className="ml-2 text-soft">📍 {[p.store.district, p.store.city, p.store.state].filter(Boolean).join(", ")}</span>}</p>
          <div className="mt-4 rounded-2xl border border-gold/60 bg-gold/10 p-4">
            <p className="font-medium">✓ {t("common.product.verifiedSales")}: {t("common.product.units", { n: num(p.verified_units) })}</p>
            <p className="mt-1 text-xs text-soft">{t("common.product.verifiedSalesNote")}</p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {raw.whatsapp_url && <a href={`/api/v1/go?p=${p.id}&k=whatsapp`} className="btn-primary" rel="nofollow">💬 {t("common.product.whatsapp")}</a>}
            {raw.external_url && <a href={`/api/v1/go?p=${p.id}&k=external`} className="btn" rel="nofollow noopener" target="_blank">↗ {t("common.product.external")}</a>}
          </div>
          <p className="mt-2 text-xs text-soft">{t("common.product.buyNote")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <FavButton productId={p.id} initial={favs.has(p.id)} count={p.favourite_count} loggedIn={!!s.userId} locale={locale} />
            <CompareToggle id={p.id} label={t("common.product.addCompare")} activeLabel={t("common.product.inCompare")} />
            <ShareButton label={t("common.product.share")} copied={t("common.product.copied")} title={p.name} />
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-soft">{t("common.product.family")}</dt><dd>{p.family ? pick(locale, p.family.name_ms, p.family.name_en) : "—"}</dd>
            <dt className="text-soft">{t("common.product.gender")}</dt><dd>{t(`common.gender.${p.gender}`)}</dd>
            {raw.category && <><dt className="text-soft">{t("common.categories.types")}</dt><dd>{pick(locale, raw.category.name_ms, raw.category.name_en)}</dd></>}
            {raw.characteristics.length > 0 && <><dt className="text-soft">{t("common.product.characteristics")}</dt><dd>{raw.characteristics.join(", ")}</dd></>}
            <dt className="text-soft">{t("common.product.usage")}</dt><dd>{raw.pu.map((u) => pick(locale, u.recommended_usage_categories.name_ms, u.recommended_usage_categories.name_en)).join(", ") || "—"}</dd>
          </dl>
        </div>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        <section className="card md:col-span-2"><h2 className="h2">{t("common.product.description")}</h2>
          <p className="whitespace-pre-line">{pick(locale, raw.description_ms, raw.description_en) || "—"}</p></section>
        <section className="card"><h2 className="h2">{t("common.product.notes")}</h2>
          {tiers.map((tier) => <div key={tier} className="mb-3"><p className="text-sm text-soft">{t(`common.product.${tier}`)}</p><div className="flex flex-wrap gap-1">{notes(tier).map((n) => <Link key={n} href={href(locale, `/explore?${tier}=${encodeURIComponent(n)}`)} className="chip">{n}</Link>)}{!notes(tier).length && "—"}</div></div>)}
        </section>
        <section className="card md:col-span-3"><h2 className="h2">{t("common.product.performance")}</h2>
          <div className="grid gap-3 sm:grid-cols-3">{["longevity", "sillage", "projection"].map((a) => {
            const v = raw.perf.find((x) => x.attribute === a);
            return <div key={a}><p className="text-sm text-soft">{t(`common.product.${a}`)}</p><p className="font-medium">{v?.value ?? "—"}</p>{v && <p className="text-xs text-soft">{t(`common.perfSource.${v.source}`)}</p>}</div>;
          })}</div></section>
      </div>

      <section className="mt-10" id="reviews">
        <h2 className="h2">{t("common.product.reviews")} {p.avg_rating != null && <span className="text-xl"><Stars n={p.avg_rating} /> {p.avg_rating} ({p.review_count})</span>}</h2>
        <p className="mb-4 text-xs text-soft">{t("common.product.reviewNote")}</p>
        {!reviews?.length && <p className="muted">{t("common.product.noReviews")}</p>}
        <ul className="space-y-3">{(reviews ?? []).map((r) => (
          <li key={r.id} className="card">
            <div className="flex flex-wrap items-center justify-between gap-2"><span><Stars n={r.rating} /> <b className="ml-2">{nameOf.get(r.user_id) ?? "—"}</b></span><span className="text-xs text-soft">{date(r.created_at, locale)}</span></div>
            {r.experience && <p className="text-sm text-soft">{r.experience}</p>}
            <p className="mt-1">{r.body}</p>
            {r.image_path && <img src={mediaUrl(r.image_path)!} alt="" className="mt-2 h-32 rounded-xl object-cover" />}
            {r.seller_response && <div className="mt-3 rounded-xl bg-beige/60 p-3 text-sm"><b>{t("common.product.sellerResponse")}:</b> {r.seller_response}</div>}
            <div className="mt-2 flex flex-wrap gap-3">
              {isOwner && !r.seller_response && (
                <ActionForm action={respondToReview} className="flex w-full gap-2"><input type="hidden" name="review_id" value={r.id} />
                  <input name="response" className="input" placeholder={t("common.product.respond")} required maxLength={2000} /><SubmitButton className="btn btn-sm">{t("common.common.submit")}</SubmitButton></ActionForm>)}
              {s.userId && r.user_id !== s.userId && (
                <details className="text-sm"><summary className="cursor-pointer text-soft">{t("common.product.report")}</summary>
                  <ActionForm action={reportReview} className="mt-2 flex gap-2"><input type="hidden" name="review_id" value={r.id} />
                    <input name="reason" className="input" placeholder={t("forum.reportReason")} required maxLength={300} /><SubmitButton className="btn btn-sm">{t("common.common.submit")}</SubmitButton></ActionForm></details>)}
            </div>
          </li>))}</ul>
        {s.userId && !isOwner && !myReview && (
          <div className="card mt-6"><h3 className="serif text-2xl">{t("common.product.writeReview")}</h3>
            <ActionForm action={submitReview}><input type="hidden" name="product_id" value={p.id} />
              <div className="field"><label className="label" htmlFor="rating">{t("common.product.rating")}</label>
                <select id="rating" name="rating" className="input" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</select></div>
              <div className="field"><label className="label" htmlFor="body">{t("common.product.yourReview")}</label><textarea id="body" name="body" className="input min-h-24" required minLength={4} maxLength={3000} /></div>
              <div className="field"><label className="label" htmlFor="experience">{t("common.product.experience")}</label><input id="experience" name="experience" className="input" maxLength={200} /></div>
              <div className="field"><label className="label" htmlFor="image">{t("forum.image")}</label><input id="image" name="image" type="file" accept="image/jpeg,image/png,image/webp" /></div>
              <SubmitButton>{t("common.product.submitReview")}</SubmitButton></ActionForm></div>)}
        {!s.userId && <p className="mt-4"><Link className="underline" href={href(locale, `/login?next=/products/${slug}`)}>{t("common.product.loginToReview")}</Link></p>}
      </section>

      {related.length > 0 && <section className="mt-12"><h2 className="h2 mb-4">{t("common.product.related")}</h2><ProductGrid items={related} locale={locale} favs={favs} loggedIn={!!s.userId} /></section>}
    </div>
  );
}
