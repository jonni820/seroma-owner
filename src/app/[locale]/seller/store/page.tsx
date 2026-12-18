import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { href, makeT } from "@/lib/i18n";
import { requireSeller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MY_STATES, mediaUrl } from "@/lib/data";
import { saveStore } from "@/app/actions/seller";

export default async function StoreSettings({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSeller(locale);
  const t = makeT(locale);
  const sb = await createClient();
  const [{ data: p }, { data: st }] = await Promise.all([
    sb.from("seller_profiles").select("*").eq("id", s.sellerId!).single(),
    sb.from("seller_stores").select("*").eq("seller_id", s.sellerId!).single(),
  ]);
  const social = (p?.social_links ?? {}) as Record<string, string>;
  const In = ({ n, label, v, type = "text", req = false }: { n: string; label: string; v?: string | null; type?: string; req?: boolean }) => (
    <div className="field"><label className="label" htmlFor={n}>{label}</label><input id={n} name={n} type={type} defaultValue={v ?? ""} required={req} className="input" /></div>
  );
  return (
    <div>
      <h1 className="h1 mb-2">{t("seller.store.title")}</h1>
      <p className="mb-6 text-sm">{t("seller.store.publicUrl")}: <Link className="underline" href={href(locale, `/stores/${st?.slug}`)}>/stores/{st?.slug}</Link></p>
      <ActionForm action={saveStore} className="card">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <In n="store_name" label={t("common.become.storeName")} v={st?.store_name} req />
          <div className="field"><label className="label" htmlFor="brand_color">{t("seller.store.color")}</label><input id="brand_color" name="brand_color" type="color" defaultValue={st?.brand_color ?? "#173A30"} className="h-11 w-24" /></div>
          <div className="field"><label className="label" htmlFor="logo">{t("seller.store.logo")}</label>{mediaUrl(st?.logo_path) && <img src={mediaUrl(st?.logo_path)!} alt="" className="mb-2 h-16 w-16 rounded-full object-cover" />}<input id="logo" name="logo" type="file" accept="image/jpeg,image/png,image/webp" /></div>
          <div className="field"><label className="label" htmlFor="banner">{t("seller.store.banner")}</label>{mediaUrl(st?.banner_path) && <img src={mediaUrl(st?.banner_path)!} alt="" className="mb-2 h-16 rounded object-cover" />}<input id="banner" name="banner" type="file" accept="image/jpeg,image/png,image/webp" /></div>
        </div>
        <div className="field"><label className="label" htmlFor="brand_story_ms">{t("common.become.storyMs")}</label><textarea id="brand_story_ms" name="brand_story_ms" defaultValue={p?.brand_story_ms ?? ""} className="input min-h-28" maxLength={3000} /></div>
        <div className="field"><label className="label" htmlFor="brand_story_en">{t("common.become.storyEn")}</label><textarea id="brand_story_en" name="brand_story_en" defaultValue={p?.brand_story_en ?? ""} className="input min-h-28" maxLength={3000} /></div>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <In n="instagram" label="Instagram" v={social.instagram} /><In n="tiktok" label="TikTok" v={social.tiktok} />
          <In n="facebook" label="Facebook" v={social.facebook} /><In n="website" label={t("common.become.website")} v={social.website} />
        </div>
        <h2 className="serif mt-4 mb-3 text-xl">{t("seller.store.private")}</h2>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <In n="phone" label={t("common.account.phone")} v={p?.phone} req /><In n="email" label={t("common.auth.email")} v={p?.email} type="email" req />
        </div>
        <div className="field"><label className="label" htmlFor="business_address">{t("common.become.businessAddress")}</label><textarea id="business_address" name="business_address" defaultValue={p?.business_address ?? ""} required className="input" /></div>
        <div className="grid gap-x-4 sm:grid-cols-3">
          <div className="field"><label className="label" htmlFor="state">{t("common.become.state")}</label><select id="state" name="state" defaultValue={p?.state} className="input">{MY_STATES.map((x) => <option key={x}>{x}</option>)}</select></div>
          <In n="city" label={t("common.become.city")} v={p?.city} req /><In n="district" label={t("common.become.district")} v={p?.district} />
        </div>
        <SubmitButton>{t("common.common.save")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
