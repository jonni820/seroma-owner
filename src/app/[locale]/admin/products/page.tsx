import Link from "next/link";
import { DecisionForm } from "@/components/Inline";
import { StatusTag } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { rm, date } from "@/lib/format";
import { moderateProduct } from "@/app/actions/admin";

export default async function AdminProducts({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string }> }) {
  const { locale } = await params;
  const status = (await searchParams).status ?? "pending_review";
  const t = makeT(locale);
  const sb = await createClient();
  const { data } = await sb.from("products").select("id, slug, name, price, size_ml, status, editor_pick, updated_at, description_ms, whatsapp_url, external_url, store:seller_profiles(seller_stores(store_name))").eq("status", status).is("deleted_at", null).order("updated_at", { ascending: false }).limit(200);
  return (
    <div>
      <h1 className="h1 mb-4">{t("admin.products.title")}</h1>
      <div className="mb-4 flex flex-wrap gap-2">{["pending_review", "published", "rejected", "draft", "archived"].map((s) => <Link key={s} href={`?status=${s}`} className={`chip ${status === s ? "border-emerald" : ""}`}>{t(`common.status.${s}`)}</Link>)}</div>
      <ul className="space-y-3">{(data ?? []).map((p) => {
        const st = (p.store as unknown as { seller_stores: { store_name: string }[] | { store_name: string } } | null)?.seller_stores;
        const storeName = Array.isArray(st) ? st[0]?.store_name : st?.store_name;
        return (
          <li key={p.id} className="card">
            <div className="flex flex-wrap justify-between gap-2"><div><Link href={href(locale, `/products/${p.slug}`)} className="serif text-2xl underline">{p.name}</Link>
              <p className="text-sm text-soft">{storeName} · {rm(p.price)} · {p.size_ml}ml · {date(p.updated_at, locale)}</p>
              <p className="line-clamp-2 text-sm">{p.description_ms}</p>
              <p className="text-xs text-soft">{p.whatsapp_url} {p.external_url}</p></div>
              <div><StatusTag status={p.status} label={t(`common.status.${p.status}`)} /> {p.editor_pick && <span className="tag-gold">{t("admin.products.editorPick")}</span>}</div></div>
            <DecisionForm action={moderateProduct} hidden={{ id: p.id }} extra={<input name="reason" placeholder={t("admin.products.reason")} className="input mb-2" maxLength={500} />}
              decisions={[{ name: "status", value: "published", label: t("admin.products.publish"), cls: "btn-primary btn-sm" }, { name: "status", value: "rejected", label: t("admin.products.reject"), cls: "btn-danger btn-sm" }, { name: "status", value: "archived", label: t("admin.products.archive") }]} />
            {p.status === "published" && <DecisionForm action={moderateProduct} hidden={{ id: p.id, status: "published", editor_pick: String(!p.editor_pick) }} decisions={[{ name: "x", value: "1", label: (p.editor_pick ? "− " : "+ ") + t("admin.products.editorPick") }]} />}
          </li>);
      })}</ul>
      {!data?.length && <p className="muted">{t("admin.mod.empty")}</p>}
    </div>
  );
}
