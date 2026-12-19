import { redirect } from "next/navigation";
import { href } from "@/lib/i18n";

// SEROMA Ringkas: privasi kini sebahagian daripada halaman Terma.
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(href(locale, "/terms"));
}
