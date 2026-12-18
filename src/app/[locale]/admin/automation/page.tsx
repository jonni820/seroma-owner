import { StatusTag } from "@/components/ui";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { runJob, resolveException, retryEmail, toggleJob } from "@/app/actions/admin";

export default async function Automation({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: jobs }, { data: runs }, { data: exc }, { data: emails }] = await Promise.all([
    sb.from("automation_jobs").select("*").order("key"),
    sb.from("automation_job_runs").select("*").order("started_at", { ascending: false }).limit(200),
    sb.from("automation_exceptions").select("*").is("resolved_at", null).order("created_at", { ascending: false }),
    sb.from("notification_delivery_logs").select("id, to_email, subject, status, attempts, last_error, created_at").in("status", ["failed", "queued"]).order("created_at", { ascending: false }).limit(50),
  ]);
  return (
    <div className="space-y-8">
      <h1 className="h1">{t("admin.auto.title")}</h1>
      <p className="notice text-sm">{t("admin.auto.cronNote")}</p>
      <div className="overflow-x-auto"><table className="table"><thead><tr><th>Job</th><th>{t("admin.auto.schedule")}</th><th>{t("admin.auto.lastRun")}</th><th>{t("admin.auto.processed")}</th><th></th></tr></thead>
        <tbody>{(jobs ?? []).map((j) => { const last = (runs ?? []).find((r) => r.job_key === j.key); return (
          <tr key={j.key}><td><b>{j.key}</b><p className="text-xs text-soft">{j.description}</p></td><td className="text-xs">{j.schedule}</td>
            <td>{last ? <><StatusTag status={last.status} label={t(`common.status.${last.status}`)} /><p className="text-xs">{dateTime(last.started_at, locale)}</p>{last.error && <p className="text-xs text-bad">{last.error}</p>}</> : "—"}</td>
            <td>{last?.processed ?? "—"}</td>
            <td className="flex gap-1"><form action={runJob.bind(null, j.key)}><button className="btn btn-sm">{t("admin.auto.runNow")}</button></form>
              <form action={toggleJob.bind(null, j.key, !j.enabled)}><button className={j.enabled ? "btn-primary btn-sm" : "btn btn-sm"}>{j.enabled ? "ON" : "OFF"}</button></form></td></tr>); })}</tbody></table></div>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.auto.exceptions")}</h2>{!exc?.length && <p className="muted">{t("admin.mod.empty")}</p>}
        <ul className="space-y-2">{(exc ?? []).map((e) => <li key={e.id} className="card p-4 text-sm"><b>{e.job_key}</b> · {e.entity} {e.entity_id}<p className="text-bad">{e.error}</p><p className="text-xs text-soft">{dateTime(e.created_at, locale)}</p>
          <form action={resolveException.bind(null, e.id)}><button className="btn btn-sm mt-2">{t("admin.auto.resolve")}</button></form></li>)}</ul></section>
      <section><h2 className="serif mb-2 text-2xl">{t("admin.auto.emails")}</h2>
        <table className="table"><tbody>{(emails ?? []).map((m) => <tr key={m.id}><td className="text-xs">{dateTime(m.created_at, locale)}</td><td>{m.to_email}</td><td>{m.subject}</td><td><StatusTag status={m.status} label={t(`common.status.${m.status}`)} /> {m.attempts}×<p className="text-xs text-bad">{m.last_error}</p></td>
          <td>{m.status === "failed" && <form action={retryEmail.bind(null, m.id)}><button className="btn btn-sm">{t("admin.auto.retry")}</button></form>}</td></tr>)}</tbody></table></section>
    </div>
  );
}
