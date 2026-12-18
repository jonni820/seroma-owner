import Link from "next/link";
import { Stat, StatusTag } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { date, rm, num, todayMY } from "@/lib/format";
import { daysBetween, RENEWAL_FEE, GRACE_DAYS } from "@/lib/business";

export default async function SellerHome({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ days?: string }> }) {
  const { locale } = await params;
  const days = Math.min(365, Math.max(1, parseInt((await searchParams).days ?? "30") || 30));
  const s = await requireSeller(locale);
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const sb = await createClient();
  const [{ data: sp }, { data: m }, { data: dash }, { data: anns }, { data: pendingPolicies }] = await Promise.all([
    sb.from("seller_profiles").select("status, verification_status").eq("id", s.sellerId!).single(),
    sb.from("seller_memberships").select("start_date, expiry_date").eq("seller_id", s.sellerId!).maybeSingle(),
    sb.rpc("seller_dashboard", { p_days: days }),
    sb.from("announcements").select("id, t:announcement_translations(locale,title,body)").eq("audience", "sellers").eq("status", "published").order("publish_at", { ascending: false }).limit(3),
    sb.from("policy_versions").select("id").eq("requires_reacceptance", true),
  ]);
  const { data: accepted } = await sb.from("seller_policy_acceptances").select("policy_version_id").eq("seller_id", s.sellerId!);
  const needAccept = (pendingPolicies ?? []).some((p) => !(accepted ?? []).some((a) => a.policy_version_id === p.id));
  const d = (dash ?? {}) as Record<string, number & { name: string; n: number }[]>;
  const today = todayMY();
  const left = m?.expiry_date ? daysBetween(today, m.expiry_date) : null;
  const graceEnd = m?.expiry_date ? new Date(Date.parse(m.expiry_date) + GRACE_DAYS * 864e5).toISOString().slice(0, 10) : null;
  const list = (rows: { name: string; n: number }[] | undefined) => <ol className="list-decimal pl-5 text-sm">{(rows ?? []).map((r) => <li key={r.name}>{r.name} <span className="text-soft">({num(r.n)})</span></li>)}{!rows?.length && <li className="list-none text-soft">—</li>}</ol>;
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("seller.overview.title")}</h1>
      {needAccept && <p className="notice">{t("seller.overview.reacceptNotice")} <Link href={L("/seller/policies")} className="underline">→</Link></p>}
      {sp?.status && ["pending_payment", "payment_review"].includes(sp.status) && <p className="notice">{t("seller.overview.pendingNotice")} <Link href={L("/seller/billing")} className="underline">{t("seller.overview.payNow")}</Link></p>}
      {sp?.status === "grace_period" && <p className="notice-bad">{t("seller.overview.graceNotice", { d: date(graceEnd, locale) })} <Link href={L("/seller/billing")} className="underline">{t("seller.overview.payNow")}</Link></p>}
      {sp?.status === "expired" && <p className="notice-bad">{t("seller.overview.expiredNotice")} <Link href={L("/seller/billing")} className="underline">{t("seller.overview.payNow")}</Link></p>}
      <section className="card">
        <h2 className="serif mb-3 text-2xl">{t("seller.overview.membership")}</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-soft">{t("seller.overview.status")}</dt><dd><StatusTag status={sp?.status ?? ""} label={t(`common.status.${sp?.status}`)} /></dd></div>
          <div><dt className="text-soft">{t("seller.overview.verification")}</dt><dd><StatusTag status={sp?.verification_status ?? ""} label={t(`common.status.${sp?.verification_status}`)} /></dd></div>
          <div><dt className="text-soft">{t("seller.overview.start")}</dt><dd>{date(m?.start_date, locale)}</dd></div>
          <div><dt className="text-soft">{t("seller.overview.expiry")}</dt><dd>{date(m?.expiry_date, locale)}</dd></div>
          <div><dt className="text-soft">{t("seller.overview.daysLeft")}</dt><dd>{left ?? "—"}</dd></div>
          <div><dt className="text-soft">{t("seller.overview.nextFee")}</dt><dd>{rm(RENEWAL_FEE)}</dd></div>
        </dl>
      </section>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="serif text-2xl">{t("seller.overview.performance", { n: days })}</h2>
          <div className="flex gap-1">{[7, 30, 90].map((n) => <Link key={n} href={`?days=${n}`} className={`chip ${n === days ? "border-emerald" : ""}`}>{n}d</Link>)}</div></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label={t("seller.overview.visitors")} value={num(d.store_visitors)} />
          <Stat label={t("seller.overview.uniqueVisitors")} value={num(d.unique_visitors_est)} />
          <Stat label={t("seller.overview.productViews")} value={num(d.product_views)} />
          <Stat label={t("seller.overview.whatsapp")} value={num(d.whatsapp_clicks)} />
          <Stat label={t("seller.overview.external")} value={num(d.external_clicks)} />
        </div>
        <p className="mt-2 text-xs text-soft">{t("seller.overview.clicksNote")}</p>
      </section>
      <section>
        <h2 className="serif mb-3 text-2xl">{t("seller.overview.financial")}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t("seller.overview.declared")} value={num(d.declared_units)} />
          <Stat label={t("seller.overview.approved")} value={num(d.approved_units)} />
          <Stat label={t("seller.overview.accrued")} value={rm(d.commission_accrued)} />
          <Stat label={t("seller.overview.outstanding")} value={rm(d.commission_outstanding)} />
        </div>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        <div className="card"><h3 className="mb-2 font-medium">{t("seller.overview.bestSelling")}</h3>{list(d.best_selling as unknown as { name: string; n: number }[])}</div>
        <div className="card"><h3 className="mb-2 font-medium">{t("seller.overview.mostViewed")}</h3>{list(d.top_viewed as unknown as { name: string; n: number }[])}</div>
        <div className="card"><h3 className="mb-2 font-medium">{t("seller.overview.mostFav")}</h3>{list(d.top_favourited as unknown as { name: string; n: number }[])}</div>
      </section>
      {(anns ?? []).length > 0 && (
        <section className="card"><h2 className="serif mb-2 text-2xl">{t("seller.nav.announcements")}</h2>
          <ul className="space-y-2">{(anns ?? []).map((a) => { const tr = (a.t as { locale: string; title: string; body: string }[]).find((x) => x.locale === locale); return <li key={a.id}><b>{tr?.title}</b><p className="text-sm">{tr?.body}</p></li>; })}</ul></section>
      )}
    </div>
  );
}
