import type { Metadata } from "next";
import { ProductCard } from "@/components/ProductCard";
import { getTaxonomy, hydrate, getMyFavouriteIds, MY_STATES, CONCENTRATIONS } from "@/lib/data";
import { href, makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("common.find.title"), alternates: alternates(locale, "/find") };
}

type SP = { family?: string | string[]; note?: string | string[]; usage?: string; conc?: string; budget?: string; state?: string; go?: string };
const arr = (v?: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []);

/** 7.9 — padanan pilihan berdasarkan maklumat penjual sahaja; sebab padanan ditunjukkan (7.11) */
export default async function Find({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = makeT(locale);
  const tax = await getTaxonomy();
  const fams = arr(sp.family), notes = arr(sp.note);
  let results: { p: Awaited<ReturnType<typeof hydrate>>[number]; score: number; why: string[] }[] = [];
  if (sp.go && hasSupabaseEnv()) {
    const sb = await createClient();
    const { data } = await sb.from("products")
      .select("id, slug, name, price, size_ml, concentration, gender, published_at, seller_id, family:fragrance_families(slug,name_ms,name_en), images:product_images(path,sort), pn:product_fragrance_notes(fragrance_notes(name)), pu:product_usage_categories(recommended_usage_categories(slug))")
      .eq("status", "published").is("deleted_at", null).limit(500);
    const rows = (data ?? []) as unknown as (Parameters<typeof hydrate>[0][number] & { pn: { fragrance_notes: { name: string } }[]; pu: { recommended_usage_categories: { slug: string } }[]; family: { slug: string } })[];
    const hyd = await hydrate(rows);
    results = hyd.map((p, i) => {
      const r = rows[i];
      const why: string[] = []; let score = 0;
      const fam = r.family as unknown as { slug: string; name_ms: string; name_en: string } | null;
      if (fam && fams.includes(fam.slug)) { score += 3; why.push(pick(locale, fam.name_ms, fam.name_en)); }
      const pnotes = (r.pn ?? []).map((x) => x.fragrance_notes?.name);
      const hit = notes.filter((n) => pnotes.includes(n)); score += hit.length * 2; why.push(...hit);
      if (sp.usage && (r.pu ?? []).some((x) => x.recommended_usage_categories?.slug === sp.usage)) { score += 2; why.push(pick(locale, tax.usage.find((u) => u.slug === sp.usage)?.name_ms, tax.usage.find((u) => u.slug === sp.usage)?.name_en)); }
      if (sp.conc && p.concentration === sp.conc) { score += 1; why.push(p.concentration); }
      if (sp.state && p.store?.state === sp.state) { score += 1; why.push(sp.state); }
      if (sp.budget && +sp.budget > 0 && p.price > +sp.budget) score = -1;
      return { p, score, why };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 12);
  }
  const [favs, s] = await Promise.all([getMyFavouriteIds(), getSession()]);
  return (
    <div className="wrap py-8">
      <h1 className="h1">{t("common.find.title")}</h1>
      <p className="muted mb-6 max-w-2xl">{t("common.find.intro")}</p>
      <form action={href(locale, "/find")} className="card grid gap-6 md:grid-cols-2">
        <input type="hidden" name="go" value="1" />
        <fieldset><legend className="label">{t("common.find.family")}</legend>
          <div className="flex flex-wrap gap-2">{tax.families.map((f) => <label key={f.id} className="chip gap-1"><input type="checkbox" name="family" value={f.slug} defaultChecked={fams.includes(f.slug)} />{pick(locale, f.name_ms, f.name_en)}</label>)}</div></fieldset>
        <fieldset><legend className="label">{t("common.find.notes")}</legend>
          <div className="flex flex-wrap gap-2">{tax.notes.map((n) => <label key={n.id} className="chip gap-1"><input type="checkbox" name="note" value={n.name} defaultChecked={notes.includes(n.name)} />{n.name}</label>)}</div></fieldset>
        <div>
          <div className="field"><label className="label" htmlFor="usage">{t("common.find.occasion")}</label>
            <select id="usage" name="usage" defaultValue={sp.usage ?? ""} className="input"><option value="">{t("common.explore.any")}</option>{tax.usage.map((u) => <option key={u.id} value={u.slug}>{pick(locale, u.name_ms, u.name_en)}</option>)}</select></div>
          <div className="field"><label className="label" htmlFor="conc">{t("common.product.concentration")}</label>
            <select id="conc" name="conc" defaultValue={sp.conc ?? ""} className="input"><option value="">{t("common.explore.any")}</option>{CONCENTRATIONS.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        <div>
          <div className="field"><label className="label" htmlFor="budget">{t("common.find.budget")}</label><input id="budget" name="budget" type="number" min="0" defaultValue={sp.budget} className="input" /></div>
          <div className="field"><label className="label" htmlFor="state">{t("common.explore.state")}</label>
            <select id="state" name="state" defaultValue={sp.state ?? ""} className="input"><option value="">{t("common.explore.any")}</option>{MY_STATES.map((x) => <option key={x}>{x}</option>)}</select></div>
        </div>
        <button className="btn-primary md:col-span-2">{t("common.find.submit")}</button>
      </form>
      {sp.go && (
        <section className="mt-10">
          <h2 className="h2 mb-4">{t("common.find.results")}</h2>
          {results.length === 0 ? <p className="muted">{t("common.find.none")}</p> : (
            <div className="grid-cards">{results.map(({ p, why }) => (
              <div key={p.id}><ProductCard p={p} locale={locale} fav={favs.has(p.id)} loggedIn={!!s.userId} />
                <p className="mt-1 text-xs text-soft">{t("common.find.match", { why: why.join(", ") })}</p></div>))}</div>
          )}
        </section>
      )}
    </div>
  );
}
