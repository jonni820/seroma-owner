import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketThread } from "@/components/TicketThread";
import { href, makeT } from "@/lib/i18n";

export default async function AdminTicket({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  return <div><Link href={href(locale, "/admin/support")} className="text-sm underline">← {makeT(locale)("admin.support.title")}</Link><div className="mt-4"><TicketThread id={id} locale={locale} staff /></div></div>;
}
