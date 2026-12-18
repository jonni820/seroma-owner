import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT, pick } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { getStores } from "@/lib/data";
import { date } from "@/lib/format";
import { saveCampaign, toggleCampaign } from "@/app/actions/admin";

export default async function Campaigns({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data }, { data: products }, stores] = await Promise.all([
    sb.from("marketing_campaigns").select("*, stats:campaign_analytics(impressions, clicks)").order("starts_at", { ascending: false }),
    sb.from("products").select("id, name").eq("status", "published").order("name"),
    getStores(),
  ]);
  const kinds = t("admin.camp.kinds").split("|").map((x) => x.split(":"));
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("admin.camp.title")}</h1>
      <p className="text-xs text-soft">{t("admin.camp.analyticsNote")}</p>
      <details className="card"><summary className="cursor-pointer font-medium">+ {t("admin.camp.new")}</summary>
        <ActionForm action={saveCampaign} className="mt-4">
          <div className="grid gap-x-4 sm:grid-cols-2">
            <label className="label field">{t("admin.camp.kind")}<select name="kind" className="input mt-1">{kinds.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="label field">{t("admin.camp.store")}<select name="store_id" className="input mt-1"><option value="">—</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.store_name}</option>)}</select></label>
            <label className="label field">{t("admin.ann.titleMs")}<input name="title_ms" required className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.titleEn")}<input name="title_en" className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.bodyMs")}<textarea name="body_ms" className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.bodyEn")}<textarea name="body_en" className="input mt-1" /></label>
            <label className="label field">{t("admin.camp.starts")}<input name="starts_at" type="datetime-local" required className="input mt-1" /></label>
            <label className="label field">{t("admin.camp.ends")}<input name="ends_at" type="datetime-local" required className="input mt-1" /></label>
          </div>
          <label className="label field">{t("admin.camp.products")}<select name="products" multiple className="input mt-1 h-40">{(products ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <SubmitButton>{t("common.common.save")}</SubmitButton>
        </ActionForm>
      </details>
      <ul className="space-y-2">{(data ?? []).map((c) => {
        const stats = (c.stats as { impressions: number; clicks: number }[]).reduce((a, b) => ({ i: a.i + b.impressions, c: a.c + b.clicks }), { i: 0, c: 0 });
        return (
          <li key={c.id} className="card p-4"><div className="flex flex-wrap justify-between gap-2"><span><b>{pick(locale, c.title_ms, c.title_en)}</b> <span className="tag">{kinds.find(([v]) => v === c.kind)?.[1]}</span></span>
            <form action={toggleCampaign.bind(null, c.id, !c.is_active)}><button className={c.is_active ? "btn-primary btn-sm" : "btn btn-sm"}>{c.is_active ? "ON" : "OFF"}</button></form></div>
            <p className="text-xs text-soft">{date(c.starts_at, locale)} – {date(c.ends_at, locale)} · {t("analytics.views")}: {stats.i} · {t("analytics.clicks")}: {stats.c}</p></li>);
      })}</ul>
    </div>
  );
}
