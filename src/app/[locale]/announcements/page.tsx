import type { Metadata } from "next";
import { makeT } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth";
import { mediaUrl } from "@/lib/data";
import { date } from "@/lib/format";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("common.ann.title"), alternates: alternates(locale, "/announcements") };
}

/** Pusat Pengumuman — RLS menapis ikut audiens, tarikh terbit & tamat (13.2) */
export default async function Announcements({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const s = await getSession();
  type A = { id: string; category: string; pinned: boolean; publish_at: string | null; created_at: string; cta_url: string | null; image_path: string | null; t: { locale: string; title: string; body: string }[] };
  let list: A[] = [];
  if (hasSupabaseEnv()) {
    const sb = await createClient();
    const { data } = await sb.from("announcements").select("id, category, pinned, publish_at, created_at, cta_url, image_path, t:announcement_translations(locale,title,body)")
      .eq("status", "published").order("pinned", { ascending: false }).order("priority", { ascending: false }).order("publish_at", { ascending: false }).limit(50);
    list = (data ?? []) as A[];
    if (s.userId && list.length) await sb.from("announcement_reads").upsert(list.map((a) => ({ announcement_id: a.id, user_id: s.userId! })), { ignoreDuplicates: true });
  }
  return (
    <div className="wrap max-w-3xl py-8">
      <h1 className="h1 mb-6">{t("common.ann.title")}</h1>
      {list.length === 0 && <p className="muted">{t("common.ann.empty")}</p>}
      <ul className="space-y-4">{list.map((a) => {
        const tr = a.t.find((x) => x.locale === locale) ?? a.t[0];
        return (
          <li key={a.id} className="card">
            <div className="flex flex-wrap gap-2 text-xs"><span className="tag">{a.category}</span>{a.pinned && <span className="tag-gold">📌 {t("common.ann.pinned")}</span>}<span className="text-soft">{date(a.publish_at ?? a.created_at, locale)}</span></div>
            <h2 className="serif mt-2 text-2xl">{tr?.title}</h2>
            <p className="mt-1 whitespace-pre-line">{tr?.body}</p>
            {a.image_path && <img src={mediaUrl(a.image_path)!} alt="" className="mt-3 max-h-80 rounded-xl" />}
            {a.cta_url && <a href={a.cta_url} className="btn btn-sm mt-3">{t("common.ann.more")}</a>}
          </li>);
      })}</ul>
    </div>
  );
}
