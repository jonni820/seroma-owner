import { MfaSetup } from "@/components/MfaSetup";
import { href, makeT } from "@/lib/i18n";
import { requireUser } from "@/lib/auth";

export default async function Security({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ admin?: string }> }) {
  const { locale } = await params;
  const { admin } = await searchParams;
  await requireUser(locale, "/account/security");
  const t = makeT(locale);
  return (
    <div className="wrap max-w-xl py-10">
      <h1 className="h1 mb-6">{t("common.mfa.title")}</h1>
      <MfaSetup next={admin ? href(locale, "/admin") : undefined} labels={{
        intro: t("common.mfa.intro"), enroll: t("common.mfa.enroll"), code: t("common.mfa.code"), verify: t("common.mfa.verify"),
        enabled: t("common.mfa.enabled"), needed: t("common.mfa.needed"), secret: t("common.mfa.secret"), ok: t("common.mfa.ok"), error: t("common.err.generic"),
      }} />
    </div>
  );
}
