import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT, pick } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { addTaxonomy, toggleTaxonomy } from "@/app/actions/admin";

export default async function Taxonomy({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: fams }, { data: notes }, { data: usage }] = await Promise.all([
    sb.from("fragrance_families").select("*").order("sort"), sb.from("fragrance_notes").select("*").order("tier").order("sort"), sb.from("recommended_usage_categories").select("*").order("sort"),
  ]);
  const Chip = ({ table, id, active, label }: { table: "fragrance_families" | "fragrance_notes"; id: string; active: boolean; label: string }) => (
    <form action={toggleTaxonomy.bind(null, table, id, !active)}><button className={`chip ${active ? "" : "line-through opacity-50"}`} title={t("admin.tax.active")}>{label}</button></form>
  );
  return (
    <div className="space-y-8">
      <h1 className="h1">{t("admin.tax.title")}</h1>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.tax.families")}</h2><div className="flex flex-wrap gap-2">{(fams ?? []).map((f) => <Chip key={f.id} table="fragrance_families" id={f.id} active={f.is_active} label={pick(locale, f.name_ms, f.name_en)} />)}</div></section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.tax.notes")}</h2>{["top", "middle", "base"].map((tier) => <div key={tier} className="mb-2"><p className="text-sm text-soft">{t(`common.product.${tier}`)}</p><div className="flex flex-wrap gap-2">{(notes ?? []).filter((n) => n.tier === tier).map((n) => <Chip key={n.id} table="fragrance_notes" id={n.id} active={n.is_active} label={n.name} />)}</div></div>)}</section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.tax.usage")}</h2><div className="flex flex-wrap gap-2">{(usage ?? []).map((u) => <span key={u.id} className="chip">{pick(locale, u.name_ms, u.name_en)}</span>)}</div></section>
      <ActionForm action={addTaxonomy} className="card">
        <h2 className="serif mb-2 text-xl">{t("admin.tax.add")}</h2>
        <div className="grid gap-x-4 sm:grid-cols-4">
          <label className="label field">Jenis/Type<select name="kind" className="input mt-1"><option value="family">{t("admin.tax.families")}</option><option value="note">{t("admin.tax.notes")}</option><option value="usage">{t("admin.tax.usage")}</option></select></label>
          <label className="label field">{t("admin.tax.nameEn")}<input name="name_en" required className="input mt-1" /></label>
          <label className="label field">{t("admin.tax.nameMs")}<input name="name_ms" className="input mt-1" /></label>
          <label className="label field">{t("admin.tax.tier")}<select name="tier" className="input mt-1"><option value="top">top</option><option value="middle">middle</option><option value="base">base</option></select></label>
        </div>
        <SubmitButton>{t("admin.tax.add")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
