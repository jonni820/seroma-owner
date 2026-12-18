import type { Metadata } from "next";
import { Paragraphs } from "@/components/ui";
import { makeT, pick } from "@/lib/i18n";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { date } from "@/lib/format";
import { alternates } from "@/lib/seo";

export function infoMeta(key: string, path: string) {
  return async ({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> => {
    const { locale } = await params;
    return { title: makeT(locale)(`common.info.${key}.title`), alternates: alternates(locale, path) };
  };
}

/** Halaman maklumat statik; jika policyKeys diberi, papar versi polisi terkini dari Pusat Polisi (15). */
export async function InfoPage({ locale, k, policyKeys = [], extra }: { locale: string; k: string; policyKeys?: string[]; extra?: React.ReactNode }) {
  const t = makeT(locale);
  type V = { version: string; effective_date: string; body_ms: string; body_en: string; platform_policies: { key: string; title_ms: string; title_en: string } };
  let versions: V[] = [];
  if (policyKeys.length && hasSupabaseEnv()) {
    const sb = await createClient();
    const { data } = await sb.from("policy_versions").select("version, effective_date, body_ms, body_en, platform_policies!inner(key,title_ms,title_en)")
      .in("platform_policies.key", policyKeys).lte("effective_date", new Date().toISOString().slice(0, 10)).order("effective_date", { ascending: false });
    const seen = new Set<string>();
    versions = ((data ?? []) as unknown as V[]).filter((v) => { if (seen.has(v.platform_policies.key)) return false; seen.add(v.platform_policies.key); return true; });
  }
  const body = t(`common.info.${k}.body`);
  return (
    <div className="wrap max-w-3xl py-10">
      <h1 className="h1 mb-6">{t(`common.info.${k}.title`)}</h1>
      {!body.startsWith("common.") && <Paragraphs text={body} />}
      {extra}
      {policyKeys.length > 0 && <p className="muted mt-4 text-sm">{t("common.info.policyDraft")}</p>}
      {versions.map((v) => (
        <section key={v.platform_policies.key} className="card mt-4">
          <h2 className="serif text-2xl">{pick(locale, v.platform_policies.title_ms, v.platform_policies.title_en)}</h2>
          <p className="mb-3 text-xs text-soft">{t("common.info.version", { v: v.version, d: date(v.effective_date, locale) })}</p>
          <Paragraphs text={pick(locale, v.body_ms, v.body_en)} />
        </section>
      ))}
    </div>
  );
}
