import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|monitor/i;
const UUID = /^[0-9a-f-]{36}$/;

/** POST /api/v1/analytics/events — rekod acara tanpa nama. Tiada IP disimpan; bot ditapis (17.4). */
export async function POST(req: NextRequest) {
  if (BOT.test(req.headers.get("user-agent") ?? "")) return NextResponse.json({ ok: true, skipped: "bot" });
  if (req.headers.get("dnt") === "1" || req.cookies.get("seroma_consent")?.value === "no") return NextResponse.json({ ok: true, skipped: "consent" });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const kind = String(b.kind ?? "");
  if (!["page_view", "product_view", "store_view"].includes(kind)) return NextResponse.json({ ok: false }, { status: 400 });
  const sb = await createClient();
  await sb.rpc("track_event", {
    p_kind: kind, p_visitor: String(b.visitor ?? "").slice(0, 64), p_path: typeof b.path === "string" ? b.path.slice(0, 300) : null,
    p_product: typeof b.productId === "string" && UUID.test(b.productId) ? b.productId : null,
    p_store: typeof b.storeId === "string" && UUID.test(b.storeId) ? b.storeId : null,
    p_device: ["mobile", "tablet", "desktop"].includes(String(b.device)) ? String(b.device) : null,
    p_referrer_host: typeof b.referrer === "string" ? b.referrer.slice(0, 120) : null,
  });
  return NextResponse.json({ ok: true });
}
