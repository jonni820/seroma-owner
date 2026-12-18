import { SideNav } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";

export default async function SellerLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireSeller(locale);
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const items = [["/seller", "overview"], ["/seller/store", "store"], ["/seller/products", "products"], ["/seller/sales", "sales"], ["/seller/billing", "billing"], ["/seller/policies", "policies"]]
    .map(([p, k]) => ({ href: L(p), label: t(`seller.nav.${k}`) }));
  return (
    <div className="wrap grid gap-6 py-8 md:grid-cols-[220px_1fr]">
      <aside><p className="serif mb-2 text-xl text-emerald">{t("common.nav.sellerDashboard")}</p><SideNav items={items} /></aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
