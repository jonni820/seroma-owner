"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentLocale, fail, ok, str, strOrNull, uploadFile, type Result } from "@/lib/actions-util";
import { makeT } from "@/lib/i18n";

/**
 * Tindakan Super Admin. Keselamatan dikuatkuasa di pangkalan data:
 * setiap fungsi/RLS menyemak is_admin() = peranan admin + sesi 2FA (aal2).
 */
const done = async (path: string) => { revalidatePath(`/[locale]/admin${path}`, "page"); return ok(); };

export async function reviewPayment(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_review_payment", { p_submission: str(fd, "id"), p_decision: str(fd, "decision"), p_notes: strOrNull(fd, "notes", 1000) });
  return error ? fail(error) : done("/payments");
}

export async function setVerification(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_set_seller_verification", { p_seller: str(fd, "id"), p_status: str(fd, "status"), p_notes: strOrNull(fd, "notes", 1000) });
  return error ? fail(error) : done("/sellers");
}

export async function moderateProduct(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const pick = fd.get("editor_pick");
  const { error } = await sb.rpc("admin_moderate_product", {
    p_product: str(fd, "id"), p_status: str(fd, "status"), p_reason: strOrNull(fd, "reason", 500), p_editor_pick: pick === null ? null : pick === "true",
  });
  return error ? fail(error) : done("/products");
}

export async function reviewSales(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_review_sales_report", { p_report: str(fd, "id"), p_decision: str(fd, "decision"), p_notes: strOrNull(fd, "notes", 1000) });
  return error ? fail(error) : done("/sales");
}

export async function generateCommissionInvoices(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("generate_commission_invoices", { p_until: str(fd, "until") || new Date().toISOString().slice(0, 10) });
  if (error) return fail(error);
  revalidatePath("/[locale]/admin/commissions", "page");
  return { ok: true, message: makeT(await currentLocale())("admin.comm.generated", { n: Number(data) }) };
}

export async function setCommissionStatus(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_set_commission_invoice_status", { p_invoice: str(fd, "id"), p_status: str(fd, "status"), p_notes: strOrNull(fd, "notes", 1000) });
  return error ? fail(error) : done("/commissions");
}

// ---------- Kaedah bayaran (bank-agnostic) ----------
export async function saveMethod(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const id = strOrNull(fd, "id");
  const row: Record<string, unknown> = {
    kind: str(fd, "kind"), label_ms: str(fd, "label_ms", 80), label_en: str(fd, "label_en", 80), bank_name: strOrNull(fd, "bank_name", 80),
    account_holder: strOrNull(fd, "account_holder", 120), account_number: strOrNull(fd, "account_number", 40), instructions_ms: strOrNull(fd, "instructions_ms", 1000),
    instructions_en: strOrNull(fd, "instructions_en", 1000), reference_format: str(fd, "reference_format", 60) || "SEROMA-{INVOICE}",
    is_active: fd.get("is_active") === "on", sort: parseInt(str(fd, "sort")) || 0,
  };
  const { data: { user } } = await sb.auth.getUser();
  const qr = await uploadFile(fd.get("qr"), "payment-qr", { imagesOnly: true, folder: user?.id });
  if (qr === "invalid") return { ok: false, message: makeT(await currentLocale())("common.err.file") };
  if (qr) row.qr_path = qr;
  if (fd.get("remove_qr") === "on") row.qr_path = null;
  if (fd.get("is_default") === "on") await sb.from("payment_methods").update({ is_default: false }).neq("id", id ?? "00000000-0000-0000-0000-000000000000");
  row.is_default = fd.get("is_default") === "on";
  const { error } = id ? await sb.from("payment_methods").update(row).eq("id", id) : await sb.from("payment_methods").insert(row);
  return error ? fail(error) : done("/payment-methods");
}

// ---------- Pengumuman ----------
export async function saveAnnouncement(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  const publish = fd.get("intent") === "publish";
  const publishAt = strOrNull(fd, "publish_at");
  const img = await uploadFile(fd.get("image"), "public-media", { imagesOnly: true });
  if (img === "invalid") return { ok: false, message: makeT(await currentLocale())("common.err.file") };
  const status = !publish ? "draft" : publishAt && new Date(publishAt) > new Date() ? "scheduled" : "published";
  const { data, error } = await sb.from("announcements").insert({
    category: str(fd, "category", 60), audience: str(fd, "audience"), priority: Math.min(9, Math.max(0, parseInt(str(fd, "priority")) || 0)),
    pinned: fd.get("pinned") === "on", show_homepage_banner: fd.get("banner") === "on", status,
    publish_at: publishAt ? new Date(publishAt).toISOString() : new Date().toISOString(), expires_at: strOrNull(fd, "expires_at") ? new Date(str(fd, "expires_at")).toISOString() : null,
    cta_url: strOrNull(fd, "cta_url", 300), image_path: img, created_by: user?.id,
  }).select("id").single();
  if (error) return fail(error);
  const { error: e2 } = await sb.from("announcement_translations").insert([
    { announcement_id: data.id, locale: "ms", title: str(fd, "title_ms", 200), body: str(fd, "body_ms", 5000) },
    { announcement_id: data.id, locale: "en", title: str(fd, "title_en", 200) || str(fd, "title_ms", 200), body: str(fd, "body_en", 5000) || str(fd, "body_ms", 5000) },
  ]);
  return e2 ? fail(e2) : done("/announcements");
}

export async function setAnnouncementStatus(id: string, status: string) {
  const sb = await createClient();
  if (status === "deleted") await sb.from("announcements").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  else await sb.from("announcements").update({ status }).eq("id", id);
  revalidatePath("/[locale]/admin/announcements", "page");
}

// ---------- Moderasi kandungan ----------
export async function moderateContent(table: "forum_posts" | "forum_comments" | "product_reviews", id: string, status: "published" | "removed") {
  const sb = await createClient();
  await sb.from(table).update({ status }).eq("id", id);
  const reportTable = table === "product_reviews" ? "product_review_reports" : "forum_reports";
  const col = table === "product_reviews" ? "review_id" : table === "forum_posts" ? "post_id" : "comment_id";
  await sb.from(reportTable).update({ resolved_at: new Date().toISOString() }).eq(col, id).is("resolved_at", null);
  revalidatePath("/[locale]/admin/moderation", "page");
}

// ---------- Taksonomi ----------
export async function addTaxonomy(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const kind = str(fd, "kind");
  const en = str(fd, "name_en", 60), ms = str(fd, "name_ms", 60) || en;
  const slug = en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const { error } = kind === "note" ? await sb.from("fragrance_notes").insert({ name: en, tier: str(fd, "tier"), sort: 99 })
    : kind === "usage" ? await sb.from("recommended_usage_categories").insert({ slug, name_en: en, name_ms: ms, sort: 99 })
    : await sb.from("fragrance_families").insert({ slug, name_en: en, name_ms: ms, sort: 99 });
  return error ? fail(error) : done("/taxonomy");
}
export async function toggleTaxonomy(table: "fragrance_families" | "fragrance_notes", id: string, active: boolean) {
  const sb = await createClient();
  await sb.from(table).update({ is_active: active }).eq("id", id);
  revalidatePath("/[locale]/admin/taxonomy", "page");
}

// ---------- Kempen ----------
export async function saveCampaign(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data, error } = await sb.from("marketing_campaigns").insert({
    kind: str(fd, "kind"), title_ms: str(fd, "title_ms", 200), title_en: str(fd, "title_en", 200) || str(fd, "title_ms", 200),
    body_ms: strOrNull(fd, "body_ms", 3000), body_en: strOrNull(fd, "body_en", 3000), store_id: strOrNull(fd, "store_id"),
    starts_at: new Date(str(fd, "starts_at")).toISOString(), ends_at: new Date(str(fd, "ends_at")).toISOString(),
  }).select("id").single();
  if (error) return fail(error);
  const products = fd.getAll("products").map(String).filter(Boolean);
  if (products.length) await sb.from("campaign_products").insert(products.map((p) => ({ campaign_id: data.id, product_id: p })));
  return done("/campaigns");
}
export async function toggleCampaign(id: string, active: boolean) {
  const sb = await createClient();
  await sb.from("marketing_campaigns").update({ is_active: active }).eq("id", id);
  revalidatePath("/[locale]/admin/campaigns", "page");
}

// ---------- Polisi ----------
export async function newPolicyVersion(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.from("policy_versions").insert({
    policy_id: str(fd, "policy_id"), version: str(fd, "version", 20), body_ms: str(fd, "body_ms", 50000), body_en: str(fd, "body_en", 50000),
    effective_date: str(fd, "effective_date") || new Date().toISOString().slice(0, 10), requires_reacceptance: fd.get("reaccept") === "on",
  });
  return error ? fail(error) : done("/policies");
}

// ---------- Pengguna ----------
export async function setRole(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_set_role", { p_user: str(fd, "user_id"), p_role: str(fd, "role"), p_grant: fd.get("grant") === "true" });
  return error ? fail(error) : done("/users");
}

// ---------- Automasi ----------
export async function runJob(key: string) {
  const sb = await createClient();
  await sb.rpc("run_job", { p_key: key });
  revalidatePath("/[locale]/admin/automation", "page");
}
export async function resolveException(id: string) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  await sb.from("automation_exceptions").update({ resolved_at: new Date().toISOString(), resolved_by: user?.id }).eq("id", id);
  revalidatePath("/[locale]/admin/automation", "page");
}
export async function retryEmail(id: string) {
  const sb = await createClient();
  await sb.from("notification_delivery_logs").update({ status: "queued", attempts: 0, next_attempt_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/[locale]/admin/automation", "page");
}
export async function toggleJob(key: string, enabled: boolean) {
  const sb = await createClient();
  await sb.from("automation_jobs").update({ enabled }).eq("key", key);
  revalidatePath("/[locale]/admin/automation", "page");
}

// ---------- Tetapan ----------
export async function saveSettings(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: sections } = await sb.from("homepage_section_settings").select("key");
  for (const s of sections ?? []) {
    await sb.from("homepage_section_settings").update({ enabled: fd.get(`sec_${s.key}`) === "on", sort: parseInt(str(fd, `sort_${s.key}`)) || 0 }).eq("key", s.key);
  }
  const trending = str(fd, "trending_period_days") === "30" ? 30 : 7;
  const freq = str(fd, "commission_invoice_frequency") === "monthly" ? "monthly" : "manual";
  const updates: [string, unknown][] = [
    ["trending_period_days", trending], ["commission_invoice_frequency", freq],
    ["commission_payment_terms_days", Math.max(1, parseInt(str(fd, "commission_payment_terms_days")) || 14)],
    ["hidden_gems_new_seller_days", Math.max(7, parseInt(str(fd, "hidden_gems_new_seller_days")) || 180)],
    ["analytics_retention_days", Math.max(30, parseInt(str(fd, "analytics_retention_days")) || 400)],
  ];
  const { data: { user } } = await sb.auth.getUser();
  for (const [key, value] of updates) {
    const { error } = await sb.from("platform_settings").update({ value, updated_by: user?.id, updated_at: new Date().toISOString() }).eq("key", key);
    if (error) return fail(error);
  }
  revalidatePath("/", "layout");
  return ok("common.account.saved");
}
