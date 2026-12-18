import { InfoPage, infoMeta } from "@/components/InfoPage";
import { makeT } from "@/lib/i18n";

export const generateMetadata = infoMeta("privacy", "/privacy");
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <InfoPage locale={locale} k="privacy" policyKeys={["privacy"]} extra={<p className="notice">{makeT(locale)("common.privacy.analytics")}</p>} />;
}
