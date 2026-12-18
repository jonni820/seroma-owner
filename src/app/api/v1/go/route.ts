import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/v1/go?p=<productId>&k=whatsapp|external
 * Rekod klik rujukan (BUKAN jualan) kemudian hantar pengguna ke pautan penjual.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams.get("p") ?? "";
  const k = req.nextUrl.searchParams.get("k") === "external" ? "external" : "whatsapp";
  if (!/^[0-9a-f-]{36}$/.test(p)) return NextResponse.redirect(new URL("/", req.url));
  const sb = await createClient();
  const { data } = await sb.from("products").select("whatsapp_url, external_url").eq("id", p).maybeSingle();
  const target = k === "external" ? data?.external_url : data?.whatsapp_url;
  if (!target || !/^https:\/\//.test(target)) return NextResponse.redirect(new URL("/", req.url));
  const ua = req.headers.get("user-agent") ?? "";
  if (!/bot|crawl|spider|preview/i.test(ua) && req.cookies.get("seroma_consent")?.value !== "no") {
    const vid = req.cookies.get("seroma_vid")?.value ?? crypto.randomUUID();
    await sb.rpc("track_event", { p_kind: k, p_visitor: vid, p_product: p });
    const res = NextResponse.redirect(target);
    res.cookies.set("seroma_vid", vid, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return res;
  }
  return NextResponse.redirect(target);
}
