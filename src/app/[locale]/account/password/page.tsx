import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT } from "@/lib/i18n";
import { requireUser } from "@/lib/auth";
import { updatePassword } from "@/app/actions/public";

export default async function Password({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireUser(locale, "/account/password");
  const t = makeT(locale);
  return (
    <div className="wrap max-w-md py-12">
      <h1 className="h1 mb-6">{t("common.auth.resetTitle")}</h1>
      <ActionForm action={updatePassword} className="card">
        <div className="field"><label className="label" htmlFor="password">{t("common.auth.newPassword")}</label><input id="password" name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></div>
        <SubmitButton>{t("common.auth.savePassword")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
