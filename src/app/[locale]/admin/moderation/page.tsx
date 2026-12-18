import Link from "next/link";
import { href, makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { moderateContent } from "@/app/actions/admin";

export default async function Moderation({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: posts }, { data: comments }, { data: reviews }] = await Promise.all([
    sb.from("forum_posts").select("id, title, body, status, created_at, reports:forum_reports(reason)").in("status", ["reported", "pending"]).order("created_at"),
    sb.from("forum_comments").select("id, post_id, body, status, created_at, reports:forum_reports(reason)").in("status", ["reported", "pending"]).order("created_at"),
    sb.from("product_reviews").select("id, body, rating, status, created_at, product:products(name,slug), reports:product_review_reports(reason)").eq("status", "reported").order("created_at"),
  ]);
  const Btns = ({ table, id }: { table: "forum_posts" | "forum_comments" | "product_reviews"; id: string }) => (
    <div className="mt-2 flex gap-2"><form action={moderateContent.bind(null, table, id, "published")}><button className="btn btn-sm">{t("admin.mod.keep")}</button></form>
      <form action={moderateContent.bind(null, table, id, "removed")}><button className="btn-danger btn-sm">{t("admin.mod.remove")}</button></form></div>
  );
  const reasons = (r: unknown) => ((r ?? []) as { reason: string }[]).map((x) => x.reason).join(" · ");
  return (
    <div className="space-y-8">
      <h1 className="h1">{t("admin.mod.title")}</h1>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.mod.posts")}</h2>{!posts?.length && <p className="muted">{t("admin.mod.empty")}</p>}
        <ul className="space-y-2">{(posts ?? []).map((p) => <li key={p.id} className="card p-4"><Link href={href(locale, `/forum/${p.id}`)} className="font-medium underline">{p.title}</Link>
          <p className="line-clamp-3 text-sm">{p.body}</p><p className="text-xs text-bad">{reasons(p.reports)}</p><p className="text-xs text-soft">{dateTime(p.created_at, locale)}</p><Btns table="forum_posts" id={p.id} /></li>)}</ul></section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.mod.comments")}</h2>{!comments?.length && <p className="muted">{t("admin.mod.empty")}</p>}
        <ul className="space-y-2">{(comments ?? []).map((c) => <li key={c.id} className="card p-4"><p className="text-sm">{c.body}</p><p className="text-xs text-bad">{reasons(c.reports)}</p>
          <Link href={href(locale, `/forum/${c.post_id}`)} className="text-xs underline">↗</Link><Btns table="forum_comments" id={c.id} /></li>)}</ul></section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.mod.reviews")}</h2>{!reviews?.length && <p className="muted">{t("admin.mod.empty")}</p>}
        <ul className="space-y-2">{(reviews ?? []).map((r) => <li key={r.id} className="card p-4"><p className="text-sm">★{r.rating} · {(r.product as unknown as { name: string })?.name}</p><p>{r.body}</p>
          <p className="text-xs text-bad">{reasons(r.reports)}</p><Btns table="product_reviews" id={r.id} /></li>)}</ul></section>
    </div>
  );
}
