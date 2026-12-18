import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusTag } from "@/components/ui";
import { makeT, pick } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mediaUrl } from "@/lib/data";
import { date, dateTime, rm, todayMY } from "@/lib/format";
import { submitPayment, requestRenewal } from "@/app/actions/seller";

export default async function Billing({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSeller(locale);
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: sp }, { data: mInv }, { data: cInv }, { data: methods }, { data: subs }, { data: ledger }, { data: hist }] = await Promise.all([
    sb.from("seller_profiles").select("status").eq("id", s.sellerId!).single(),
    sb.from("membership_invoices").select("*").eq("seller_id", s.sellerId!).order("created_at", { ascending: false }),
    sb.from("commission_invoices").select("*").eq("seller_id", s.sellerId!).order("created_at", { ascending: false }),
    sb.from("payment_methods").select("*").eq("is_active", true).order("is_default", { ascending: false }).order("sort"),
    sb.from("payment_submissions").select("id, amount, reference, paid_on, status, created_at, membership_invoice_id, commission_invoice_id").eq("seller_id", s.sellerId!).order("created_at", { ascending: false }),
    sb.from("seller_financial_ledger").select("*").eq("seller_id", s.sellerId!).order("created_at", { ascending: false }).limit(50),
    sb.from("membership_history").select("*").eq("seller_id", s.sellerId!).order("created_at", { ascending: false }).limit(20),
  ]);
  const payable = [
    ...(mInv ?? []).filter((i) => i.status === "awaiting_payment").map((i) => ({ type: "membership", id: i.id, no: i.invoice_no, amount: i.amount, label: t(`common.status.${i.kind}`) })),
    ...(cInv ?? []).filter((i) => ["awaiting_payment", "overdue"].includes(i.status)).map((i) => ({ type: "commission", id: i.id, no: i.invoice_no, amount: i.total, label: t("seller.billing.commissionInvoices") })),
  ];
  const hasOpen = (mInv ?? []).some((i) => ["awaiting_payment", "payment_review"].includes(i.status));
  const canRenew = !hasOpen && ["active", "grace_period", "expired"].includes(sp?.status ?? "");
  const invTable = (rows: { id: string; invoice_no: string; status: string; due_date: string; amount?: number; total?: number; kind?: string }[]) => (
    <div className="overflow-x-auto"><table className="table"><thead><tr><th>{t("seller.billing.invoiceNo")}</th><th>{t("seller.billing.kind")}</th><th>{t("common.common.amount")}</th><th>{t("seller.billing.due")}</th><th>{t("common.common.status")}</th></tr></thead>
      <tbody>{rows.map((i) => <tr key={i.id}><td>{i.invoice_no}</td><td>{i.kind ? t(`common.status.${i.kind}`) : "—"}</td><td>{rm(i.amount ?? i.total)}</td><td>{date(i.due_date, locale)}</td><td><StatusTag status={i.status} label={t(`common.status.${i.status}`)} /></td></tr>)}
        {!rows.length && <tr><td colSpan={5} className="text-soft">{t("seller.billing.empty")}</td></tr>}</tbody></table></div>
  );
  return (
    <div className="space-y-8">
      <h1 className="h1">{t("seller.billing.title")}</h1>
      {payable.map((inv) => (
        <section key={inv.id} className="card border-gold">
          <h2 className="serif text-2xl">{t("seller.billing.payTitle", { no: inv.no })} — {rm(inv.amount)}</h2>
          <p className="text-sm text-soft">{inv.label}</p>
          <p className="notice my-3">{t("seller.billing.payNote")}</p>
          <div className="grid gap-3 sm:grid-cols-2">{(methods ?? []).map((m) => (
            <div key={m.id} className="rounded-xl border border-line p-3 text-sm">
              <b>{pick(locale, m.label_ms, m.label_en)}</b>
              {m.qr_path ? <img src={mediaUrl(m.qr_path, "payment-qr")!} alt="QR" className="my-2 h-40 w-40 bg-white object-contain" /> : (m.kind.includes("qr") && <p className="my-2 rounded bg-beige p-3 text-xs">{t("seller.billing.qrPlaceholder")}</p>)}
              {m.bank_name && <p>{t("seller.billing.bank")}: {m.bank_name}</p>}{m.account_holder && <p>{t("seller.billing.holder")}: {m.account_holder}</p>}{m.account_number && <p>{t("seller.billing.account")}: {m.account_number}</p>}
              <p className="mt-1">{pick(locale, m.instructions_ms, m.instructions_en)}</p>
              <p className="mt-1 font-medium">{t("seller.billing.useRef", { ref: (m.reference_format ?? "{INVOICE}").replace("{INVOICE}", inv.no) })}</p>
            </div>))}</div>
          <ActionForm action={submitPayment} className="mt-4">
            <input type="hidden" name="invoice_type" value={inv.type} /><input type="hidden" name="invoice_id" value={inv.id} />
            <div className="grid gap-x-4 sm:grid-cols-3">
              <div className="field"><label className="label" htmlFor={`m-${inv.id}`}>{t("seller.billing.method")}</label><select id={`m-${inv.id}`} name="method_id" className="input">{(methods ?? []).map((m) => <option key={m.id} value={m.id}>{pick(locale, m.label_ms, m.label_en)}</option>)}</select></div>
              <div className="field"><label className="label" htmlFor={`r-${inv.id}`}>{t("seller.billing.reference")}</label><input id={`r-${inv.id}`} name="reference" required maxLength={80} className="input" /></div>
              <div className="field"><label className="label" htmlFor={`d-${inv.id}`}>{t("seller.billing.paidOn")}</label><input id={`d-${inv.id}`} name="paid_on" type="date" max={todayMY()} defaultValue={todayMY()} required className="input" /></div>
            </div>
            <div className="field"><label className="label" htmlFor={`f-${inv.id}`}>{t("seller.billing.receipt")}</label><input id={`f-${inv.id}`} name="receipt" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" /></div>
            <SubmitButton>{t("seller.billing.submitPayment")}</SubmitButton>
          </ActionForm>
        </section>
      ))}
      {canRenew && <form action={requestRenewal}><button className="btn">{t("seller.billing.renew")}</button></form>}
      <section><h2 className="serif mb-2 text-2xl">{t("seller.billing.membershipInvoices")}</h2>{invTable(mInv ?? [])}</section>
      <section><h2 className="serif mb-2 text-2xl">{t("seller.billing.commissionInvoices")}</h2>{invTable(cInv ?? [])}</section>
      <section><h2 className="serif mb-2 text-2xl">{t("seller.billing.history")}</h2>
        <div className="overflow-x-auto"><table className="table"><thead><tr><th>{t("common.common.date")}</th><th>{t("seller.billing.reference")}</th><th>{t("common.common.amount")}</th><th>{t("common.common.status")}</th></tr></thead>
          <tbody>{(subs ?? []).map((x) => <tr key={x.id}><td>{dateTime(x.created_at, locale)}</td><td>{x.reference}</td><td>{rm(x.amount)}</td><td><StatusTag status={x.status} label={t(`common.status.${x.status}`)} /></td></tr>)}
            {!subs?.length && <tr><td colSpan={4} className="text-soft">{t("seller.billing.empty")}</td></tr>}</tbody></table></div></section>
      <section><h2 className="serif mb-2 text-2xl">{t("seller.billing.ledger")}</h2>
        <div className="overflow-x-auto"><table className="table"><thead><tr><th>{t("common.common.date")}</th><th>{t("seller.billing.kind")}</th><th>{t("common.common.notes")}</th><th>{t("seller.billing.debit")}</th><th>{t("seller.billing.credit")}</th></tr></thead>
          <tbody>{(ledger ?? []).map((x) => <tr key={x.id}><td>{date(x.created_at, locale)}</td><td>{x.entry_type}</td><td>{x.description}</td><td>{Number(x.debit) ? rm(x.debit) : ""}</td><td>{Number(x.credit) ? rm(x.credit) : ""}</td></tr>)}</tbody></table></div></section>
      <section><h2 className="serif mb-2 text-2xl">{t("seller.billing.membershipHistory")}</h2>
        <ul className="text-sm">{(hist ?? []).map((h) => <li key={h.id}>{date(h.created_at, locale)} · {h.event}{h.period_end && ` (${date(h.period_start, locale)} – ${date(h.period_end, locale)})`}</li>)}</ul></section>
    </div>
  );
}
