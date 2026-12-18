import Link from "next/link";
import { DecisionForm } from "@/components/Inline";
import { StatusTag } from "@/components/ui";
import { href, makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import { date } from "@/lib/format";
import { setVerification } from "@/app/actions/admin";

const VS = ["pending_verification", "verified", "rejected", "more_information_required", "suspended"];

export default async function Sellers({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string }> }) {
  const { locale } = await params;
  const { status } = await searchParams;
  const t = makeT(locale);
  const sb = await createClient();
  let q = sb.from("seller_profiles").select("*, store:seller_stores(store_name, slug), m:seller_memberships(start_date, expiry_date), records:seller_verification_records(status, notes, created_at)").is("deleted_at", null).order("created_at", { ascending: false }).limit(200);
  if (status) q = VS.includes(status) ? q.eq("verification_status", status) : q.eq("status", status);
  const { data } = await q;
  return (
    <div>
      <h1 className="h1 mb-4">{t("admin.sellers.title")}</h1>
      <div className="mb-4 flex flex-wrap gap-2"><Link href="?" className="chip">{t("common.common.all")}</Link>
        {["pending_verification", "more_information_required", "payment_review", "active", "grace_period", "expired", "suspended"].map((s) => <Link key={s} href={`?status=${s}`} className={`chip ${status === s ? "border-emerald" : ""}`}>{t(`common.status.${s}`)}</Link>)}</div>
      <ul className="space-y-3">{(data ?? []).map((s) => {
        const store = s.store as unknown as { store_name: string; slug: string } | null;
        const m = (Array.isArray(s.m) ? s.m[0] : s.m) as { start_date: string | null; expiry_date: string | null } | null;
        const recs = ((s.records ?? []) as { status: string; notes: string | null; created_at: string }[]).sort((a, b) => b.created_at.localeCompare(a.created_at));
        return (
          <li key={s.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><b className="serif text-2xl">{store?.store_name}</b> {store && <Link href={href(locale, `/stores/${store.slug}`)} className="text-xs underline">↗</Link>}
                <p className="text-sm">{s.owner_name} · {s.business_name}{s.business_registration_no && ` · SSM ${s.business_registration_no}`}</p>
                <p className="text-sm text-soft">{s.email} · {s.phone} · {[s.district, s.city, s.state].filter(Boolean).join(", ")}</p>
                <p className="text-xs text-soft">{s.business_address}</p></div>
              <div className="text-right text-sm"><StatusTag status={s.status} label={t(`common.status.${s.status}`)} /> <StatusTag status={s.verification_status} label={t(`common.status.${s.verification_status}`)} />
                <p className="mt-1 text-xs text-soft">{date(m?.start_date, locale)} – {date(m?.expiry_date, locale)}</p></div>
            </div>
            {recs.length > 0 && <details className="mt-2 text-xs"><summary className="cursor-pointer text-soft">{t("admin.sellers.history")}</summary><ul>{recs.map((r, i) => <li key={i}>{date(r.created_at, locale)} · {t(`common.status.${r.status}`)} {r.notes && `— ${r.notes}`}</li>)}</ul></details>}
            <DecisionForm action={setVerification} hidden={{ id: s.id }} notesLabel={t("common.common.notes")}
              decisions={VS.map((v) => ({ name: "status", value: v, label: t(`common.status.${v}`), cls: v === "verified" ? "btn-primary btn-sm" : v === "suspended" || v === "rejected" ? "btn-danger btn-sm" : "btn btn-sm" }))} />
          </li>);
      })}</ul>
    </div>
  );
}
