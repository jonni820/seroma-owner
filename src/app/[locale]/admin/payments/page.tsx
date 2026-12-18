import { DecisionForm } from "@/components/Inline";
import { StatusTag } from "@/components/ui";
import { makeT, pick } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { date, dateTime, rm } from "@/lib/format";
import { reviewPayment } from "@/app/actions/admin";

export default async function Payments({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const sel = "*, method:payment_methods(label_ms,label_en), mi:membership_invoices(invoice_no,kind,amount), ci:commission_invoices(invoice_no,total), receipts:payment_receipts(file_path), seller:seller_profiles(owner_name, seller_stores(store_name))";
  const [{ data: pending }, { data: recent }] = await Promise.all([
    sb.from("payment_submissions").select(sel).eq("status", "pending").order("created_at"),
    sb.from("payment_submissions").select("id, reference, amount, status, created_at, seller:seller_profiles(seller_stores(store_name))").neq("status", "pending").order("created_at", { ascending: false }).limit(20),
  ]);
  const storeOf = (x: unknown) => { const s = (x as { seller_stores: { store_name: string } | { store_name: string }[] } | null)?.seller_stores; return Array.isArray(s) ? s[0]?.store_name : s?.store_name; };
  const items = await Promise.all((pending ?? []).map(async (p) => {
    const urls = await Promise.all(((p.receipts ?? []) as { file_path: string }[]).map(async (r) => (await sb.storage.from("receipts").createSignedUrl(r.file_path, 900)).data?.signedUrl));
    return { p, urls };
  }));
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("admin.payments.title")}</h1>
      <p className="notice-bad">{t("admin.payments.rule")}</p>
      {!items.length && <p className="muted">{t("admin.payments.empty")}</p>}
      <ul className="space-y-3">{items.map(({ p, urls }) => {
        const inv = (p.mi ?? p.ci) as { invoice_no: string; kind?: string; amount?: number; total?: number } | null;
        return (
          <li key={p.id} className="card">
            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <div><p className="text-soft">{t("admin.payments.seller")}</p><b>{storeOf(p.seller)}</b><p>{(p.seller as { owner_name: string } | null)?.owner_name}</p></div>
              <div><p className="text-soft">{t("admin.payments.invoice")}</p><b>{inv?.invoice_no}</b><p>{inv?.kind ? t(`common.status.${inv.kind}`) : t("seller.billing.commissionInvoices")} · {rm(p.amount)}</p></div>
              <div><p className="text-soft">{t("admin.payments.reference")}</p><b>{p.reference}</b> {p.possible_duplicate && <span className="tag-bad">{t("admin.payments.dupFlag")}</span>}
                <p>{pick(locale, (p.method as { label_ms: string })?.label_ms, (p.method as { label_en: string })?.label_en)} · {t("admin.payments.paidOn")} {date(p.paid_on, locale)}</p></div>
            </div>
            <p className="mt-2 text-sm">{t("admin.payments.receipt")}: {urls.map((u, i) => u && <a key={i} href={u} target="_blank" rel="noopener" className="mr-2 underline">#{i + 1}</a>)}</p>
            <DecisionForm action={reviewPayment} hidden={{ id: p.id }} notesLabel={t("common.common.notes")} decisions={[
              { value: "approved", label: t("admin.payments.approve"), cls: "btn-primary btn-sm" }, { value: "more_information_required", label: t("admin.payments.moreInfo") },
              { value: "rejected", label: t("admin.payments.reject"), cls: "btn-danger btn-sm" }]} />
          </li>);
      })}</ul>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.payments.recent")}</h2>
        <table className="table"><tbody>{(recent ?? []).map((r) => <tr key={r.id}><td>{dateTime(r.created_at, locale)}</td><td>{storeOf(r.seller)}</td><td>{r.reference}</td><td>{rm(r.amount)}</td><td><StatusTag status={r.status} label={t(`common.status.${r.status}`)} /></td></tr>)}</tbody></table></section>
    </div>
  );
}
