import { InfoPage, infoMeta } from "@/components/InfoPage";

export const generateMetadata = infoMeta("about", "/about");
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <InfoPage locale={locale} k="about" policyKeys={[]} />;
}
