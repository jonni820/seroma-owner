import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { mediaUrl } from "@/lib/data";
import { saveMethod } from "@/app/actions/admin";

type M = { id: string; kind: string; label_ms: string; label_en: string; bank_name: string | null; account_holder: string | null; account_number: string | null; qr_path: string | null;
  instructions_ms: string | null; instructions_en: string | null; reference_format: string | null; is_default: boolean; is_active: boolean; sort: number };

/** 10.1 — Tiada bank di-hardcode. Pemilik tetapkan semua butiran di sini. */
export default async function Methods({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = makeT(locale);
  const sb = await createClient();
  const { data } = await sb.from("payment_methods").select("*").order("sort");
  const kinds = t("admin.methods.kinds").split("|").map((x) => x.split(":"));
  const Form = ({ m }: { m?: M }) => (
    <ActionForm action={saveMethod} className="card">
      {m && <input type="hidden" name="id" value={m.id} />}
      <div className="grid gap-x-4 sm:grid-cols-3">
        <div className="field"><label className="label">{t("admin.methods.kind")}<select name="kind" defaultValue={m?.kind ?? "duitnow_qr"} className="input mt-1">{kinds.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label></div>
        <div className="field"><label className="label">{t("admin.methods.labelMs")}<input name="label_ms" defaultValue={m?.label_ms} required className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.labelEn")}<input name="label_en" defaultValue={m?.label_en} required className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.bank")}<input name="bank_name" defaultValue={m?.bank_name ?? ""} className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.holder")}<input name="account_holder" defaultValue={m?.account_holder ?? ""} className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.account")}<input name="account_number" defaultValue={m?.account_number ?? ""} className="input mt-1" /></label></div>
      </div>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <div className="field"><label className="label">{t("admin.methods.instrMs")}<textarea name="instructions_ms" defaultValue={m?.instructions_ms ?? ""} className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.instrEn")}<textarea name="instructions_en" defaultValue={m?.instructions_en ?? ""} className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.refFormat")}<input name="reference_format" defaultValue={m?.reference_format ?? "SEROMA-{INVOICE}"} className="input mt-1" /></label></div>
        <div className="field"><label className="label">{t("admin.methods.qr")}
          {m?.qr_path && <img src={mediaUrl(m.qr_path, "payment-qr")!} alt="QR" className="my-1 h-32 w-32 bg-white object-contain" />}
          <input name="qr" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block" /></label>
          {m?.qr_path && <label className="text-sm"><input type="checkbox" name="remove_qr" /> {t("admin.methods.removeQr")}</label>}</div>
      </div>
      <div className="mb-3 flex flex-wrap gap-4 text-sm">
        <label><input type="checkbox" name="is_active" defaultChecked={m?.is_active ?? true} /> {t("admin.methods.active")}</label>
        <label><input type="checkbox" name="is_default" defaultChecked={m?.is_default} /> {t("admin.methods.default")}</label>
        <label>Sort <input name="sort" type="number" defaultValue={m?.sort ?? 0} className="input inline w-20" /></label>
      </div>
      <SubmitButton>{t("common.common.save")}</SubmitButton>
    </ActionForm>
  );
  return (
    <div className="space-y-6">
      <h1 className="h1">{t("admin.methods.title")}</h1>
      {(data ?? []).map((m) => <Form key={m.id} m={m as M} />)}
      <details><summary className="btn cursor-pointer">{t("admin.methods.add")}</summary><div className="mt-3"><Form /></div></details>
    </div>
  );
}
