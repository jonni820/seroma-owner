import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusTag } from "@/components/ui";
import { makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { date, rm, todayMY } from "@/lib/format";
import { COMMISSION_PER_UNIT } from "@/lib/business";
import { submitSales, amendSales } from "@/app/actions/seller";

export default async function Sales({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSeller(locale);
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: products }, { data: reports }] = await Promise.all([
    sb.from("products").select("id, name").eq("seller_id", s.sellerId!).is("deleted_at", null).order("name"),
    sb.from("seller_sales_reports").select("id, period_start, period_end, sales_channel, status, possible_duplicate, review_notes, created_at, items:seller_sales_report_items(product_id, units, sale_dates, product:products(name))").eq("seller_id", s.sellerId!).order("created_at", { ascending: false }),
  ]);
  const channels = t("seller.sales.channels").split("|");
  const Rows = ({ prefill }: { prefill?: { product_id: string; units: number; sale_dates: string | null }[] }) => (
    <div className="space-y-2">{Array.from({ length: Math.max(5, (prefill?.length ?? 0) + 2) }).map((_, i) => (
      <div key={i} className="grid grid-cols-[2fr_1fr_1.5fr] gap-2">
        <select name="product_id" defaultValue={prefill?.[i]?.product_id ?? ""} className="input" aria-label={t("seller.sales.product")}><option value="">—</option>{(products ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input name="units" type="number" min="0" max="100000" defaultValue={prefill?.[i]?.units} placeholder={t("seller.sales.units")} className="input" aria-label={t("seller.sales.units")} />
        <input name="sale_dates" defaultValue={prefill?.[i]?.sale_dates ?? ""} placeholder={t("seller.sales.dates")} className="input" aria-label={t("seller.sales.dates")} maxLength={200} />
      </div>))}</div>
  );
  return (
    <div className="space-y-8">
      <h1 className="h1">{t("seller.sales.title")}</h1>
      <ActionForm action={submitSales} className="card">
        <h2 className="serif mb-3 text-2xl">{t("seller.sales.new")}</h2>
        <div className="grid gap-x-4 sm:grid-cols-3">
          <div className="field"><label className="label" htmlFor="period_start">{t("seller.sales.periodStart")}</label><input id="period_start" name="period_start" type="date" max={todayMY()} required className="input" /></div>
          <div className="field"><label className="label" htmlFor="period_end">{t("seller.sales.periodEnd")}</label><input id="period_end" name="period_end" type="date" max={todayMY()} required className="input" /></div>
          <div className="field"><label className="label" htmlFor="channel">{t("seller.sales.channel")}</label><select id="channel" name="channel" className="input">{channels.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        <Rows />
        <div className="field mt-4"><label className="label" htmlFor="evidence">{t("seller.sales.evidence")}</label><input id="evidence" name="evidence" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></div>
        <p className="notice mb-3">{t("seller.sales.estimateNote")} ({rm(COMMISSION_PER_UNIT)}/unit)</p>
        <label className="mb-4 flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" required className="mt-1" /> {t("seller.sales.confirm")}</label>
        <SubmitButton>{t("seller.sales.submit")}</SubmitButton>
      </ActionForm>
      <section>
        {!reports?.length && <p className="muted">{t("seller.sales.empty")}</p>}
        <ul className="space-y-3">{(reports ?? []).map((r) => {
          const items = r.items as unknown as { product_id: string; units: number; sale_dates: string | null; product: { name: string } }[];
          const units = items.reduce((a, b) => a + b.units, 0);
          return (
            <li key={r.id} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{date(r.period_start, locale)} – {date(r.period_end, locale)} · {r.sales_channel}</b>
                <span className="flex gap-2"><StatusTag status={r.status} label={t(`common.status.${r.status}`)} />{r.possible_duplicate && <span className="tag-warn">{t("seller.sales.duplicateFlag")}</span>}</span>
              </div>
              <p className="mt-1 text-sm">{items.map((i) => `${i.product?.name} × ${i.units}`).join(" · ")}</p>
              <p className="text-sm text-soft">{units} unit · {r.status === "approved" ? rm(units * COMMISSION_PER_UNIT) : t("seller.sales.estimate", { a: rm(units * COMMISSION_PER_UNIT) })}</p>
              {r.review_notes && <p className="notice mt-2">{r.review_notes}</p>}
              {r.status === "amendment_requested" && (
                <details className="mt-3"><summary className="btn btn-sm cursor-pointer">{t("seller.sales.amend")}</summary>
                  <ActionForm action={amendSales} className="mt-3"><input type="hidden" name="report_id" value={r.id} /><Rows prefill={items} />
                    <div className="field mt-2"><label className="label" htmlFor={`reason-${r.id}`}>{t("seller.sales.amendReason")}</label><input id={`reason-${r.id}`} name="reason" className="input" maxLength={500} /></div>
                    <SubmitButton>{t("common.common.submit")}</SubmitButton></ActionForm></details>)}
            </li>);
        })}</ul>
      </section>
    </div>
  );
}
