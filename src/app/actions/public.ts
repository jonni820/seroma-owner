"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentLocale, fail, ok, str, strOrNull, uploadFile, type Result } from "@/lib/actions-util";
import { makeT } from "@/lib/i18n";

// ---------- Auth ----------
export async function login(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.auth.signInWithPassword({ email: str(fd, "email", 200), password: String(fd.get("password") ?? "") });
  const loc = await currentLocale();
  if (error) return { ok: false, message: makeT(loc)("common.err.invalidLogin") };
  const next = str(fd, "next", 200);
  redirect(next.startsWith("/") && !next.startsWith("//") ? `/${loc}${next.replace(/^\/(ms|en)(?=\/|$)/, "")}` : `/${loc}`);
}

export async function register(_: Result | null, fd: FormData): Promise<Result> {
  const loc = await currentLocale();
  if (fd.get("agree") !== "on") return fail({ message: "TERMS_REQUIRED" });
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return { ok: false, message: makeT(loc)("common.auth.passwordRule") };
  const sb = await createClient();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const { error } = await sb.auth.signUp({
    email: str(fd, "email", 200), password,
    options: { data: { full_name: str(fd, "full_name", 120), locale: loc }, emailRedirectTo: `${site}/auth/callback?next=/${loc}` },
  });
  if (error) return { ok: false, message: error.message };
  return ok("common.auth.checkEmail");
}

export async function logout() {
  const sb = await createClient();
  await sb.auth.signOut();
  redirect(`/${await currentLocale()}`);
}

export async function requestReset(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const loc = await currentLocale();
  await sb.auth.resetPasswordForEmail(str(fd, "email", 200), { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/auth/callback?next=/${loc}/account/password` });
  return ok("common.auth.resetSent");
}

export async function updatePassword(_: Result | null, fd: FormData): Promise<Result> {
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return { ok: false, message: makeT(await currentLocale())("common.auth.passwordRule") };
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password });
  return error ? fail(error) : ok("common.account.saved");
}

// ---------- Akaun ----------
export async function saveProfile(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail({ message: "AUTH_REQUIRED" });
  const locale = str(fd, "locale") === "en" ? "en" : "ms";
  const { error } = await sb.from("profiles").update({ full_name: str(fd, "full_name", 120), phone: strOrNull(fd, "phone", 30), locale }).eq("id", user.id);
  if (error) return fail(error);
  const { error: e2 } = await sb.from("notification_preferences").upsert({
    user_id: user.id, marketing_email: fd.get("marketing_email") === "on", forum_email: fd.get("forum_email") === "on",
    review_email: fd.get("review_email") === "on", announcement_email: fd.get("announcement_email") === "on", updated_at: new Date().toISOString(),
  });
  if (e2) return fail(e2);
  revalidatePath("/", "layout");
  return ok("common.account.saved");
}

export async function markAllRead() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (user) await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/", "layout");
}

// ---------- Kegemaran ----------
export async function toggleFavourite(productId: string): Promise<{ ok: boolean; on?: boolean }> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("toggle_favourite", { p_product: productId });
  if (error) return { ok: false };
  revalidatePath("/[locale]/favourites", "page");
  return { ok: true, on: !!data };
}

// ---------- Ulasan ----------
export async function submitReview(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail({ message: "AUTH_REQUIRED" });
  const rating = Math.min(5, Math.max(1, parseInt(str(fd, "rating")) || 0));
  const image = await uploadFile(fd.get("image"), "public-media", { imagesOnly: true });
  if (image === "invalid") return { ok: false, message: makeT(await currentLocale())("common.err.file") };
  const { error } = await sb.from("product_reviews").insert({
    product_id: str(fd, "product_id"), user_id: user.id, rating, body: str(fd, "body", 3000), experience: strOrNull(fd, "experience", 200), image_path: image,
  });
  if (error) return fail(error);
  revalidatePath(`/[locale]/products/[slug]`, "page");
  return ok();
}

export async function reportReview(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail({ message: "AUTH_REQUIRED" });
  const { error } = await sb.from("product_review_reports").insert({ review_id: str(fd, "review_id"), reporter_id: user.id, reason: str(fd, "reason", 300) || "—" });
  return error ? fail(error) : ok("forum.reported");
}

export async function respondToReview(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("respond_to_review", { p_review: str(fd, "review_id"), p_response: str(fd, "response", 2000) });
  if (error) return fail(error);
  revalidatePath(`/[locale]/products/[slug]`, "page");
  return ok();
}

// ---------- Forum ----------
export async function createPost(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail({ message: "AUTH_REQUIRED" });
  const image = await uploadFile(fd.get("image"), "public-media", { imagesOnly: true });
  if (image === "invalid") return { ok: false, message: makeT(await currentLocale())("common.err.file") };
  const { data, error } = await sb.from("forum_posts").insert({
    author_id: user.id, category_id: str(fd, "category_id"), title: str(fd, "title", 160), body: str(fd, "body", 10000),
    image_path: image, linked_product_id: strOrNull(fd, "linked_product_id"), linked_store_id: strOrNull(fd, "linked_store_id"),
  }).select("id").single();
  if (error) return fail(error);
  redirect(`/${await currentLocale()}/forum/${data.id}`);
}

export async function addComment(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail({ message: "AUTH_REQUIRED" });
  const { error } = await sb.from("forum_comments").insert({ post_id: str(fd, "post_id"), parent_id: strOrNull(fd, "parent_id"), author_id: user.id, body: str(fd, "body", 5000) });
  if (error) return fail(error);
  revalidatePath(`/[locale]/forum/[id]`, "page");
  return ok();
}

export async function toggleLike(postId: string, kind: "like" | "follow") {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  const table = kind === "like" ? "forum_likes" : "forum_follows";
  const { data } = await sb.from(table).select("post_id").eq("post_id", postId).eq("user_id", user.id).maybeSingle();
  if (data) await sb.from(table).delete().eq("post_id", postId).eq("user_id", user.id);
  else await sb.from(table).insert({ post_id: postId, user_id: user.id });
  revalidatePath(`/[locale]/forum/[id]`, "page");
}

export async function reportForum(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail({ message: "AUTH_REQUIRED" });
  const { error } = await sb.from("forum_reports").insert({ post_id: strOrNull(fd, "post_id"), comment_id: strOrNull(fd, "comment_id"), reporter_id: user.id, reason: str(fd, "reason", 300) || "—" });
  return error ? fail(error) : ok("forum.reported");
}

// ---------- Sokongan ----------
export async function createTicket(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("create_support_ticket", {
    p_category: str(fd, "category"), p_subject: str(fd, "subject", 200), p_body: str(fd, "body", 5000), p_is_complaint: fd.get("complaint") === "on",
  });
  if (error) return fail(error);
  const ticket = data as { id: string; ticket_no: string };
  const file = await uploadFile(fd.get("attachment"), "private-docs");
  if (file && file !== "invalid") {
    const { data: { user } } = await sb.auth.getUser();
    await sb.from("support_attachments").insert({ ticket_id: ticket.id, path: file, uploaded_by: user!.id });
  }
  redirect(`/${await currentLocale()}/support/${ticket.id}`);
}

export async function replyTicket(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const { error } = await sb.rpc("reply_support_ticket", {
    p_ticket: str(fd, "ticket_id"), p_body: str(fd, "body", 5000),
    p_status: strOrNull(fd, "status"), p_resolution: strOrNull(fd, "resolution", 2000),
  });
  if (error) return fail(error);
  const file = await uploadFile(fd.get("attachment"), "private-docs");
  if (file && file !== "invalid") {
    const { data: { user } } = await sb.auth.getUser();
    await sb.from("support_attachments").insert({ ticket_id: str(fd, "ticket_id"), path: file, uploaded_by: user!.id });
  }
  revalidatePath(`/[locale]/support/[id]`, "page");
  revalidatePath(`/[locale]/admin/support`, "page");
  return ok();
}

// ---------- Pendaftaran penjual ----------
export async function registerSeller(_: Result | null, fd: FormData): Promise<Result> {
  const sb = await createClient();
  const social: Record<string, string> = {};
  for (const k of ["instagram", "tiktok", "facebook", "website"]) { const v = str(fd, k, 200); if (v) social[k] = v; }
  const { data: sellerId, error } = await sb.rpc("register_seller", {
    p: {
      owner_name: str(fd, "owner_name", 120), business_name: str(fd, "business_name", 160), store_name: str(fd, "store_name", 80),
      phone: str(fd, "phone", 30), email: str(fd, "email", 200), business_address: str(fd, "business_address", 400),
      state: str(fd, "state", 40), city: str(fd, "city", 80), district: str(fd, "district", 80),
      brand_story_ms: str(fd, "brand_story_ms", 3000), brand_story_en: str(fd, "brand_story_en", 3000),
      business_registration_no: str(fd, "ssm", 40), social_links: social, terms_accepted: fd.get("terms") === "on",
    },
  });
  if (error) return fail(error);
  // Logo & banner (pilihan)
  const logo = await uploadFile(fd.get("logo"), "public-media", { imagesOnly: true });
  const banner = await uploadFile(fd.get("banner"), "public-media", { imagesOnly: true });
  const patch: Record<string, string> = {};
  if (logo && logo !== "invalid") patch.logo_path = logo;
  if (banner && banner !== "invalid") patch.banner_path = banner;
  if (Object.keys(patch).length) await sb.from("seller_stores").update(patch).eq("seller_id", sellerId as string);
  redirect(`/${await currentLocale()}/seller/billing`);
}
