import "server-only";
import { cache } from "react";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";

export type Store = {
  id: string; seller_id: string; store_name: string; slug: string; logo_path: string | null; banner_path: string | null;
  brand_color: string | null; state: string; city: string; district: string | null; brand_story_ms: string | null;
  brand_story_en: string | null; social_links: Record<string, string> | null; is_verified: boolean; joined_at: string;
};
export type ProductCardData = {
  id: string; slug: string; name: string; price: number; size_ml: number; concentration: string; gender: string;
  published_at: string | null; seller_id: string; family: { name_ms: string; name_en: string } | null;
  image: string | null; store: Store | null; verified_units: number; favourite_count: number; avg_rating: number | null; review_count: number;
};

export const PUBLIC_MEDIA = "public-media";
export function mediaUrl(path: string | null | undefined, bucket = PUBLIC_MEDIA): string | null {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}

const CARD_SELECT = "id, slug, name, price, size_ml, concentration, gender, published_at, seller_id, family:fragrance_families(name_ms,name_en), images:product_images(path,sort)";

export const getStores = cache(async (): Promise<Store[]> => {
  if (!hasSupabaseEnv()) return [];
  const sb = await createClient();
  const { data } = await sb.from("public_stores").select("*").order("store_name");
  return (data ?? []) as Store[];
});

export const getTaxonomy = cache(async () => {
  if (!hasSupabaseEnv()) return { families: [], notes: [], usage: [], categories: [] };
  const sb = await createClient();
  const [f, n, u, c] = await Promise.all([
    sb.from("fragrance_families").select("id, slug, name_ms, name_en").eq("is_active", true).order("sort"),
    sb.from("fragrance_notes").select("id, name, tier").eq("is_active", true).order("tier").order("sort"),
    sb.from("recommended_usage_categories").select("id, slug, name_ms, name_en").order("sort"),
    sb.from("categories").select("id, slug, name_ms, name_en").order("sort"),
  ]);
  return {
    families: (f.data ?? []) as { id: string; slug: string; name_ms: string; name_en: string }[],
    notes: (n.data ?? []) as { id: string; name: string; tier: "top" | "middle" | "base" }[],
    usage: (u.data ?? []) as { id: string; slug: string; name_ms: string; name_en: string }[],
    categories: (c.data ?? []) as { id: string; slug: string; name_ms: string; name_en: string }[],
  };
});

type RawProduct = {
  id: string; slug: string; name: string; price: number; size_ml: number; concentration: string; gender: string;
  published_at: string | null; seller_id: string; family: unknown; images: { path: string; sort: number }[] | null;
};

/** Lengkapkan produk dengan kedai awam & statistik (jualan diluluskan sahaja). */
export async function hydrate(rows: RawProduct[]): Promise<ProductCardData[]> {
  if (!rows.length) return [];
  const sb = await createClient();
  const stores = await getStores();
  const byseller = new Map(stores.map((s) => [s.seller_id, s]));
  const { data: stats } = await sb.from("product_public_stats").select("*").in("product_id", rows.map((r) => r.id));
  const st = new Map((stats ?? []).map((s) => [s.product_id as string, s]));
  return rows.map((r) => {
    const s = st.get(r.id);
    const imgs = (r.images ?? []).slice().sort((a, b) => a.sort - b.sort);
    return {
      ...r,
      price: Number(r.price),
      family: (Array.isArray(r.family) ? r.family[0] : r.family) as ProductCardData["family"],
      image: imgs[0]?.path ?? null,
      store: byseller.get(r.seller_id) ?? null,
      verified_units: Number(s?.verified_units ?? 0),
      favourite_count: Number(s?.favourite_count ?? 0),
      avg_rating: s?.avg_rating != null ? Number(s.avg_rating) : null,
      review_count: Number(s?.review_count ?? 0),
    };
  });
}

export type Filters = {
  q?: string; family?: string; top?: string; middle?: string; base?: string; usage?: string; conc?: string;
  state?: string; gender?: string; min?: string; max?: string; size?: string; sort?: string; page?: string; seller?: string; ids?: string;
};
export const PAGE_SIZE = 24;

function clean(s?: string) {
  return (s ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
}

export async function searchProducts(f: Filters): Promise<{ items: ProductCardData[]; total: number }> {
  if (!hasSupabaseEnv()) return { items: [], total: 0 };
  const sb = await createClient();
  let restrict: string[] | null = null;
  const intersect = (ids: string[]) => { restrict = restrict ? restrict.filter((x) => ids.includes(x)) : ids; };

  for (const noteName of [f.top, f.middle, f.base].filter(Boolean) as string[]) {
    const { data } = await sb.from("product_fragrance_notes").select("product_id, fragrance_notes!inner(name)").eq("fragrance_notes.name", noteName);
    intersect((data ?? []).map((d) => d.product_id as string));
  }
  if (f.usage) {
    const { data } = await sb.from("product_usage_categories").select("product_id, recommended_usage_categories!inner(slug)").eq("recommended_usage_categories.slug", f.usage);
    intersect((data ?? []).map((d) => d.product_id as string));
  }
  if (f.ids) intersect(f.ids.split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)));

  let query = sb.from("products").select(CARD_SELECT, { count: "exact" }).eq("status", "published").is("deleted_at", null);
  if (restrict) query = query.in("id", (restrict as string[]).length ? restrict : ["00000000-0000-0000-0000-000000000000"]);
  const q = clean(f.q);
  if (q) {
    const stores = (await getStores()).filter((s) => s.store_name.toLowerCase().includes(q.toLowerCase())).map((s) => s.seller_id);
    query = query.or([`name.ilike.%${q}%`, `description_ms.ilike.%${q}%`, `description_en.ilike.%${q}%`, ...(stores.length ? [`seller_id.in.(${stores.join(",")})`] : [])].join(","));
  }
  if (f.family) {
    const { data } = await sb.from("fragrance_families").select("id").eq("slug", f.family).maybeSingle();
    query = query.eq("family_id", data?.id ?? "00000000-0000-0000-0000-000000000000");
  }
  if (f.conc) query = query.eq("concentration", f.conc);
  if (f.gender && ["men", "women", "unisex"].includes(f.gender)) query = query.eq("gender", f.gender);
  if (f.min && !isNaN(+f.min)) query = query.gte("price", +f.min);
  if (f.max && !isNaN(+f.max)) query = query.lte("price", +f.max);
  if (f.size && !isNaN(+f.size)) query = query.eq("size_ml", +f.size);
  if (f.seller) query = query.eq("seller_id", f.seller);
  if (f.state) {
    const sellers = (await getStores()).filter((s) => s.state === f.state).map((s) => s.seller_id);
    query = query.in("seller_id", sellers.length ? sellers : ["00000000-0000-0000-0000-000000000000"]);
  }
  switch (f.sort) {
    case "price_asc": query = query.order("price", { ascending: true }); break;
    case "price_desc": query = query.order("price", { ascending: false }); break;
    case "name": query = query.order("name"); break;
    default: query = query.order("published_at", { ascending: false, nullsFirst: false });
  }
  const page = Math.max(1, parseInt(f.page ?? "1") || 1);
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const { data, count } = await query;
  return { items: await hydrate((data ?? []) as RawProduct[]), total: count ?? 0 };
}

export const SECTIONS = ["best_sellers", "community_favourites", "trending", "most_viewed", "new_arrivals", "editors_picks", "hidden_gems", "best_value"] as const;
export type Section = (typeof SECTIONS)[number];

/** Produk mengikut bahagian sorotan (7.x). Setiap bahagian guna asas tersendiri. */
export async function getSection(section: Section, limit = 8): Promise<ProductCardData[]> {
  if (!hasSupabaseEnv()) return [];
  const sb = await createClient();
  if (section === "new_arrivals") {
    const { data } = await sb.from("products").select(CARD_SELECT).eq("status", "published").is("deleted_at", null)
      .order("published_at", { ascending: false }).limit(limit);
    return hydrate((data ?? []) as RawProduct[]);
  }
  if (section === "editors_picks") {
    const { data } = await sb.from("products").select(CARD_SELECT).eq("status", "published").eq("editor_pick", true).is("deleted_at", null).limit(limit);
    return hydrate((data ?? []) as RawProduct[]);
  }
  const { data: ranks } = await sb.from("product_discovery_rankings").select("product_id, rank").eq("section", section).order("rank").limit(limit);
  const ids = (ranks ?? []).map((r) => r.product_id as string);
  if (!ids.length) return [];
  const { data } = await sb.from("products").select(CARD_SELECT).in("id", ids);
  const items = await hydrate((data ?? []) as RawProduct[]);
  return ids.map((id) => items.find((p) => p.id === id)).filter(Boolean) as ProductCardData[];
}

export async function getMyFavouriteIds(): Promise<Set<string>> {
  if (!hasSupabaseEnv()) return new Set();
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new Set();
  const { data } = await sb.from("product_favourites").select("product_id").eq("user_id", user.id);
  return new Set((data ?? []).map((d) => d.product_id as string));
}

export const MY_STATES = ["Johor", "Kedah", "Kelantan", "Melaka", "Negeri Sembilan", "Pahang", "Perak", "Perlis", "Pulau Pinang", "Sabah",
  "Sarawak", "Selangor", "Terengganu", "W.P. Kuala Lumpur", "W.P. Putrajaya", "W.P. Labuan"];
export const CONCENTRATIONS = ["EDC", "EDT", "EDP", "Extrait de Parfum"];
