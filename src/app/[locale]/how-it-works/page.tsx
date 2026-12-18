import { InfoPage, infoMeta } from "@/components/InfoPage";
import Link from "next/link";
import { href, makeT } from "@/lib/i18n";

export const generateMetadata = infoMeta("how", "/how-it-works");
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <InfoPage locale={locale} k="how" policyKeys={[]} extra={<Link href={href(locale, "/become-seller")} className="btn-primary mt-4">{makeT(locale)("common.nav.becomeSeller")}</Link>} />;
}
