import { DecisionForm } from "@/components/Inline";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { date } from "@/lib/format";
import { setRole } from "@/app/actions/admin";

export default async function Users({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string }> }) {
  const { locale } = await params;
  const { q } = await searchParams;
  const t = makeT(locale);
  const sb = await createClient();
  let query = sb.from("profiles").select("id, full_name, phone, created_at").order("created_at", { ascending: false }).limit(100);
  const term = (q ?? "").replace(/[%,()*\\]/g, " ").trim();
  if (term) query = query.ilike("full_name", `%${term}%`);
  const { data } = await query;
  const { data: roles } = await sb.from("user_roles").select("user_id, role").in("user_id", (data ?? []).map((u) => u.id));
  return (
    <div>
      <h1 className="h1 mb-4">{t("admin.users.title")}</h1>
      <form className="mb-4 flex gap-2"><input name="q" defaultValue={q} placeholder={t("admin.users.search")} className="input" /><button className="btn">{t("common.common.search")}</button></form>
      <ul className="space-y-2">{(data ?? []).map((u) => {
        const r = (roles ?? []).filter((x) => x.user_id === u.id).map((x) => x.role as string);
        return (
          <li key={u.id} className="card p-4"><div className="flex flex-wrap justify-between gap-2"><span><b>{u.full_name ?? "—"}</b> <span className="text-xs text-soft">{u.phone} · {date(u.created_at, locale)}</span></span>
            <span className="flex gap-1">{r.map((x) => <span key={x} className="tag">{x}</span>)}</span></div>
            <DecisionForm action={setRole} hidden={{ user_id: u.id, role: "admin" }} decisions={[r.includes("admin") ? { name: "grant", value: "false", label: `${t("admin.users.revoke")} admin`, cls: "btn-danger btn-sm" } : { name: "grant", value: "true", label: `${t("admin.users.grant")} admin` }]} />
          </li>);
      })}</ul>
    </div>
  );
}
