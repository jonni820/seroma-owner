import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { href, makeT } from "@/lib/i18n";
import { login } from "@/app/actions/public";

export default async function Login({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await params;
  const { next } = await searchParams;
  const t = makeT(locale);
  return (
    <div className="wrap max-w-md py-12">
      <h1 className="h1 mb-6">{t("common.auth.loginTitle")}</h1>
      <ActionForm action={login} className="card">
        <input type="hidden" name="next" value={next ?? ""} />
        <div className="field"><label className="label" htmlFor="email">{t("common.auth.email")}</label><input id="email" name="email" type="email" autoComplete="email" required className="input" /></div>
        <div className="field"><label className="label" htmlFor="password">{t("common.auth.password")}</label><input id="password" name="password" type="password" autoComplete="current-password" required className="input" /></div>
        <SubmitButton className="btn-primary w-full">{t("common.auth.submitLogin")}</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-sm"><Link href={href(locale, "/forgot")} className="underline">{t("common.auth.forgot")}</Link></p>
      <p className="mt-2 text-sm">{t("common.auth.noAccount")} <Link href={href(locale, `/register${next ? `?next=${encodeURIComponent(next)}` : ""}`)} className="underline">{t("common.nav.register")}</Link></p>
    </div>
  );
}
