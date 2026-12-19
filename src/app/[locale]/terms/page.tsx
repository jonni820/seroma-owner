import { InfoPage, infoMeta } from "@/components/InfoPage";

export const generateMetadata = infoMeta("terms", "/terms");
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <InfoPage locale={locale} k="terms" policyKeys={["terms-ringkas"]} />;
}
