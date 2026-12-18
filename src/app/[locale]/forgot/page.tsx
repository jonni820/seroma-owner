import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT } from "@/lib/i18n";
import { requestReset } from "@/app/actions/public";

export default async function Forgot({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  return (
    <div className="wrap max-w-md py-12">
      <h1 className="h1 mb-6">{t("common.auth.resetTitle")}</h1>
      <ActionForm action={requestReset} className="card">
        <div className="field"><label className="label" htmlFor="email">{t("common.auth.email")}</label><input id="email" name="email" type="email" required className="input" /></div>
        <SubmitButton>{t("common.auth.sendReset")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
