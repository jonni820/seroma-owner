import { notFound } from "next/navigation";
import { ProductForm } from "@/components/ProductForm";
import { makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function EditProduct({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = await requireSeller(locale);
  const sb = await createClient();
  const { data } = await sb.from("products").select("*").eq("id", id).eq("seller_id", s.sellerId!).maybeSingle();
  if (!data) notFound();
  return <div><h1 className="h1 mb-6">{makeT(locale)("seller.products.edit")}</h1><ProductForm locale={locale} sellerId={s.sellerId!} product={data} /></div>;
}
