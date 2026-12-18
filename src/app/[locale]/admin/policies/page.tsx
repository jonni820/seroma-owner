import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT, pick } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { date, todayMY } from "@/lib/format";
import { newPolicyVersion } from "@/app/actions/admin";

export default async function AdminPolicies({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const { data } = await sb.from("platform_policies").select("id, key, title_ms, title_en, versions:policy_versions(id, version, effective_date, requires_reacceptance, body_ms, body_en, acc:seller_policy_acceptances(count))").order("key");
  return (
    <div className="space-y-4">
      <h1 className="h1">{t("admin.pol.title")}</h1>
      {(data ?? []).map((p) => {
        const vs = (p.versions as { id: string; version: string; effective_date: string; requires_reacceptance: boolean; body_ms: string; body_en: string; acc: { count: number }[] }[]).sort((a, b) => b.effective_date.localeCompare(a.effective_date));
        const cur = vs[0];
        return (
          <details key={p.id} className="card"><summary className="cursor-pointer"><b>{pick(locale, p.title_ms, p.title_en)}</b> <span className="text-sm text-soft">· {vs.map((v) => `${v.version} (${date(v.effective_date, locale)}, ${t("admin.pol.acceptances", { n: v.acc[0]?.count ?? 0 })})`).join(" · ")}</span></summary>
            <ActionForm action={newPolicyVersion} className="mt-4">
              <input type="hidden" name="policy_id" value={p.id} />
              <div className="grid gap-x-4 sm:grid-cols-2">
                <label className="label field">{t("admin.pol.version")}<input name="version" required defaultValue={`v${vs.length + 1}`} className="input mt-1" /></label>
                <label className="label field">{t("admin.pol.effective")}<input name="effective_date" type="date" defaultValue={todayMY()} className="input mt-1" /></label>
                <label className="label field">BM<textarea name="body_ms" required defaultValue={cur?.body_ms} className="input mt-1 min-h-40" /></label>
                <label className="label field">EN<textarea name="body_en" required defaultValue={cur?.body_en} className="input mt-1 min-h-40" /></label>
              </div>
              <label className="mb-3 block text-sm"><input type="checkbox" name="reaccept" /> {t("admin.pol.reaccept")}</label>
              <SubmitButton>{t("admin.pol.newVersion")}</SubmitButton>
            </ActionForm></details>);
      })}
    </div>
  );
}
