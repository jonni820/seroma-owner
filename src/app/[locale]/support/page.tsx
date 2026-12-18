import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusTag } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { date } from "@/lib/format";
import { createTicket } from "@/app/actions/public";

const CATS = ["account", "membership", "payment", "product", "seller", "commission", "technical_issue", "forum", "other"];

export default async function Support({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const s = await getSession();
  let tickets: { id: string; ticket_no: string; subject: string; status: string; created_at: string }[] = [];
  if (s.userId) {
    const sb = await createClient();
    tickets = (await sb.from("support_tickets").select("id, ticket_no, subject, status, created_at").eq("user_id", s.userId).order("created_at", { ascending: false })).data ?? [];
  }
  return (
    <div className="wrap max-w-4xl py-8">
      <h1 className="h1">{t("support.title")}</h1>
      <p className="muted mb-6">{t("support.intro")}</p>
      {!s.userId ? <p className="notice"><Link className="underline" href={href(locale, "/login?next=/support")}>{t("support.loginFirst")}</Link></p> : (
        <div className="grid gap-6 md:grid-cols-2">
          <ActionForm action={createTicket} className="card">
            <h2 className="serif mb-3 text-2xl">{t("support.new")}</h2>
            <div className="field"><label className="label" htmlFor="category">{t("support.category")}</label>
              <select id="category" name="category" className="input">{CATS.map((c) => <option key={c} value={c}>{t(`support.cat.${c}`)}</option>)}</select></div>
            <div className="field"><label className="label" htmlFor="subject">{t("support.subject")}</label><input id="subject" name="subject" className="input" required minLength={4} maxLength={200} /></div>
            <div className="field"><label className="label" htmlFor="body">{t("support.message")}</label><textarea id="body" name="body" className="input min-h-32" required minLength={4} maxLength={5000} /></div>
            <div className="field"><label className="label" htmlFor="attachment">{t("support.attachment")}</label><input id="attachment" name="attachment" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></div>
            <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" name="complaint" /> {t("support.complaint")}</label>
            <SubmitButton>{t("support.submit")}</SubmitButton>
          </ActionForm>
          <div>
            <h2 className="serif mb-3 text-2xl">{t("support.myTickets")}</h2>
            {tickets.length === 0 && <p className="muted">{t("support.empty")}</p>}
            <ul className="space-y-2">{tickets.map((x) => (
              <li key={x.id} className="card p-4"><Link href={href(locale, `/support/${x.id}`)} className="font-medium hover:underline">{x.ticket_no} · {x.subject}</Link>
                <p className="mt-1 text-xs"><StatusTag status={x.status} label={t(`common.status.${x.status}`)} /> <span className="text-soft">{date(x.created_at, locale)}</span></p></li>))}</ul>
          </div>
        </div>
      )}
    </div>
  );
}
