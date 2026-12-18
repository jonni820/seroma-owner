import { ProductForm } from "@/components/ProductForm";
import { makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";

export default async function NewProduct({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSeller(locale);
  return <div><h1 className="h1 mb-6">{makeT(locale)("seller.products.new")}</h1><ProductForm locale={locale} sellerId={s.sellerId!} /></div>;
}
