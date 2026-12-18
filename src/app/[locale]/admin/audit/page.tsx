import Link from "next/link";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";

export default async function Audit({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale } = await params;
  const page = Math.max(1, parseInt((await searchParams).page ?? "1") || 1);
  const t = makeT(locale);
  const sb = await createClient();
  const { data } = await sb.from("audit_logs").select("*").order("created_at", { ascending: false }).range((page - 1) * 100, page * 100 - 1);
  const { data: names } = await sb.from("profiles").select("id, full_name").in("id", [...new Set((data ?? []).map((d) => d.actor_id).filter(Boolean))]);
  const nm = new Map((names ?? []).map((n) => [n.id, n.full_name]));
  return (
    <div>
      <h1 className="h1 mb-4">{t("admin.audit.title")}</h1>
      <div className="overflow-x-auto"><table className="table"><thead><tr><th>{t("common.common.date")}</th><th>{t("admin.audit.actor")}</th><th>{t("admin.audit.action")}</th><th>{t("admin.audit.entity")}</th><th></th></tr></thead>
        <tbody>{(data ?? []).map((a) => <tr key={a.id}><td className="whitespace-nowrap text-xs">{dateTime(a.created_at, locale)}</td><td>{a.actor_id ? nm.get(a.actor_id) ?? a.actor_id.slice(0, 8) : "system"}</td><td>{a.action}</td><td>{a.entity}</td>
          <td><details><summary className="cursor-pointer text-xs">JSON</summary><pre className="max-w-md overflow-x-auto text-[11px]">{JSON.stringify(a.details, null, 1)}</pre></details></td></tr>)}</tbody></table></div>
      <div className="mt-4 flex gap-2">{page > 1 && <Link href={`?page=${page - 1}`} className="btn btn-sm">←</Link>}{(data ?? []).length === 100 && <Link href={`?page=${page + 1}`} className="btn btn-sm">→</Link>}</div>
    </div>
  );
}
