import { DecisionForm } from "@/components/Inline";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { date } from "@/lib/format";
import { rm } from "@/lib/format";
import { COMMISSION_PER_UNIT } from "@/lib/business";
import { reviewSales } from "@/app/actions/admin";

export default async function AdminSales({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const { data } = await sb.from("seller_sales_reports").select("*, items:seller_sales_report_items(units, sale_dates, product:products(name)), amendments:seller_sales_report_amendments(id), seller:seller_profiles(seller_stores(store_name))").eq("status", "submitted").order("created_at");
  const rows = await Promise.all((data ?? []).map(async (r) => ({ r, url: r.evidence_path ? (await sb.storage.from("private-docs").createSignedUrl(r.evidence_path, 900)).data?.signedUrl : null })));
  return (
    <div>
      <h1 className="h1 mb-4">{t("admin.sales.title")}</h1>
      {!rows.length && <p className="muted">{t("admin.sales.empty")}</p>}
      <ul className="space-y-3">{rows.map(({ r, url }) => {
        const items = r.items as unknown as { units: number; sale_dates: string | null; product: { name: string } }[];
        const units = items.reduce((a, b) => a + b.units, 0);
        const st = (r.seller as { seller_stores: { store_name: string } | { store_name: string }[] }).seller_stores;
        return (
          <li key={r.id} className="card">
            <div className="flex flex-wrap justify-between gap-2"><b className="serif text-2xl">{Array.isArray(st) ? st[0]?.store_name : st?.store_name}</b>
              <span>{r.possible_duplicate && <span className="tag-bad">{t("seller.sales.duplicateFlag")}</span>} {(r.amendments as unknown[]).length > 0 && <span className="tag-warn">{t("admin.sales.amendments", { n: (r.amendments as unknown[]).length })}</span>}</span></div>
            <p className="text-sm">{date(r.period_start, locale)} – {date(r.period_end, locale)} · {r.sales_channel}</p>
            <ul className="mt-1 text-sm">{items.map((i, k) => <li key={k}>{i.product?.name} × <b>{i.units}</b> {i.sale_dates && <span className="text-soft">({i.sale_dates})</span>}</li>)}</ul>
            <p className="mt-1 text-sm font-medium">{t("admin.sales.commission", { a: rm(units * COMMISSION_PER_UNIT) })}</p>
            {url && <a href={url} target="_blank" rel="noopener" className="text-sm underline">{t("admin.sales.evidence")}</a>}
            <DecisionForm action={reviewSales} hidden={{ id: r.id }} notesLabel={t("common.common.notes")} decisions={[
              { value: "approved", label: t("admin.sales.approve"), cls: "btn-primary btn-sm" }, { value: "amendment_requested", label: t("admin.sales.amend") },
              { value: "rejected", label: t("admin.sales.reject"), cls: "btn-danger btn-sm" }]} />
          </li>);
      })}</ul>
    </div>
  );
}
