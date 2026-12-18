import Link from "next/link";
import { StatusTag } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rm } from "@/lib/format";
import { archiveProduct } from "@/app/actions/seller";

export default async function SellerProducts({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSeller(locale);
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const sb = await createClient();
  const { data } = await sb.from("products").select("id, slug, name, price, size_ml, status, rejection_reason, updated_at").eq("seller_id", s.sellerId!).is("deleted_at", null).order("updated_at", { ascending: false });
  return (
    <div>
      <div className="mb-6 flex items-center justify-between"><h1 className="h1">{t("seller.products.title")}</h1><Link href={L("/seller/products/new")} className="btn-primary">{t("seller.products.new")}</Link></div>
      {!data?.length ? <p className="muted">{t("seller.products.empty")}</p> : (
        <div className="overflow-x-auto"><table className="table"><thead><tr><th>{t("seller.products.name")}</th><th>{t("common.product.price")}</th><th>{t("common.common.status")}</th><th>{t("common.common.actions")}</th></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.id}><td><Link href={L(`/products/${p.slug}`)} className="underline">{p.name}</Link>{p.rejection_reason && p.status === "rejected" && <p className="text-xs text-bad">{p.rejection_reason}</p>}</td>
              <td>{rm(p.price)} · {p.size_ml}ml</td><td><StatusTag status={p.status} label={t(`common.status.${p.status}`)} /></td>
              <td className="flex flex-wrap gap-2"><Link href={L(`/seller/products/${p.id}`)} className="btn btn-sm">{t("common.common.edit")}</Link>
                {p.status !== "archived" && <form action={archiveProduct.bind(null, p.id)}><button className="btn btn-sm">{t("seller.products.archive")}</button></form>}</td></tr>))}</tbody></table></div>
      )}
    </div>
  );
}
