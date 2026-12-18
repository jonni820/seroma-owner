import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { saveSettings } from "@/app/actions/admin";

export default async function Settings({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: sections }, { data: settings }] = await Promise.all([
    sb.from("homepage_section_settings").select("*").order("sort"), sb.from("platform_settings").select("*"),
  ]);
  const v = (k: string) => String((settings ?? []).find((s) => s.key === k)?.value ?? "");
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("admin.set.title")}</h1>
      <p className="notice">{t("admin.set.fixedRules")}</p>
      <ActionForm action={saveSettings} className="space-y-6">
        <section className="card"><h2 className="serif mb-3 text-2xl">{t("admin.set.homepage")}</h2>
          <table className="table"><thead><tr><th></th><th>{t("admin.set.enabled")}</th><th>{t("admin.set.order")}</th></tr></thead>
            <tbody>{(sections ?? []).map((s) => <tr key={s.key}><td>{s.key}</td><td><input type="checkbox" name={`sec_${s.key}`} defaultChecked={s.enabled} aria-label={s.key} /></td><td><input name={`sort_${s.key}`} type="number" defaultValue={s.sort} className="input w-20" aria-label={t("admin.set.order")} /></td></tr>)}</tbody></table></section>
        <section className="card"><h2 className="serif mb-3 text-2xl">{t("admin.set.settings")}</h2>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <label className="label field">Trending (hari/days)<select name="trending_period_days" defaultValue={v("trending_period_days")} className="input mt-1"><option value="7">7</option><option value="30">30</option></select></label>
            <label className="label field">commission_invoice_frequency<select name="commission_invoice_frequency" defaultValue={v("commission_invoice_frequency")} className="input mt-1"><option value="manual">manual</option><option value="monthly">monthly</option></select></label>
            <label className="label field">commission_payment_terms_days<input name="commission_payment_terms_days" type="number" defaultValue={v("commission_payment_terms_days")} className="input mt-1" /></label>
            <label className="label field">hidden_gems_new_seller_days<input name="hidden_gems_new_seller_days" type="number" defaultValue={v("hidden_gems_new_seller_days")} className="input mt-1" /></label>
            <label className="label field">analytics_retention_days<input name="analytics_retention_days" type="number" defaultValue={v("analytics_retention_days")} className="input mt-1" /></label>
          </div>
          <ul className="mt-2 text-xs text-soft">{(settings ?? []).map((s) => <li key={s.key}><b>{s.key}</b>: {s.description}</li>)}</ul></section>
        <SubmitButton>{t("common.common.save")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
