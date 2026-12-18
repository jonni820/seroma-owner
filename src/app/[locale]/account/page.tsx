import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { href, makeT, pick } from "@/lib/i18n";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { saveProfile, markAllRead } from "@/app/actions/public";

export default async function Account({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireUser(locale, "/account");
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const sb = await createClient();
  const [{ data: prof }, { data: pref }, { data: notes }] = await Promise.all([
    sb.from("profiles").select("full_name, phone, locale").eq("id", s.userId!).single(),
    sb.from("notification_preferences").select("*").eq("user_id", s.userId!).maybeSingle(),
    sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(50),
  ]);
  const chk = (k: string, label: string, def: boolean) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={k} defaultChecked={(pref as Record<string, boolean> | null)?.[k] ?? def} /> {label}</label>
  );
  return (
    <div className="wrap py-8">
      <h1 className="h1 mb-6">{t("common.account.title")}</h1>
      <div className="grid gap-6 md:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <ActionForm action={saveProfile} className="card">
            <h2 className="serif mb-3 text-2xl">{t("common.account.profile")}</h2>
            <p className="mb-3 text-sm text-soft">{s.email}</p>
            <div className="field"><label className="label" htmlFor="full_name">{t("common.auth.fullName")}</label><input id="full_name" name="full_name" defaultValue={prof?.full_name ?? ""} className="input" maxLength={120} /></div>
            <div className="field"><label className="label" htmlFor="phone">{t("common.account.phone")}</label><input id="phone" name="phone" defaultValue={prof?.phone ?? ""} className="input" maxLength={30} /></div>
            <div className="field"><label className="label" htmlFor="loc">{t("common.account.language")}</label>
              <select id="loc" name="locale" defaultValue={prof?.locale ?? "ms"} className="input"><option value="ms">Bahasa Melayu</option><option value="en">English</option></select></div>
            <h3 className="mt-4 mb-2 font-medium">{t("common.account.prefs")}</h3>
            <div className="space-y-1">
              {chk("announcement_email", t("common.account.prefAnnouncement"), true)}{chk("forum_email", t("common.account.prefForum"), true)}
              {chk("review_email", t("common.account.prefReview"), true)}{chk("marketing_email", t("common.account.prefMarketing"), false)}
            </div>
            <p className="mt-2 text-xs text-soft">{t("common.account.prefNote")}</p>
            <div className="mt-4"><SubmitButton>{t("common.account.save")}</SubmitButton></div>
          </ActionForm>
          <div className="card space-y-2 text-sm">
            <Link href={L("/account/security")} className="block underline">🔐 {t("common.account.security")}</Link>
            <Link href={L("/account/password")} className="block underline">🔑 {t("common.auth.resetTitle")}</Link>
            <Link href={L("/support")} className="block underline">💬 {t("common.account.myTickets")}</Link>
            <Link href={L("/favourites")} className="block underline">♥ {t("common.nav.favourites")}</Link>
            {!s.sellerId && <Link href={L("/become-seller")} className="block underline">🏷️ {t("common.nav.becomeSeller")}</Link>}
          </div>
        </div>
        <section className="card">
          <div className="mb-3 flex items-center justify-between"><h2 className="serif text-2xl">{t("common.account.notifications")}</h2>
            <form action={markAllRead}><button className="btn btn-sm">{t("common.account.markAllRead")}</button></form></div>
          {!notes?.length && <p className="muted">{t("common.account.noNotifications")}</p>}
          <ul className="divide-y divide-line">{(notes ?? []).map((n) => (
            <li key={n.id} className={`py-3 ${n.read_at ? "opacity-70" : ""}`}>
              <p className="font-medium">{!n.read_at && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-gold" />}{pick(locale, n.title_ms, n.title_en)}</p>
              {(n.body_ms || n.body_en) && <p className="text-sm">{pick(locale, n.body_ms, n.body_en)}</p>}
              <p className="text-xs text-soft">{dateTime(n.created_at, locale)} {n.link && <Link href={L(n.link)} className="ml-2 underline">{t("common.common.view")}</Link>}</p>
            </li>))}</ul>
        </section>
      </div>
    </div>
  );
}
