import type { Metadata } from "next";
import Link from "next/link";
import { getStores, mediaUrl } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("common.brands.title"), alternates: alternates(locale, "/brands") };
}

export default async function Brands({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const stores = await getStores();
  const counts = new Map<string, number>();
  if (hasSupabaseEnv()) {
    const sb = await createClient();
    const { data } = await sb.from("products").select("seller_id").eq("status", "published").is("deleted_at", null);
    for (const r of data ?? []) counts.set(r.seller_id, (counts.get(r.seller_id) ?? 0) + 1);
  }
  return (
    <div className="wrap py-8">
      <h1 className="h1 mb-6">{t("common.brands.title")}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => (
          <Link key={s.id} href={href(locale, `/stores/${s.slug}`)} className="card flex gap-4 hover:border-gold">
            {mediaUrl(s.logo_path) ? <img src={mediaUrl(s.logo_path)!} alt="" className="h-14 w-14 rounded-full object-cover" />
              : <span className="grid h-14 w-14 flex-none place-items-center rounded-full text-warm" style={{ background: s.brand_color ?? "#173A30" }}>{s.store_name.slice(0, 2)}</span>}
            <span>
              <b className="serif block text-2xl">{s.store_name}</b>
              <span className="text-sm text-soft">{[s.district, s.city, s.state].filter(Boolean).join(", ")}</span>
              <span className="mt-1 flex flex-wrap gap-1">{s.is_verified && <span className="tag-gold">✓ {t("common.brands.verified")}</span>}<span className="tag">{t("common.brands.products", { n: counts.get(s.seller_id) ?? 0 })}</span></span>
              <span className="mt-2 line-clamp-2 block text-sm">{pick(locale, s.brand_story_ms, s.brand_story_en)}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
