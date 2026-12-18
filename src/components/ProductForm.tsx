import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT, pick } from "@/lib/i18n";
import { getTaxonomy, mediaUrl, CONCENTRATIONS } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { saveProduct } from "@/app/actions/seller";

type P = {
  id: string; name: string; brand_id: string | null; category_id: string | null; family_id: string | null; description_ms: string | null; description_en: string | null;
  price: number; size_ml: number; gender: string; concentration: string; in_stock: boolean; characteristics: string[]; whatsapp_url: string | null; external_url: string | null;
  status: string; rejection_reason: string | null;
};

/** Borang produk penjual (8.6) — nota dipilih oleh penjual, tidak direka oleh sistem (6.3) */
export async function ProductForm({ locale, sellerId, product }: { locale: string; sellerId: string; product?: P }) {
  const t = makeT(locale);
  const tax = await getTaxonomy();
  const sb = await createClient();
  const { data: brands } = await sb.from("brands").select("id, name").eq("seller_id", sellerId);
  let notes: string[] = [], usage: string[] = [], variants = "", perf: Record<string, { value: string; source: string }> = {}, images: { id: string; path: string }[] = [];
  if (product) {
    const [n, u, v, pf, im] = await Promise.all([
      sb.from("product_fragrance_notes").select("note_id").eq("product_id", product.id),
      sb.from("product_usage_categories").select("usage_id").eq("product_id", product.id),
      sb.from("product_variants").select("size_ml, price").eq("product_id", product.id).order("size_ml"),
      sb.from("product_performance_attributes").select("attribute, value, source").eq("product_id", product.id),
      sb.from("product_images").select("id, path").eq("product_id", product.id).order("sort"),
    ]);
    notes = (n.data ?? []).map((x) => x.note_id); usage = (u.data ?? []).map((x) => x.usage_id);
    variants = (v.data ?? []).filter((x) => x.size_ml !== product.size_ml).map((x) => `${x.size_ml},${x.price}`).join("\n");
    perf = Object.fromEntries((pf.data ?? []).map((x) => [x.attribute, { value: x.value, source: x.source }]));
    images = im.data ?? [];
  }
  const tiers = [["top", t("seller.products.notesTop")], ["middle", t("seller.products.notesMiddle")], ["base", t("seller.products.notesBase")]] as const;
  const srcs = ["seller_estimate", "manufacturer_specification", "independently_verified"];
  return (
    <ActionForm action={saveProduct} className="card">
      {product && <input type="hidden" name="id" value={product.id} />}
      {product?.status === "rejected" && <p className="notice-bad mb-4">{t("seller.products.rejected", { r: product.rejection_reason ?? "" })}</p>}
      <p className="notice mb-4">{t("seller.products.reviewNote")}</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <div className="field"><label className="label" htmlFor="name">{t("seller.products.name")}</label><input id="name" name="name" defaultValue={product?.name} required minLength={2} maxLength={120} className="input" /></div>
        <div className="field"><label className="label" htmlFor="brand_id">{t("seller.products.brand")}</label><select id="brand_id" name="brand_id" defaultValue={product?.brand_id ?? brands?.[0]?.id} className="input">{(brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="category_id">{t("seller.products.category")}</label><select id="category_id" name="category_id" defaultValue={product?.category_id ?? ""} className="input"><option value="">—</option>{tax.categories.map((c) => <option key={c.id} value={c.id}>{pick(locale, c.name_ms, c.name_en)}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="family_id">{t("seller.products.family")}</label><select id="family_id" name="family_id" defaultValue={product?.family_id ?? ""} required className="input"><option value="">—</option>{tax.families.map((f) => <option key={f.id} value={f.id}>{pick(locale, f.name_ms, f.name_en)}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="price">{t("seller.products.price")}</label><input id="price" name="price" type="number" step="0.01" min="0" defaultValue={product?.price} required className="input" /></div>
        <div className="field"><label className="label" htmlFor="size_ml">{t("seller.products.size")}</label><input id="size_ml" name="size_ml" type="number" min="1" defaultValue={product?.size_ml} required className="input" /></div>
        <div className="field"><label className="label" htmlFor="concentration">{t("seller.products.concentration")}</label><select id="concentration" name="concentration" defaultValue={product?.concentration ?? "EDP"} className="input">{CONCENTRATIONS.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="gender">{t("seller.products.gender")}</label><select id="gender" name="gender" defaultValue={product?.gender ?? "unisex"} className="input">{["men", "women", "unisex"].map((g) => <option key={g} value={g}>{t(`common.gender.${g}`)}</option>)}</select></div>
      </div>
      <div className="field"><label className="label" htmlFor="variants">{t("seller.products.variants")}</label><textarea id="variants" name="variants" defaultValue={variants} className="input min-h-16" /></div>
      <div className="field"><label className="label" htmlFor="description_ms">{t("seller.products.descMs")}</label><textarea id="description_ms" name="description_ms" defaultValue={product?.description_ms ?? ""} className="input min-h-28" maxLength={5000} /></div>
      <div className="field"><label className="label" htmlFor="description_en">{t("seller.products.descEn")}</label><textarea id="description_en" name="description_en" defaultValue={product?.description_en ?? ""} className="input min-h-28" maxLength={5000} /></div>
      <fieldset className="field"><legend className="label">{t("common.product.notes")}</legend><p className="mb-2 text-xs text-soft">{t("seller.products.notesRule")}</p>
        {tiers.map(([tier, label]) => <div key={tier} className="mb-2"><p className="text-sm">{label}</p><div className="flex flex-wrap gap-2">{tax.notes.filter((n) => n.tier === tier).map((n) => <label key={n.id} className="chip gap-1"><input type="checkbox" name="notes" value={n.id} defaultChecked={notes.includes(n.id)} />{n.name}</label>)}</div></div>)}
      </fieldset>
      <fieldset className="field"><legend className="label">{t("seller.products.usage")}</legend>
        <div className="flex flex-wrap gap-2">{tax.usage.map((u) => <label key={u.id} className="chip gap-1"><input type="checkbox" name="usage" value={u.id} defaultChecked={usage.includes(u.id)} />{pick(locale, u.name_ms, u.name_en)}</label>)}</div></fieldset>
      <div className="field"><label className="label" htmlFor="characteristics">{t("seller.products.characteristics")}</label><input id="characteristics" name="characteristics" defaultValue={product?.characteristics?.join(", ")} className="input" maxLength={300} /></div>
      <div className="grid gap-x-4 sm:grid-cols-3">{(["longevity", "sillage", "projection"] as const).map((a) => (
        <div key={a} className="field"><label className="label" htmlFor={a}>{a === "longevity" ? t("seller.products.longevity") : t(`seller.products.${a}`)}</label>
          <input id={a} name={a} defaultValue={perf[a]?.value} className="input mb-1" maxLength={60} />
          <select name={`${a}_source`} defaultValue={perf[a]?.source ?? "seller_estimate"} className="input" aria-label={t("seller.products.source")}>{srcs.map((s) => <option key={s} value={s}>{t(`common.perfSource.${s}`)}</option>)}</select></div>))}</div>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <div className="field"><label className="label" htmlFor="whatsapp_url">{t("seller.products.whatsapp")}</label><input id="whatsapp_url" name="whatsapp_url" type="url" defaultValue={product?.whatsapp_url ?? ""} placeholder="https://wa.me/60123456789" className="input" /></div>
        <div className="field"><label className="label" htmlFor="external_url">{t("seller.products.external")}</label><input id="external_url" name="external_url" type="url" defaultValue={product?.external_url ?? ""} className="input" /></div>
      </div>
      <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" name="in_stock" defaultChecked={product?.in_stock ?? true} /> {t("seller.products.inStock")}</label>
      {images.length > 0 && <div className="mb-3 flex flex-wrap gap-3">{images.map((i) => <label key={i.id} className="text-xs"><img src={mediaUrl(i.path)!} alt="" className="h-20 w-20 rounded object-cover" /><input type="checkbox" name="remove_image" value={i.id} /> {t("common.common.delete")}</label>)}</div>}
      <div className="field"><label className="label" htmlFor="images">{t("seller.products.images")}</label><input id="images" name="images" type="file" multiple accept="image/jpeg,image/png,image/webp" /></div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="intent" value="review">{t("seller.products.submitReview")}</SubmitButton>
        <SubmitButton name="intent" value="draft" className="btn">{t("seller.products.saveDraft")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
