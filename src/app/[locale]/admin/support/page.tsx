import Link from "next/link";
import { StatusTag } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";

export default async function AdminSupport({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string }> }) {
  const { locale } = await params;
  const { status } = await searchParams;
  const t = makeT(locale);
  const sb = await createClient();
  let q = sb.from("support_tickets").select("id, ticket_no, subject, category, status, is_complaint, updated_at").order("updated_at", { ascending: false }).limit(200);
  q = status ? q.eq("status", status) : q.in("status", ["open", "in_progress", "escalated", "waiting_for_user"]);
  const { data } = await q;
  return (
    <div>
      <h1 className="h1 mb-4">{t("admin.support.title")}</h1>
      <div className="mb-4 flex flex-wrap gap-2"><Link href="?" className="chip">{t("common.status.open")}…</Link>{["resolved", "closed", "escalated"].map((s) => <Link key={s} href={`?status=${s}`} className="chip">{t(`common.status.${s}`)}</Link>)}</div>
      <table className="table"><tbody>{(data ?? []).map((x) => (
        <tr key={x.id}><td><Link href={href(locale, `/admin/support/${x.id}`)} className="underline">{x.ticket_no}</Link></td><td>{x.subject} {x.is_complaint && <span className="tag-bad">!</span>}</td>
          <td>{t(`support.cat.${x.category}`)}</td><td><StatusTag status={x.status} label={t(`common.status.${x.status}`)} /></td><td className="text-xs">{dateTime(x.updated_at, locale)}</td></tr>))}</tbody></table>
    </div>
  );
}
