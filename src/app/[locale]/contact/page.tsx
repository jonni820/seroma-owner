import { InfoPage, infoMeta } from "@/components/InfoPage";
import Link from "next/link";
import { href, makeT } from "@/lib/i18n";

export const generateMetadata = infoMeta("contact", "/contact");
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <InfoPage locale={locale} k="contact" policyKeys={[]} extra={<Link href={href(locale, "/support")} className="btn-primary mt-4">{makeT(locale)("common.nav.support")}</Link>} />;
}
