import type { Metadata } from "next";
import Link from "next/link";
import { Bottle } from "@/components/Bottle";
import { CompareClear } from "@/components/CompareClear";
import { hydrate, mediaUrl } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { rm, num } from "@/lib/format";

export const metadata: Metadata = { robots: { index: false } };

export default async function Compare({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ ids?: string }> }) {
  const { locale } = await params;
  const { ids } = await searchParams;
  const t = makeT(locale);
  const list = (ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 4);
  type Row = Parameters<typeof hydrate>[0][number] & { pn: { fragrance_notes: { name: string; tier: string } }[]; pu: { recommended_usage_categories: { name_ms: string; name_en: string } }[] };
  let rows: Row[] = [];
  if (list.length && hasSupabaseEnv()) {
    const sb = await createClient();
    const { data } = await sb.from("products").select("id, slug, name, price, size_ml, concentration, gender, published_at, seller_id, family:fragrance_families(name_ms,name_en), images:product_images(path,sort), pn:product_fragrance_notes(fragrance_notes(name,tier)), pu:product_usage_categories(recommended_usage_categories(name_ms,name_en))").in("id", list);
    rows = (data ?? []) as unknown as Row[];
  }
  const items = await hydrate(rows);
  const notesOf = (r: Row, tier: string) => r.pn.filter((x) => x.fragrance_notes.tier === tier).map((x) => x.fragrance_notes.name).join(", ") || "—";
  const lines: [string, (i: number) => React.ReactNode][] = [
    [t("common.product.price"), (i) => rm(items[i].price)], [t("common.product.size"), (i) => `${items[i].size_ml}ml`],
    [t("common.product.brand"), (i) => items[i].store?.store_name],
    [t("common.product.family"), (i) => items[i].family ? pick(locale, items[i].family!.name_ms, items[i].family!.name_en) : "—"],
    [t("common.product.top"), (i) => notesOf(rows[i], "top")], [t("common.product.middle"), (i) => notesOf(rows[i], "middle")], [t("common.product.base"), (i) => notesOf(rows[i], "base")],
    [t("common.product.usage"), (i) => rows[i].pu.map((u) => pick(locale, u.recommended_usage_categories.name_ms, u.recommended_usage_categories.name_en)).join(", ")],
    [t("common.product.concentration"), (i) => items[i].concentration], [t("common.product.location"), (i) => items[i].store ? `${items[i].store!.city}, ${items[i].store!.state}` : "—"],
    [t("common.product.verifiedSales"), (i) => t("common.product.units", { n: num(items[i].verified_units) })],
  ];
  return (
    <div className="wrap py-8">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="h1">{t("common.compare.title")}</h1>{items.length > 0 && <CompareClear label={t("common.compare.clear")} />}</div>
      <p className="muted mb-6">{t("common.compare.max")} · {t("common.compare.salesNote")}</p>
      {items.length === 0 ? <p className="notice">{t("common.compare.empty")}</p> : (
        <div className="overflow-x-auto"><table className="table min-w-[640px]">
          <thead><tr><th></th>{items.map((p) => (
            <th key={p.id} className="w-1/4"><Link href={href(locale, `/products/${p.slug}`)} className="block">
              {mediaUrl(p.image) ? <img src={mediaUrl(p.image)!} alt="" className="mb-2 h-28 w-full object-contain" /> : <Bottle color={p.store?.brand_color ?? undefined} label={p.store?.store_name} className="mb-2 h-28" />}
              <span className="serif text-xl text-ink">{p.name}</span></Link></th>))}</tr></thead>
          <tbody>{lines.map(([label, fn]) => label && <tr key={label}><th scope="row">{label}</th>{items.map((p, i) => <td key={p.id}>{fn(i)}</td>)}</tr>)}</tbody>
        </table></div>
      )}
    </div>
  );
}
