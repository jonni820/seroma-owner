import type { Metadata } from "next";
import Link from "next/link";
import { href, makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth";
import { date } from "@/lib/format";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("forum.title"), alternates: alternates(locale, "/forum") };
}

export default async function Forum({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ cat?: string; q?: string; tab?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const s = await getSession();
  let cats: { id: string; slug: string; name_ms: string; name_en: string }[] = [];
  let posts: { id: string; title: string; body: string; created_at: string; category_id: string; likes: { count: number }[]; comments: { count: number }[] }[] = [];
  if (hasSupabaseEnv()) {
    const sb = await createClient();
    cats = (await sb.from("forum_categories").select("id, slug, name_ms, name_en").order("sort")).data ?? [];
    let q = sb.from("forum_posts").select("id, title, body, created_at, category_id, likes:forum_likes(count), comments:forum_comments(count)").in("status", ["published", "reported"]).order("created_at", { ascending: false }).limit(100);
    const cat = cats.find((c) => c.slug === sp.cat);
    if (cat) q = q.eq("category_id", cat.id);
    const term = (sp.q ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
    if (term) q = q.or(`title.ilike.%${term}%,body.ilike.%${term}%`);
    posts = ((await q).data ?? []) as typeof posts;
  }
  if (sp.tab === "trending") {
    const since = Date.now() - 30 * 864e5;
    posts = posts.filter((p) => Date.parse(p.created_at) > since).sort((a, b) => (b.likes[0]?.count ?? 0) + (b.comments[0]?.count ?? 0) * 2 - (a.likes[0]?.count ?? 0) - (a.comments[0]?.count ?? 0) * 2);
  }
  const catName = (id: string) => { const c = cats.find((x) => x.id === id); return c ? pick(locale, c.name_ms, c.name_en) : ""; };
  const qs = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ ...sp, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <div className="wrap py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h1">{t("forum.title")}</h1><p className="muted">{t("forum.intro")}</p></div>
        {s.userId ? <Link href={L("/forum/new")} className="btn-primary">{t("forum.new")}</Link> : <Link href={L("/login?next=/forum/new")} className="btn">{t("forum.loginToPost")}</Link>}
      </div>
      <form className="mt-6 flex gap-2" role="search"><input name="q" defaultValue={sp.q} className="input" placeholder={t("forum.searchPlaceholder")} />{sp.cat && <input type="hidden" name="cat" value={sp.cat} />}<button className="btn">{t("common.common.search")}</button></form>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={qs({ tab: undefined })} className={`chip ${sp.tab !== "trending" ? "border-emerald" : ""}`}>{t("forum.latest")}</Link>
        <Link href={qs({ tab: "trending" })} className={`chip ${sp.tab === "trending" ? "border-emerald" : ""}`}>{t("forum.trending")}</Link>
        <span className="mx-2 border-l border-line" />
        <Link href={qs({ cat: undefined })} className="chip">{t("forum.all")}</Link>
        {cats.map((c) => <Link key={c.id} href={qs({ cat: c.slug })} className={`chip ${sp.cat === c.slug ? "border-emerald bg-emerald text-warm" : ""}`}>{pick(locale, c.name_ms, c.name_en)}</Link>)}
      </div>
      <ul className="mt-6 space-y-3">
        {posts.length === 0 && <li className="muted">{t("forum.empty")}</li>}
        {posts.map((p) => (
          <li key={p.id} className="card">
            <span className="tag">{catName(p.category_id)}</span>
            <Link href={L(`/forum/${p.id}`)} className="serif mt-1 block text-2xl hover:underline">{p.title}</Link>
            <p className="line-clamp-2 text-sm text-soft">{p.body}</p>
            <p className="mt-2 text-xs text-soft">{date(p.created_at, locale)} · {t("forum.likes", { n: p.likes[0]?.count ?? 0 })} · {t("forum.comments", { n: p.comments[0]?.count ?? 0 })}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
