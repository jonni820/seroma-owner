import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT, pick } from "@/lib/i18n";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStores } from "@/lib/data";
import { createPost } from "@/app/actions/public";

export default async function NewPost({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ product?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireUser(locale, "/forum/new");
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: cats }, { data: products }, stores] = await Promise.all([
    sb.from("forum_categories").select("id, name_ms, name_en").order("sort"),
    sb.from("products").select("id, name").eq("status", "published").order("name").limit(500),
    getStores(),
  ]);
  return (
    <div className="wrap max-w-3xl py-8">
      <h1 className="h1 mb-2">{t("forum.new")}</h1>
      <p className="muted mb-6 text-sm">{t("forum.guidelines")}</p>
      <ActionForm action={createPost} className="card">
        <div className="field"><label className="label" htmlFor="category_id">{t("forum.category")}</label>
          <select id="category_id" name="category_id" className="input" required>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{pick(locale, c.name_ms, c.name_en)}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="title">{t("forum.postTitle")}</label><input id="title" name="title" className="input" required minLength={4} maxLength={160} /></div>
        <div className="field"><label className="label" htmlFor="body">{t("forum.body")}</label><textarea id="body" name="body" className="input min-h-40" required minLength={4} maxLength={10000} /></div>
        <div className="field"><label className="label" htmlFor="image">{t("forum.image")}</label><input id="image" name="image" type="file" accept="image/jpeg,image/png,image/webp" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field"><label className="label" htmlFor="lp">{t("forum.linkProduct")}</label>
            <select id="lp" name="linked_product_id" className="input" defaultValue={sp.product ?? ""}><option value="">—</option>{(products ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="field"><label className="label" htmlFor="ls">{t("forum.linkStore")}</label>
            <select id="ls" name="linked_store_id" className="input"><option value="">—</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.store_name}</option>)}</select></div>
        </div>
        <SubmitButton>{t("forum.publish")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
