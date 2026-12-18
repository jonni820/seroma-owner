import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { href } from "@/lib/i18n";

export type Session = {
  userId: string | null;
  email: string | null;
  roles: string[];
  aal: "aal1" | "aal2" | null;
  sellerId: string | null;
};

/** Maklumat sesi semasa (dicache sepanjang satu permintaan). */
export const getSession = cache(async (): Promise<Session> => {
  if (!hasSupabaseEnv()) return { userId: null, email: null, roles: [], aal: null, sellerId: null };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { userId: null, email: null, roles: [], aal: null, sellerId: null };
  const [{ data: roles }, { data: aalData }, { data: seller }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.from("seller_profiles").select("id").eq("user_id", user.id).maybeSingle(),
  ]);
  return {
    userId: user.id,
    email: user.email ?? null,
    roles: (roles ?? []).map((r) => r.role as string),
    aal: (aalData?.currentLevel as "aal1" | "aal2") ?? "aal1",
    sellerId: seller?.id ?? null,
  };
});

export async function requireUser(locale: string, next?: string) {
  const s = await getSession();
  if (!s.userId) redirect(href(locale, `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`));
  return s;
}

export async function requireSeller(locale: string) {
  const s = await requireUser(locale, "/seller");
  if (!s.sellerId) redirect(href(locale, "/become-seller"));
  return s;
}

/** Super Admin mesti ada peranan admin DAN sesi 2FA (aal2). RLS juga menyemak perkara yang sama. */
export async function requireAdmin(locale: string) {
  const s = await requireUser(locale, "/admin");
  if (!s.roles.includes("admin")) redirect(href(locale, "/"));
  if (s.aal !== "aal2") redirect(href(locale, "/account/security?admin=1"));
  return s;
}
