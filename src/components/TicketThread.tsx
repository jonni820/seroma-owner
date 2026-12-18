import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusTag } from "@/components/ui";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { replyTicket } from "@/app/actions/public";

/** Paparan tiket sokongan (dikongsi oleh pengguna & admin) */
export async function TicketThread({ id, locale, staff }: { id: string; locale: string; staff: boolean }) {
  const t = makeT(locale);
  const sb = await createClient();
  const { data: ticket } = await sb.from("support_tickets").select("*").eq("id", id).maybeSingle();
  if (!ticket) return <p className="muted">{t("common.err.NOT_FOUND")}</p>;
  const [{ data: msgs }, { data: atts }] = await Promise.all([
    sb.from("support_messages").select("*").eq("ticket_id", id).order("created_at"),
    sb.from("support_attachments").select("id, path").eq("ticket_id", id),
  ]);
  const links = await Promise.all((atts ?? []).map(async (a) => (await sb.storage.from("private-docs").createSignedUrl(a.path, 600)).data?.signedUrl));
  const closed = ["resolved", "closed"].includes(ticket.status);
  return (
    <div>
      <h1 className="h2">{ticket.ticket_no} · {ticket.subject}</h1>
      <p className="mt-1 flex flex-wrap gap-2 text-sm"><StatusTag status={ticket.status} label={t(`common.status.${ticket.status}`)} /><span className="tag">{t(`support.cat.${ticket.category}`)}</span>{ticket.is_complaint && <span className="tag-bad">{t("support.complaint")}</span>}</p>
      {ticket.resolution_notes && <p className="notice-ok mt-3"><b>{t("support.resolution")}:</b> {ticket.resolution_notes}</p>}
      <ul className="mt-6 space-y-3">{(msgs ?? []).map((m) => (
        <li key={m.id} className={`card ${m.is_staff ? "border-gold" : m.is_system ? "bg-beige/40" : ""}`}>
          <p className="text-xs text-soft">{m.is_system ? t("support.system") : m.is_staff ? t("support.staff") : t("support.you")} · {dateTime(m.created_at, locale)}</p>
          <p className="mt-1 whitespace-pre-line">{m.body}</p>
        </li>))}</ul>
      {links.filter(Boolean).length > 0 && <p className="mt-3 text-sm">{t("support.attachments")}: {links.map((l, i) => l && <a key={i} href={l} className="underline mr-2" target="_blank" rel="noopener">#{i + 1}</a>)}</p>}
      {(!closed || staff) && (
        <ActionForm action={replyTicket} className="card mt-6">
          <input type="hidden" name="ticket_id" value={id} />
          <label className="label" htmlFor="tbody">{t("support.reply")}</label>
          <textarea id="tbody" name="body" className="input min-h-24" maxLength={5000} required={!staff} />
          <div className="field mt-2"><label className="label" htmlFor="tatt">{t("support.attachment")}</label><input id="tatt" name="attachment" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" /></div>
          {staff && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field"><label className="label" htmlFor="tstatus">{t("admin.support.setStatus")}</label>
                <select id="tstatus" name="status" className="input" defaultValue=""><option value="">—</option>{["open", "in_progress", "waiting_for_user", "escalated", "resolved", "closed"].map((s) => <option key={s} value={s}>{t(`common.status.${s}`)}</option>)}</select></div>
              <div className="field"><label className="label" htmlFor="tres">{t("admin.support.resolution")}</label><input id="tres" name="resolution" className="input" maxLength={2000} /></div>
            </div>
          )}
          <SubmitButton>{t("support.reply")}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
