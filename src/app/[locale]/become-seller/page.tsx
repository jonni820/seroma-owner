import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { href, makeT } from "@/lib/i18n";
import { getSession } from "@/lib/auth";
import { MY_STATES } from "@/lib/data";
import { alternates } from "@/lib/seo";
import { registerSeller } from "@/app/actions/public";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: makeT(locale)("common.become.title"), alternates: alternates(locale, "/become-seller") };
}

export default async function BecomeSeller({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const L = (p: string) => href(locale, p);
  const s = await getSession();
  const F = ({ n, label, type = "text", req = true, max = 200 }: { n: string; label: string; type?: string; req?: boolean; max?: number }) => (
    <div className="field"><label className="label" htmlFor={n}>{label}{!req && <span className="text-soft"> {t("common.common.optional")}</span>}</label><input id={n} name={n} type={type} required={req} maxLength={max} className="input" /></div>
  );
  return (
    <div className="wrap max-w-4xl py-10">
      <h1 className="h1">{t("common.become.title")}</h1>
      <p className="mt-3 max-w-2xl">{t("common.become.intro")}</p>
      <div className="card mt-6 bg-beige/40">
        <h2 className="serif text-2xl">{t("common.become.fees")}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">{["fee1", "fee2", "fee3", "fee4"].map((k) => <li key={k}>{t(`common.become.${k}`)}</li>)}</ul>
      </div>
      {!s.userId && <p className="notice mt-6">{t("common.become.loginFirst")} <Link href={L("/login?next=/become-seller")} className="underline">{t("common.nav.login")}</Link> · <Link href={L("/register")} className="underline">{t("common.nav.register")}</Link></p>}
      {s.sellerId && <p className="notice-ok mt-6">{t("common.become.already")} <Link href={L("/seller")} className="underline">{t("common.become.goDashboard")}</Link></p>}
      {s.userId && !s.sellerId && (
        <ActionForm action={registerSeller} className="card mt-6">
          <h2 className="serif mb-4 text-2xl">{t("common.become.form")}</h2>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <F n="owner_name" label={t("common.become.ownerName")} max={120} />
            <F n="business_name" label={t("common.become.businessName")} max={160} />
            <F n="store_name" label={t("common.become.storeName")} max={80} />
            <F n="phone" label={t("common.account.phone")} type="tel" max={30} />
            <F n="email" label={t("common.auth.email")} type="email" />
            <F n="ssm" label={t("common.become.ssm")} req={false} max={40} />
          </div>
          <div className="field"><label className="label" htmlFor="business_address">{t("common.become.businessAddress")}</label><textarea id="business_address" name="business_address" required maxLength={400} className="input" /></div>
          <div className="grid gap-x-4 sm:grid-cols-3">
            <div className="field"><label className="label" htmlFor="state">{t("common.become.state")}</label><select id="state" name="state" required className="input">{MY_STATES.map((x) => <option key={x}>{x}</option>)}</select></div>
            <F n="city" label={t("common.become.city")} max={80} />
            <F n="district" label={t("common.become.district")} req={false} max={80} />
          </div>
          <p className="-mt-2 mb-4 text-xs text-soft">{t("common.become.locationNote")}</p>
          <div className="field"><label className="label" htmlFor="brand_story_ms">{t("common.become.storyMs")}</label><textarea id="brand_story_ms" name="brand_story_ms" maxLength={3000} className="input" /></div>
          <div className="field"><label className="label" htmlFor="brand_story_en">{t("common.become.storyEn")}</label><textarea id="brand_story_en" name="brand_story_en" maxLength={3000} className="input" /></div>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <F n="instagram" label={t("common.become.instagram")} req={false} /><F n="tiktok" label={t("common.become.tiktok")} req={false} />
            <F n="facebook" label={t("common.become.facebook")} req={false} /><F n="website" label={t("common.become.website")} req={false} />
            <div className="field"><label className="label" htmlFor="logo">{t("seller.store.logo")}</label><input id="logo" name="logo" type="file" accept="image/jpeg,image/png,image/webp" /></div>
            <div className="field"><label className="label" htmlFor="banner">{t("seller.store.banner")}</label><input id="banner" name="banner" type="file" accept="image/jpeg,image/png,image/webp" /></div>
          </div>
          <label className="mb-4 flex items-start gap-2 text-sm"><input type="checkbox" name="terms" required className="mt-1" /><span>{t("common.become.terms")} <Link href={L("/terms")} className="underline" target="_blank">↗</Link></span></label>
          <SubmitButton>{t("common.become.submit")}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
