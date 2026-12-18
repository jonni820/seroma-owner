import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { ShareButton } from "@/components/ShareButton";
import { href, makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth";
import { mediaUrl, getStores } from "@/lib/data";
import { dateTime } from "@/lib/format";
import { addComment, toggleLike, reportForum } from "@/app/actions/public";

const UUID = /^[0-9a-f-]{36}$/;

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id) || !hasSupabaseEnv()) return {};
  const sb = await createClient();
  const { data } = await sb.from("forum_posts").select("title, body").eq("id", id).maybeSingle();
  return data ? { title: data.title, description: data.body.slice(0, 160) } : {};
}

export default async function Post({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!UUID.test(id) || !hasSupabaseEnv()) notFound();
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const s = await getSession();
  const sb = await createClient();
  const { data: post } = await sb.from("forum_posts").select("*, cat:forum_categories(name_ms,name_en), product:products(name,slug)").eq("id", id).maybeSingle();
  if (!post) notFound();
  const [{ data: comments }, { count: likes }, { data: myLike }, { data: myFollow }] = await Promise.all([
    sb.from("forum_comments").select("id, parent_id, author_id, body, created_at, status").eq("post_id", id).in("status", ["published", "reported"]).order("created_at"),
    sb.from("forum_likes").select("post_id", { count: "exact", head: true }).eq("post_id", id),
    s.userId ? sb.from("forum_likes").select("post_id").eq("post_id", id).eq("user_id", s.userId).maybeSingle() : Promise.resolve({ data: null }),
    s.userId ? sb.from("forum_follows").select("post_id").eq("post_id", id).eq("user_id", s.userId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const ids = [post.author_id, ...(comments ?? []).map((c) => c.author_id)];
  const { data: names } = await sb.from("public_profiles").select("id, display_name").in("id", ids);
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.display_name]));
  const store = post.linked_store_id ? (await getStores()).find((x) => x.id === post.linked_store_id) : null;
  const like = toggleLike.bind(null, id, "like");
  const follow = toggleLike.bind(null, id, "follow");
  const top = (comments ?? []).filter((c) => !c.parent_id);
  const replies = (pid: string) => (comments ?? []).filter((c) => c.parent_id === pid);
  const Report = ({ field, value }: { field: string; value: string }) => s.userId ? (
    <details className="text-xs"><summary className="cursor-pointer text-soft">{t("forum.report")}</summary>
      <ActionForm action={reportForum} className="mt-1 flex gap-2"><input type="hidden" name={field} value={value} /><input name="reason" className="input" required maxLength={300} placeholder={t("forum.reportReason")} /><SubmitButton className="btn btn-sm">{t("common.common.submit")}</SubmitButton></ActionForm></details>) : null;
  return (
    <div className="wrap max-w-3xl py-8">
      <Link href={L("/forum")} className="text-sm underline">← {t("forum.title")}</Link>
      <article className="card mt-4">
        {post.status === "pending" && <p className="notice mb-3">{t("forum.pendingNote")}</p>}
        <span className="tag">{pick(locale, post.cat?.name_ms, post.cat?.name_en)}</span>
        <h1 className="h1 mt-2">{post.title}</h1>
        <p className="text-sm text-soft">{nameOf.get(post.author_id)} · {dateTime(post.created_at, locale)}</p>
        <p className="mt-4 whitespace-pre-line">{post.body}</p>
        {post.image_path && <img src={mediaUrl(post.image_path)!} alt="" className="mt-4 max-h-96 rounded-xl object-contain" />}
        {(post.product || store) && <p className="mt-4 flex flex-wrap gap-2 text-sm">{t("forum.linked")}:
          {post.product && <Link href={L(`/products/${post.product.slug}`)} className="chip">{post.product.name}</Link>}
          {store && <Link href={L(`/stores/${store.slug}`)} className="chip">{store.store_name}</Link>}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {s.userId ? <>
            <form action={like}><button className={`btn btn-sm ${myLike ? "bg-emerald text-warm" : ""}`}>♥ {myLike ? t("forum.unlike") : t("forum.like")} ({likes ?? 0})</button></form>
            <form action={follow}><button className="btn btn-sm">{myFollow ? t("forum.unfollow") : t("forum.follow")}</button></form>
          </> : <span className="text-sm">♥ {likes ?? 0}</span>}
          <ShareButton label={t("forum.share")} copied={t("common.product.copied")} title={post.title} />
          <Report field="post_id" value={id} />
        </div>
      </article>
      <section className="mt-6">
        <h2 className="h2">{t("forum.comments", { n: comments?.length ?? 0 })}</h2>
        <ul className="space-y-3">{top.map((c) => (
          <li key={c.id} className="card">
            <p className="text-sm"><b>{nameOf.get(c.author_id)}</b> <span className="text-soft">· {dateTime(c.created_at, locale)}</span></p>
            <p className="mt-1 whitespace-pre-line">{c.body}</p>
            <ul className="ml-4 mt-2 space-y-2 border-l border-line pl-3">{replies(c.id).map((r) => (
              <li key={r.id}><p className="text-sm"><b>{nameOf.get(r.author_id)}</b> <span className="text-soft">· {dateTime(r.created_at, locale)}</span></p><p className="whitespace-pre-line text-sm">{r.body}</p><Report field="comment_id" value={r.id} /></li>))}</ul>
            <div className="mt-2 flex flex-wrap gap-3">
              {s.userId && <details className="text-sm"><summary className="cursor-pointer text-soft">{t("forum.reply")}</summary>
                <ActionForm action={addComment} className="mt-2 flex gap-2"><input type="hidden" name="post_id" value={id} /><input type="hidden" name="parent_id" value={c.id} />
                  <input name="body" className="input" required maxLength={5000} /><SubmitButton className="btn btn-sm">{t("forum.reply")}</SubmitButton></ActionForm></details>}
              <Report field="comment_id" value={c.id} />
            </div>
          </li>))}</ul>
        {s.userId ? (
          <ActionForm action={addComment} className="card mt-4"><input type="hidden" name="post_id" value={id} />
            <label className="label" htmlFor="cbody">{t("forum.writeComment")}</label><textarea id="cbody" name="body" className="input min-h-24" required maxLength={5000} />
            <div className="mt-2"><SubmitButton>{t("common.common.submit")}</SubmitButton></div></ActionForm>
        ) : <p className="mt-4"><Link href={L(`/login?next=/forum/${id}`)} className="underline">{t("forum.loginToPost")}</Link></p>}
      </section>
    </div>
  );
}
