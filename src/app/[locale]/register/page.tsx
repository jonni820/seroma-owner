import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { href, makeT } from "@/lib/i18n";
import { register } from "@/app/actions/public";

export default async function Register({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  return (
    <div className="wrap max-w-md py-12">
      <h1 className="h1 mb-6">{t("common.auth.registerTitle")}</h1>
      <ActionForm action={register} className="card">
        <div className="field"><label className="label" htmlFor="full_name">{t("common.auth.fullName")}</label><input id="full_name" name="full_name" autoComplete="name" required maxLength={120} className="input" /></div>
        <div className="field"><label className="label" htmlFor="email">{t("common.auth.email")}</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
        <div className="field"><label className="label" htmlFor="password">{t("common.auth.password")}</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input" /><p className="mt-1 text-xs text-soft">{t("common.auth.passwordRule")}</p></div>
        <label className="mb-4 flex items-start gap-2 text-sm"><input type="checkbox" name="agree" required className="mt-1" /><span>{t("common.auth.agree")} (<Link href={href(locale, "/terms")} className="underline">T&amp;C</Link>, <Link href={href(locale, "/privacy")} className="underline">{t("common.footer.privacy")}</Link>)</span></label>
        <SubmitButton className="btn-primary w-full">{t("common.auth.submitRegister")}</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-sm">{t("common.auth.haveAccount")} <Link href={href(locale, "/login")} className="underline">{t("common.nav.login")}</Link></p>
    </div>
  );
}
