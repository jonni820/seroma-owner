import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusTag } from "@/components/ui";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { saveAnnouncement, setAnnouncementStatus } from "@/app/actions/admin";

export default async function AdminAnnouncements({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const { data } = await sb.from("announcements").select("*, t:announcement_translations(locale,title), reads:announcement_reads(count)").is("deleted_at", null).order("created_at", { ascending: false }).limit(100);
  const auds = t("admin.ann.audiences").split("|").map((x) => x.split(":"));
  const cats = t("admin.ann.categories").split("|");
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("admin.ann.title")}</h1>
      <details className="card"><summary className="cursor-pointer font-medium">+ {t("admin.ann.new")}</summary>
        <ActionForm action={saveAnnouncement} className="mt-4">
          <div className="grid gap-x-4 sm:grid-cols-3">
            <label className="label field">{t("admin.ann.category")}<select name="category" className="input mt-1">{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="label field">{t("admin.ann.audience")}<select name="audience" className="input mt-1">{auds.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="label field">{t("admin.ann.priority")}<input name="priority" type="number" min="0" max="9" defaultValue="0" className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.titleMs")}<input name="title_ms" required maxLength={200} className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.titleEn")}<input name="title_en" maxLength={200} className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.cta")}<input name="cta_url" maxLength={300} className="input mt-1" /></label>
          </div>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <label className="label field">{t("admin.ann.bodyMs")}<textarea name="body_ms" required className="input mt-1 min-h-24" /></label>
            <label className="label field">{t("admin.ann.bodyEn")}<textarea name="body_en" className="input mt-1 min-h-24" /></label>
            <label className="label field">{t("admin.ann.publishAt")}<input name="publish_at" type="datetime-local" className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.expiresAt")}<input name="expires_at" type="datetime-local" className="input mt-1" /></label>
            <label className="label field">{t("admin.ann.image")}<input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block" /></label>
          </div>
          <div className="mb-3 flex flex-wrap gap-4 text-sm"><label><input type="checkbox" name="pinned" /> {t("admin.ann.pinned")}</label><label><input type="checkbox" name="banner" /> {t("admin.ann.banner")}</label></div>
          <div className="flex gap-2"><SubmitButton name="intent" value="publish">{t("admin.ann.publish")}</SubmitButton><SubmitButton name="intent" value="draft" className="btn">{t("admin.ann.saveDraft")}</SubmitButton></div>
        </ActionForm>
      </details>
      <ul className="space-y-2">{(data ?? []).map((a) => {
        const tr = (a.t as { locale: string; title: string }[]).find((x) => x.locale === locale);
        return (
          <li key={a.id} className="card p-4"><div className="flex flex-wrap justify-between gap-2"><span><b>{tr?.title}</b> <span className="tag">{a.category}</span> <span className="tag">{a.audience}</span>{a.pinned && " 📌"}</span>
            <StatusTag status={a.status} label={t(`common.status.${a.status}`)} /></div>
            <p className="text-xs text-soft">{dateTime(a.publish_at, locale)} → {dateTime(a.expires_at, locale)} · {t("admin.ann.reads", { n: (a.reads as { count: number }[])[0]?.count ?? 0 })}</p>
            <div className="mt-2 flex gap-2">
              {a.status !== "published" && <form action={setAnnouncementStatus.bind(null, a.id, "published")}><button className="btn btn-sm">{t("common.status.published")}</button></form>}
              {a.status === "published" && <form action={setAnnouncementStatus.bind(null, a.id, "expired")}><button className="btn btn-sm">{t("common.status.expired")}</button></form>}
              <form action={setAnnouncementStatus.bind(null, a.id, "deleted")}><button className="btn-danger btn-sm">{t("common.common.delete")}</button></form>
            </div></li>);
      })}</ul>
    </div>
  );
}
