import { SideNav } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { requireAdmin } from "@/lib/auth";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireAdmin(locale);
  const t = makeT(locale);
  const keys = [["", "overview"], ["/sellers", "sellers"], ["/products", "products"], ["/payments", "payments"], ["/payment-methods", "paymentMethods"], ["/sales", "sales"],
    ["/commissions", "commissions"], ["/announcements", "announcements"], ["/support", "support"], ["/moderation", "moderation"], ["/taxonomy", "taxonomy"],
    ["/campaigns", "campaigns"], ["/policies", "policies"], ["/users", "users"], ["/analytics", "analytics"], ["/automation", "automation"], ["/audit", "audit"], ["/settings", "settings"]];
  return (
    <div className="wrap grid gap-6 py-8 md:grid-cols-[230px_1fr]">
      <aside><p className="serif mb-2 text-xl text-emerald">{t("common.nav.admin")}</p><SideNav items={keys.map(([p, k]) => ({ href: href(locale, `/admin${p}`), label: t(`admin.nav.${k}`) }))} /></aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
