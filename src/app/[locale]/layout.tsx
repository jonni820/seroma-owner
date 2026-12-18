import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { Cormorant_Garamond, Jost } from "next/font/google";
import "../globals.css";
import { getDict, href, isLocale, locales, makeT } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { logout } from "@/app/actions/public";
import { CookieNotice } from "@/components/CookieNotice";
import { CompareBar } from "@/components/CompareToggle";
import { Tracker } from "@/components/Tracker";
import { LangSwitch } from "@/components/LangSwitch";

const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant", display: "swap" });
const jost = Jost({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-jost", display: "swap" });

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = makeT(locale);
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: { default: `SEROMA — ${t("common.brand.slogan")}`, template: "%s · SEROMA" },
    description: t("common.brand.description"),
    icons: { icon: "/icon.svg" },
    openGraph: { siteName: "SEROMA", locale: locale === "en" ? "en_MY" : "ms_MY", type: "website" },
  };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  getDict(locale);
  const t = makeT(locale);
  const s = await getSession();
  let unread = 0;
  if (s.userId && hasSupabaseEnv()) {
    const sb = await createClient();
    const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    unread = count ?? 0;
  }
  const L = (p: string) => href(locale, p);
  const nav = [
    ["/explore", t("common.nav.explore")], ["/brands", t("common.nav.brands")], ["/find", t("common.nav.find")],
    ["/forum", t("common.nav.forum")], ["/announcements", t("common.nav.announcements")],
  ];
  return (
    <html lang={locale === "en" ? "en" : "ms"}>
      <body className={`${cormorant.variable} ${jost.variable} antialiased`}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-white focus:p-2">{t("common.nav.skip")}</a>
        <header className="sticky top-0 z-30 border-b border-line bg-warm/95 backdrop-blur">
          <div className="wrap flex min-h-16 flex-wrap items-center gap-x-6 gap-y-2 py-2">
            <Link href={L("/")} className="serif text-2xl tracking-[0.2em] text-emerald">SEROMA</Link>
            <nav className="order-3 flex w-full gap-4 overflow-x-auto text-sm md:order-none md:w-auto">
              {nav.map(([p, label]) => <Link key={p} href={L(p)} className="whitespace-nowrap py-1 hover:underline">{label}</Link>)}
            </nav>
            <div className="ml-auto flex items-center gap-2 text-sm">
              <Suspense fallback={null}><LangSwitch locale={locale} label={t("common.nav.language")} /></Suspense>
              {s.userId ? (
                <>
                  <Link href={L("/account")} className="relative rounded-full px-2 py-1 hover:bg-beige" aria-label={t("common.nav.notifications")}>
                    🔔{unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-bad px-1.5 text-[11px] text-white">{unread}</span>}
                  </Link>
                  <Link href={L("/favourites")} className="hidden rounded-full px-2 py-1 hover:bg-beige sm:inline">♥</Link>
                  {s.sellerId && <Link href={L("/seller")} className="btn btn-sm">{t("common.nav.sellerDashboard")}</Link>}
                  {s.roles.includes("admin") && <Link href={L("/admin")} className="btn-gold btn-sm">{t("common.nav.admin")}</Link>}
                  <Link href={L("/account")} className="hidden hover:underline sm:inline">{t("common.nav.account")}</Link>
                  <form action={logout}><button className="text-soft hover:underline">{t("common.nav.logout")}</button></form>
                </>
              ) : (
                <>
                  <Link href={L("/login")} className="hover:underline">{t("common.nav.login")}</Link>
                  <Link href={L("/register")} className="btn-primary btn-sm">{t("common.nav.register")}</Link>
                </>
              )}
            </div>
          </div>
        </header>
        {!hasSupabaseEnv() && <div className="wrap mt-4"><p className="notice-bad">{t("common.common.setupMissing")}</p></div>}
        <main id="main" className="min-h-[60vh]">{children}</main>
        <footer className="mt-16 bg-emerald text-warm">
          <div className="wrap grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="serif text-3xl tracking-[0.2em]">SEROMA</p>
              <p className="mt-1 text-sm text-gold">{t("common.brand.slogan")}</p>
              <p className="mt-1 text-sm opacity-80">{t("common.brand.tagline")}</p>
            </div>
            <FooterCol title={t("common.footer.discover")} links={[[L("/explore"), t("common.nav.explore")], [L("/highlights/best_sellers"), t("common.highlights.best_sellers")], [L("/highlights/new_arrivals"), t("common.highlights.new_arrivals")], [L("/categories"), t("common.nav.categories")], [L("/brands"), t("common.nav.brands")], [L("/forum"), t("common.nav.forum")]]} />
            <FooterCol title={t("common.footer.company")} links={[[L("/about"), t("common.footer.about")], [L("/how-it-works"), t("common.footer.how")], [L("/become-seller"), t("common.nav.becomeSeller")], [L("/announcements"), t("common.nav.announcements")]]} />
            <FooterCol title={t("common.footer.help")} links={[[L("/support"), t("common.nav.support")], [L("/faq"), t("common.footer.faq")], [L("/contact"), t("common.footer.contact")], [L("/terms"), t("common.footer.terms")], [L("/privacy"), t("common.footer.privacy")]]} />
          </div>
          <div className="wrap border-t border-white/15 py-5 text-xs opacity-80">
            <p>{t("common.footer.notShop")}</p>
            <p className="mt-1">{t("common.footer.rights", { year: new Date().getFullYear() })}</p>
          </div>
        </footer>
        <CompareBar locale={locale} label={t("common.compare.open")} />
        <CookieNotice text={t("common.cookie.text")} ok={t("common.cookie.ok")} decline={t("common.cookie.decline")} privacyHref={L("/privacy")} />
        <Tracker />
      </body>
    </html>
  );
}

function FooterCol({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <p className="mb-3 font-medium text-gold">{title}</p>
      <ul className="space-y-2 text-sm">{links.map(([h, l]) => <li key={h}><Link href={h} className="opacity-90 hover:underline">{l}</Link></li>)}</ul>
    </div>
  );
}
