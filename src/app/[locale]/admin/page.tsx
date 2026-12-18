import Link from "next/link";
import { Stat } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { rm, num } from "@/lib/format";

export default async function AdminHome({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ days?: string }> }) {
  const { locale } = await params;
  const days = Math.min(365, Math.max(1, parseInt((await searchParams).days ?? "30") || 30));
  const t = makeT(locale);
  const L = (p: string) => href(locale, `/admin${p}`);
  const sb = await createClient();
  const { data } = await sb.rpc("admin_overview", { p_days: days });
  const k = (data ?? {}) as Record<string, number>;
  const S = ({ id, money }: { id: string; money?: boolean }) => <Stat label={t(`admin.k.${id}`)} value={money ? rm(k[id]) : num(k[id])} />;
  const attention = [["pending_payments", "/payments"], ["pending_sales_reports", "/sales"], ["products_pending", "/products"], ["open_tickets", "/support"], ["open_exceptions", "/automation"], ["failed_emails", "/automation"]]
    .filter(([id]) => Number(k[id]) > 0);
  return (
    <div className="space-y-8">
      <h1 className="h1">{t("admin.overview.title")}</h1>
      {attention.length > 0 && <section className="notice"><b>{t("admin.overview.attention")}:</b> <span className="ml-2 inline-flex flex-wrap gap-2">{attention.map(([id, p]) => <Link key={id} href={L(p)} className="chip">{t(`admin.k.${id}`)}: {k[id]}</Link>)}</span></section>}
      <section><h2 className="serif mb-3 text-2xl">{t("admin.overview.sellers")}</h2><div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{["sellers_total", "sellers_active", "sellers_pending", "sellers_expired", "sellers_verified"].map((id) => <S key={id} id={id} />)}</div></section>
      <section><h2 className="serif mb-3 text-2xl">{t("admin.overview.products")}</h2><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{["products_total", "products_published", "products_pending", "products_rejected"].map((id) => <S key={id} id={id} />)}</div></section>
      <section><h2 className="serif mb-3 text-2xl">{t("admin.overview.finance")}</h2><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <S id="first_registrations" /><S id="renewals" /><S id="membership_revenue" money /><S id="pending_payments" />
        <S id="commission_accrued" money /><S id="commission_paid" money /><Stat label={t("admin.k.commission_outstanding")} value={rm(Number(k.commission_accrued) - Number(k.commission_paid))} /></div></section>
      <section><h2 className="serif mb-3 text-2xl">{t("admin.overview.sales")}</h2><div className="grid grid-cols-2 gap-3 lg:grid-cols-3"><S id="declared_units" /><S id="approved_units" /><S id="pending_sales_reports" /></div></section>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="serif text-2xl">{t("admin.overview.platform", { n: days })}</h2>
          <div className="flex gap-1">{[1, 7, 30, 90].map((n) => <Link key={n} href={`?days=${n}`} className={`chip ${n === days ? "border-emerald" : ""}`}>{n}d</Link>)}</div></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{["visitors", "unique_visitors_est", "page_views", "visitors_today", "live_visitors_est"].map((id) => <S key={id} id={id} />)}</div>
        <p className="mt-2 text-xs text-soft">{t("analytics.estimateNote")} {t("analytics.notSales")}</p>
      </section>
    </div>
  );
}
