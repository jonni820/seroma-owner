import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const statics = ["", "/explore", "/brands", "/categories", "/find", "/forum", "/announcements", "/about", "/how-it-works", "/become-seller", "/contact", "/faq", "/terms", "/privacy",
    "/highlights/best_sellers", "/highlights/community_favourites", "/highlights/trending", "/highlights/most_viewed", "/highlights/new_arrivals", "/highlights/editors_picks", "/highlights/hidden_gems", "/highlights/best_value"];
  const entry = (p: string, lastModified?: string) => ({ url: `${site}/ms${p}`, lastModified, alternates: { languages: { ms: `${site}/ms${p}`, en: `${site}/en${p}` } } });
  const out: MetadataRoute.Sitemap = statics.map((p) => entry(p));
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    const [{ data: products }, { data: stores }] = await Promise.all([
      sb.from("products").select("slug, updated_at").eq("status", "published").limit(5000),
      sb.from("public_stores").select("slug").limit(2000),
    ]);
    for (const p of products ?? []) out.push(entry(`/products/${p.slug}`, p.updated_at));
    for (const s of stores ?? []) out.push(entry(`/stores/${s.slug}`));
  }
  return out;
}
