import { makeT, pick } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Paragraphs } from "@/components/ui";
import { date } from "@/lib/format";
import { acceptPolicy } from "@/app/actions/seller";

export default async function Policies({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSeller(locale);
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: versions }, { data: acc }] = await Promise.all([
    sb.from("policy_versions").select("id, version, body_ms, body_en, effective_date, requires_reacceptance, policy:platform_policies(key,title_ms,title_en)").order("effective_date", { ascending: false }),
    sb.from("seller_policy_acceptances").select("policy_version_id, accepted_at").eq("seller_id", s.sellerId!),
  ]);
  const latest = new Map<string, NonNullable<typeof versions>[number]>();
  for (const v of versions ?? []) { const k = (v.policy as unknown as { key: string }).key; if (!latest.has(k)) latest.set(k, v); }
  return (
    <div>
      <h1 className="h1 mb-6">{t("seller.policies.title")}</h1>
      <div className="space-y-4">{[...latest.values()].map((v) => {
        const p = v.policy as unknown as { title_ms: string; title_en: string };
        const a = (acc ?? []).find((x) => x.policy_version_id === v.id);
        return (
          <details key={v.id} className="card" open={!a && v.requires_reacceptance}>
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><b>{pick(locale, p.title_ms, p.title_en)} · {v.version}</b>
              {a ? <span className="tag-ok">{t("seller.policies.accepted", { d: date(a.accepted_at, locale) })}</span> : <span className="tag-warn">{t("seller.policies.needsAccept")}</span>}</summary>
            <div className="mt-3 text-sm"><Paragraphs text={pick(locale, v.body_ms, v.body_en)} /></div>
            {!a && <form action={acceptPolicy.bind(null, v.id)}><button className="btn-primary btn-sm">{t("seller.policies.accept")}</button></form>}
          </details>);
      })}</div>
    </div>
  );
}
