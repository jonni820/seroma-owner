import Link from "next/link";
import { Stat } from "@/components/ui";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { num } from "@/lib/format";

export default async function Analytics({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ days?: string }> }) {
  const { locale } = await params;
  const days = Math.min(365, Math.max(1, parseInt((await searchParams).days ?? "30") || 30));
  const t = makeT(locale);
  const sb = await createClient();
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const [{ data }, { data: pv }, { data: sv }] = await Promise.all([
    sb.rpc("admin_overview", { p_days: days }),
    sb.from("product_views").select("product_id, product:products(name)").gte("created_at", since).limit(20000),
    sb.from("store_views").select("store_id, store:seller_stores(store_name)").gte("created_at", since).limit(20000),
  ]);
  const k = (data ?? {}) as Record<string, number> & { top_pages: { path: string; n: number }[]; devices: { device: string; n: number }[]; sources: { source: string; n: number }[]; daily: { d: string; n: number }[] };
  const count = <T,>(rows: T[] | null, key: (r: T) => string) => Object.entries((rows ?? []).reduce<Record<string, number>>((a, r) => { const x = key(r); a[x] = (a[x] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const topProducts = count(pv, (r) => (r.product as unknown as { name: string } | null)?.name ?? "?");
  const topStores = count(sv, (r) => (r.store as unknown as { store_name: string } | null)?.store_name ?? "?");
  const max = Math.max(1, ...(k.daily ?? []).map((d) => d.n));
  const ranges: [number, string][] = [[1, "today"], [7, "d7"], [30, "d30"], [90, "d90"]];
  const List = ({ title, rows }: { title: string; rows: [string, number][] }) => (
    <div className="card"><h2 className="mb-2 font-medium">{title}</h2><ol className="space-y-1 text-sm">{rows.map(([l, n]) => <li key={l} className="flex justify-between gap-2"><span className="truncate">{l}</span><b>{num(n)}</b></li>)}</ol></div>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="h1">{t("admin.an.title")}</h1>
        <div className="flex gap-1">{ranges.map(([n, key]) => <Link key={n} href={`?days=${n}`} className={`chip ${n === days ? "border-emerald" : ""}`}>{t(`analytics.${key}`)}</Link>)}</div></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{["visitors", "unique_visitors_est", "page_views", "visitors_today", "live_visitors_est"].map((id) => <Stat key={id} label={t(`admin.k.${id}`)} value={num(k[id])} />)}</div>
      <p className="text-xs text-soft">{t("analytics.estimateNote")} {t("analytics.privacyNote")} {t("analytics.notSales")}</p>
      <section className="card"><h2 className="mb-3 font-medium">{t("analytics.daily")}</h2>
        <div className="flex h-40 items-end gap-1" role="img" aria-label={t("analytics.daily")}>{(k.daily ?? []).map((d) => <div key={d.d} title={`${d.d}: ${d.n}`} className="flex-1 rounded-t bg-emerald" style={{ height: `${(d.n / max) * 100}%`, minHeight: 2 }} />)}</div></section>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <List title={t("analytics.topPages")} rows={(k.top_pages ?? []).map((x) => [x.path, x.n])} />
        <List title={t("analytics.topProducts")} rows={topProducts} />
        <List title={t("analytics.topStores")} rows={topStores} />
        <List title={t("analytics.devices")} rows={(k.devices ?? []).map((x) => [x.device, x.n])} />
        <List title={t("analytics.sources")} rows={(k.sources ?? []).map((x) => [x.source, x.n])} />
      </div>
    </div>
  );
}
