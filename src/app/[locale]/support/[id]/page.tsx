import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketThread } from "@/components/TicketThread";
import { href, makeT } from "@/lib/i18n";
import { requireUser } from "@/lib/auth";

export default async function Ticket({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  await requireUser(locale, `/support/${id}`);
  return (
    <div className="wrap max-w-3xl py-8">
      <Link href={href(locale, "/support")} className="text-sm underline">← {makeT(locale)("support.title")}</Link>
      <div className="mt-4"><TicketThread id={id} locale={locale} staff={false} /></div>
    </div>
  );
}
