"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentLocale, fail, ok, str, strOrNull, uploadFile, type Result } from "@/lib/actions-util";
import { makeT } from "@/lib/i18n";
import { slugify } from "@/lib/format";
import { rm } from "@/lib/format";

async function me() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, sellerId: null as string | null };
  const { data } = await sb.from("seller_profiles").select("id").eq("user_id", user.id).maybeSingle();
  return { sb, sellerId: (data?.id as string) ?? null };
}

// ---------- Profil kedai ----------
export async function saveStore(_: Result | null, fd: FormData): Promise<Result> {
  const { sb, sellerId } = await me();
  if (!sellerId) return fail({ message: "NOT_SELLER" });
  const social: Record<string, string> = {};
  for (const k of ["instagram", "tiktok", "facebook", "website"]) { const v = str(fd, k, 200); if (v) social[k] = v; }
  const { error } = await sb.from("seller_profiles").update({
    phone: str(fd, "phone", 30), email: str(fd, "email", 200), business_address: str(fd, "business_address", 400), state: str(fd, "state", 40),
    city: str(fd, "city", 80), district: strOrNull(fd, "district", 80), brand_story_ms: strOrNull(fd, "brand_story_ms", 3000),
    brand_story_en: strOrNull(fd, "brand_story_en", 3000), social_links: social,
  }).eq("id", sellerId);
  if (error) return fail(error);
  const patch: Record<string, string> = { store_name: str(fd, "store_name", 80), brand_color: /^#[0-9a-fA-F]{6}$/.test(str(fd, "brand_color")) ? str(fd, "brand_color") : "#173A30" };
  for (const k of ["logo", "banner"]) {
    const up = await uploadFile(fd.get(k), "public-media", { imagesOnly: true });
    if (up === "invalid") return { ok: false, message: makeT(await currentLocale())("common.err.file") };
    if (up) patch[`${k}_path`] = up;
  }
  const { error: e2 } = await sb.from("seller_stores").update(patch).eq("seller_id", sellerId);
  if (e2) return fail(e2);
  revalidatePath("/", "layout");
  return ok("common.account.saved");
}

// ---------- Produk ----------
export async function saveProduct(_: Result | null, fd: FormData): Promise<Result> {
  const { sb, sellerId } = await me();
  if (!sellerId) return fail({ message: "NOT_SELLER" });
  const loc = await currentLocale();
  const id = strOrNull(fd, "id");
  const submit = fd.get("intent") === "review";
  const wa = strOrNull(fd, "whatsapp_url", 300);
  const ext = strOrNull(fd, "external_url", 500);
  if ((wa && !/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(wa)) || (ext && !/^https:\/\//.test(ext))) return { ok: false, message: loc === "en" ? "Links must start with https:// (WhatsApp: https://wa.me/…)" : "Pautan mesti bermula dengan https:// (WhatsApp: https://wa.me/…)" };
  const price = Number(str(fd, "price")), size = parseInt(str(fd, "size_ml"));
  if (!(price >= 0) || !(size > 0)) return fail({ message: "MISSING_FIELDS" });
  const row = {
    seller_id: sellerId, name: str(fd, "name", 120), brand_id: strOrNull(fd, "brand_id"), category_id: strOrNull(fd, "category_id"), family_id: strOrNull(fd, "family_id"),
    description_ms: strOrNull(fd, "description_ms", 5000), description_en: strOrNull(fd, "description_en", 5000), price, size_ml: size,
    gender: str(fd, "gender") || "unisex", concentration: str(fd, "concentration"), in_stock: fd.get("in_stock") === "on",
    characteristics: str(fd, "characteristics", 300).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8),
    whatsapp_url: wa, external_url: ext, status: submit ? "pending_review" : "draft",
  };
  let pid = id;
  if (id) {
    const { error } = await sb.from("products").update(row).eq("id", id).eq("seller_id", sellerId);
    if (error) return fail(error);
  } else {
    const base = slugify(row.name);
    let slug = base;
    for (let i = 2; i < 50; i++) {
      const { data } = await sb.from("products").select("id").eq("slug", slug).maybeSingle();
      if (!data) break;
      slug = `${base}-${i}`;
    }
    const { data, error } = await sb.from("products").insert({ ...row, slug }).select("id").single();
    if (error) return fail(error);
    pid = data.id;
  }
  // Nota, kegunaan, varian, prestasi (diganti sepenuhnya)
  const notes = fd.getAll("notes").map(String);
  const usage = fd.getAll("usage").map(String);
  await sb.from("product_fragrance_notes").delete().eq("product_id", pid!);
  if (notes.length) await sb.from("product_fragrance_notes").insert(notes.map((n) => ({ product_id: pid, note_id: n })));
  await sb.from("product_usage_categories").delete().eq("product_id", pid!);
  if (usage.length) await sb.from("product_usage_categories").insert(usage.map((u) => ({ product_id: pid, usage_id: u })));
  const variants = str(fd, "variants", 500).split("\n").map((l) => l.split(",").map((x) => x.trim())).filter((v) => +v[0] > 0 && +v[1] >= 0).map((v) => ({ product_id: pid, size_ml: parseInt(v[0]), price: Number(v[1]) }));
  if (!variants.some((v) => v.size_ml === size)) variants.push({ product_id: pid, size_ml: size, price });
  await sb.from("product_variants").delete().eq("product_id", pid!);
  await sb.from("product_variants").insert(variants);
  await sb.from("product_performance_attributes").delete().eq("product_id", pid!);
  const perf = ["longevity", "sillage", "projection"].map((a) => ({ product_id: pid, attribute: a, value: str(fd, a, 60), source: str(fd, `${a}_source`) || "seller_estimate" })).filter((p) => p.value);
  if (perf.length) await sb.from("product_performance_attributes").insert(perf);
  // Gambar baharu
  const files = fd.getAll("images").filter((f) => typeof f !== "string" && f.size > 0).slice(0, 6);
  const { count } = await sb.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", pid!);
  let sort = count ?? 0;
  for (const f of files) {
    const path = await uploadFile(f, "public-media", { imagesOnly: true });
    if (path === "invalid") return { ok: false, message: makeT(loc)("common.err.file") };
    if (path) await sb.from("product_images").insert({ product_id: pid, path, sort: sort++ });
  }
  for (const imgId of fd.getAll("remove_image").map(String)) await sb.from("product_images").delete().eq("id", imgId).eq("product_id", pid!);
  revalidatePath("/[locale]/seller/products", "page");
  redirect(`/${loc}/seller/products`);
}

export async function archiveProduct(id: string) {
  const { sb, sellerId } = await me();
  if (!sellerId) return;
  await sb.from("products").update({ status: "archived" }).eq("id", id).eq("seller_id", sellerId);
  revalidatePath("/[locale]/seller/products", "page");
}

// ---------- Pengisytiharan jualan ----------
function readItems(fd: FormData) {
  const pids = fd.getAll("product_id").map(String), units = fd.getAll("units").map(String), dates = fd.getAll("sale_dates").map(String);
  return pids.map((p, i) => ({ product_id: p, units: parseInt(units[i]) || 0, sale_dates: (dates[i] ?? "").slice(0, 200) || null })).filter((x) => x.product_id && x.units > 0);
}

export async function submitSales(_: Result | null, fd: FormData): Promise<Result> {
  const { sb } = await me();
  const evidence = await uploadFile(fd.get("evidence"), "private-docs");
  if (evidence === "invalid") return { ok: false, message: makeT(await currentLocale())("common.err.file") };
  const { data, error } = await sb.rpc("submit_sales_report", {
    p_period_start: str(fd, "period_start"), p_period_end: str(fd, "period_end"), p_channel: str(fd, "channel", 60),
    p_items: readItems(fd), p_evidence_path: evidence, p_confirm: fd.get("confirm") === "on",
  });
  if (error) return fail(error);
  revalidatePath("/[locale]/seller/sales", "page");
  return { ok: true, message: makeT(await currentLocale())("seller.sales.submitted", { a: rm((data as { estimated_commission: number }).estimated_commission) }) };
}

export async function amendSales(_: Result | null, fd: FormData): Promise<Result> {
  const { sb } = await me();
  const { error } = await sb.rpc("amend_sales_report", { p_report: str(fd, "report_id"), p_items: readItems(fd), p_reason: strOrNull(fd, "reason", 500) });
  if (error) return fail(error);
  revalidatePath("/[locale]/seller/sales", "page");
  return ok();
}

// ---------- Bayaran ----------
export async function submitPayment(_: Result | null, fd: FormData): Promise<Result> {
  const { sb } = await me();
  const receipt = await uploadFile(fd.get("receipt"), "receipts");
  if (receipt === "invalid" || !receipt) return fail({ message: receipt ? "RECEIPT_REQUIRED" : "RECEIPT_REQUIRED" });
  const { error } = await sb.rpc("submit_payment", {
    p_invoice_type: str(fd, "invoice_type"), p_invoice_id: str(fd, "invoice_id"), p_method: str(fd, "method_id"),
    p_reference: str(fd, "reference", 80), p_paid_on: str(fd, "paid_on"), p_receipt_path: receipt,
  });
  if (error) return fail(error);
  revalidatePath("/[locale]/seller", "layout");
  return ok("seller.billing.submitted");
}

export async function requestRenewal(): Promise<void> {
  const { sb } = await me();
  await sb.rpc("seller_request_renewal");
  revalidatePath("/[locale]/seller", "layout");
}

export async function acceptPolicy(versionId: string): Promise<void> {
  const { sb } = await me();
  await sb.rpc("accept_policy_version", { p_version: versionId });
  revalidatePath("/[locale]/seller", "layout");
}
