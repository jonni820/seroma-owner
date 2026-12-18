import { ActionForm } from "@/components/ActionForm";
import { DecisionForm } from "@/components/Inline";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusTag } from "@/components/ui";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { date, rm, todayMY } from "@/lib/format";
import { generateCommissionInvoices, setCommissionStatus } from "@/app/actions/admin";

export default async function Commissions({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: inv }, { data: outstanding }, { data: ledger }, { data: freq }] = await Promise.all([
    sb.from("commission_invoices").select("*, seller:seller_profiles(seller_stores(store_name))").order("created_at", { ascending: false }).limit(100),
    sb.rpc("admin_outstanding_by_seller"),
    sb.from("seller_financial_ledger").select("*").order("created_at", { ascending: false }).limit(30),
    sb.from("platform_settings").select("value").eq("key", "commission_invoice_frequency").maybeSingle(),
  ]);
  const store = (x: unknown) => { const s = (x as { seller_stores: { store_name: string } | { store_name: string }[] }).seller_stores; return Array.isArray(s) ? s[0]?.store_name : s?.store_name; };
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="h1">{t("admin.comm.title")}</h1>
        <a href="/api/v1/admin/finance/export" className="btn btn-sm">{t("admin.comm.export")}</a></div>
      <ActionForm action={generateCommissionInvoices} className="card">
        <p className="mb-3 text-sm">{t("admin.comm.generateNote", { f: String(freq?.value ?? "manual") })}</p>
        <div className="flex flex-wrap items-end gap-2"><label className="label">{t("seller.sales.periodEnd")}<input type="date" name="until" defaultValue={todayMY()} max={todayMY()} className="input mt-1" /></label>
          <SubmitButton>{t("admin.comm.generate")}</SubmitButton></div>
      </ActionForm>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.comm.outstanding")}</h2>
        <table className="table"><thead><tr><th>{t("admin.sellers.store")}</th><th>{t("admin.k.commission_accrued")}</th><th>{t("admin.k.commission_paid")}</th><th>{t("admin.k.commission_outstanding")}</th></tr></thead>
          <tbody>{((outstanding ?? []) as { seller_id: string; store_name: string; accrued: number; paid: number; outstanding: number }[]).map((o) => <tr key={o.seller_id}><td>{o.store_name}</td><td>{rm(o.accrued)}</td><td>{rm(o.paid)}</td><td><b>{rm(o.outstanding)}</b></td></tr>)}</tbody></table></section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.comm.invoices")}</h2>
        <ul className="space-y-2">{(inv ?? []).map((i) => (
          <li key={i.id} className="card p-4"><div className="flex flex-wrap justify-between gap-2"><span><b>{i.invoice_no}</b> · {store(i.seller)} · {date(i.period_start, locale)}–{date(i.period_end, locale)}</span>
            <span>{rm(i.total)} <StatusTag status={i.status} label={t(`common.status.${i.status}`)} /></span></div>
            {!["paid", "cancelled"].includes(i.status) && <DecisionForm action={setCommissionStatus} hidden={{ id: i.id }} notesLabel={t("common.common.notes")} decisions={[
              { name: "status", value: "disputed", label: t("admin.comm.dispute") }, { name: "status", value: "awaiting_payment", label: t("common.status.awaiting_payment") },
              { name: "status", value: "cancelled", label: t("admin.comm.cancel"), cls: "btn-danger btn-sm" }]} />}
          </li>))}</ul></section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.comm.ledger")}</h2>
        <div className="overflow-x-auto"><table className="table"><tbody>{(ledger ?? []).map((l) => <tr key={l.id}><td>{date(l.created_at, locale)}</td><td>{l.entry_type}</td><td>{l.description}</td><td>{Number(l.debit) ? rm(l.debit) : ""}</td><td>{Number(l.credit) ? rm(l.credit) : ""}</td></tr>)}</tbody></table></div></section>
    </div>
  );
}
