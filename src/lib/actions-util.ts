import "server-only";
import { cookies } from "next/headers";
import { makeT } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

export type Result = { ok: boolean; message?: string };

export async function currentLocale(): Promise<string> {
  const c = await cookies();
  return c.get("seroma_locale")?.value === "en" ? "en" : "ms";
}

/** Tukar ralat Supabase/Postgres kepada mesej mesra pengguna (BM/EN). */
export async function errorMessage(err: { message?: string; code?: string } | null | undefined): Promise<string> {
  const t = makeT(await currentLocale());
  if (!err) return t("common.err.generic");
  if (err.code === "23505") return t("common.err.duplicate");
  const key = (err.message ?? "").trim();
  const msg = /^[A-Z_0-9]+$/.test(key) ? t(`common.err.${key}`) : "";
  return msg && !msg.startsWith("common.err.") ? msg : t("common.err.generic");
}

export async function ok(key = "common.common.done"): Promise<Result> {
  return { ok: true, message: makeT(await currentLocale())(key) };
}
export async function fail(err?: { message?: string; code?: string } | null): Promise<Result> {
  return { ok: false, message: await errorMessage(err) };
}

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/**
 * Muat naik fail dengan selamat (24: secure file uploads): semak jenis & saiz,
 * nama fail rawak, folder = ID pengguna (dikuatkuasa oleh polisi storan).
 */
export async function uploadFile(file: FormDataEntryValue | null, bucket: string, opts: { imagesOnly?: boolean; folder?: string } = {}): Promise<string | null | "invalid"> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (file.size > 5 * 1024 * 1024) return "invalid";
  const allowed = opts.imagesOnly ? ALLOWED.filter((x) => x.startsWith("image/")) : ALLOWED;
  if (!allowed.includes(file.type)) return "invalid";
  // Semak tandatangan fail sebenar (bukan sekadar sambungan nama)
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const sig = Array.from(head).map((b) => b.toString(16).padStart(2, "0")).join("");
  const real = sig.startsWith("ffd8ff") ? "image/jpeg" : sig.startsWith("89504e47") ? "image/png"
    : sig.startsWith("52494646") && sig.slice(16, 24) === "57454250" ? "image/webp" : sig.startsWith("25504446") ? "application/pdf" : null;
  if (real !== file.type) return "invalid";
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return "invalid";
  const path = `${opts.folder ?? user.id}/${crypto.randomUUID()}.${EXT[file.type]}`;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return "invalid";
  return path;
}

export function str(fd: FormData, k: string, max = 5000): string {
  return String(fd.get(k) ?? "").trim().slice(0, max);
}
export function strOrNull(fd: FormData, k: string, max = 5000): string | null {
  const v = str(fd, k, max);
  return v === "" ? null : v;
}
