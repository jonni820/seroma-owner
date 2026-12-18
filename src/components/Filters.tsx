import { getTaxonomy, MY_STATES, CONCENTRATIONS, type Filters } from "@/lib/data";
import { makeT, pick } from "@/lib/i18n";

export async function FiltersForm({ locale, f, action }: { locale: string; f: Filters; action: string }) {
  const t = makeT(locale);
  const tax = await getTaxonomy();
  const sel = (name: keyof Filters, label: string, opts: [string, string][]) => (
    <div className="field"><label className="label" htmlFor={`f-${name}`}>{label}</label>
      <select id={`f-${name}`} name={name} defaultValue={f[name] ?? ""} className="input"><option value="">{t("common.explore.any")}</option>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
  );
  return (
    <form action={action} className="card">
      <p className="serif mb-3 text-2xl">{t("common.explore.filters")}</p>
      <div className="field"><label className="label" htmlFor="f-q">{t("common.explore.q")}</label><input id="f-q" name="q" defaultValue={f.q} className="input" /></div>
      {sel("family", t("common.product.family"), tax.families.map((x) => [x.slug, pick(locale, x.name_ms, x.name_en)]))}
      {sel("top", t("common.product.top"), tax.notes.filter((n) => n.tier === "top").map((n) => [n.name, n.name]))}
      {sel("middle", t("common.product.middle"), tax.notes.filter((n) => n.tier === "middle").map((n) => [n.name, n.name]))}
      {sel("base", t("common.product.base"), tax.notes.filter((n) => n.tier === "base").map((n) => [n.name, n.name]))}
      {sel("usage", t("common.product.usage"), tax.usage.map((x) => [x.slug, pick(locale, x.name_ms, x.name_en)]))}
      {sel("conc", t("common.product.concentration"), CONCENTRATIONS.map((c) => [c, c]))}
      {sel("gender", t("common.product.gender"), [["men", t("common.gender.men")], ["women", t("common.gender.women")], ["unisex", t("common.gender.unisex")]])}
      {sel("state", t("common.explore.state"), MY_STATES.map((s) => [s, s]))}
      <div className="grid grid-cols-2 gap-2">
        <div className="field"><label className="label" htmlFor="f-min">{t("common.explore.minPrice")}</label><input id="f-min" name="min" type="number" min="0" defaultValue={f.min} className="input" /></div>
        <div className="field"><label className="label" htmlFor="f-max">{t("common.explore.maxPrice")}</label><input id="f-max" name="max" type="number" min="0" defaultValue={f.max} className="input" /></div>
      </div>
      <div className="field"><label className="label" htmlFor="f-size">{t("common.explore.size")}</label><input id="f-size" name="size" type="number" min="1" defaultValue={f.size} className="input" /></div>
      {sel("sort", t("common.explore.sort"), [["new", t("common.explore.sortNew")], ["price_asc", t("common.explore.sortPriceAsc")], ["price_desc", t("common.explore.sortPriceDesc")], ["name", t("common.explore.sortName")]])}
      <div className="flex gap-2"><button className="btn-primary flex-1">{t("common.explore.apply")}</button><a href={action} className="btn">{t("common.explore.reset")}</a></div>
    </form>
  );
}
