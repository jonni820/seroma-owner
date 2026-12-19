import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cronAuthorized } from "@/lib/cron";
import { siteUrl } from "@/lib/site";

/**
 * Pemproses barisan e-mel (13.4: queued, retried, logged).
 * Dipanggil oleh GitHub Actions setiap 15 minit (.github/workflows/cron.yml).
 * Jika RESEND_API_KEY belum ditetapkan, e-mel ditanda 'skipped' (notifikasi dalam aplikasi tetap berfungsi).
 */
export async function POST(req: NextRequest) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sb = createServiceClient();
  const { data: rows, error: qErr } = await sb.from("notification_delivery_logs").select("*").eq("status", "queued").lte("next_attempt_at", new Date().toISOString()).order("created_at").limit(50);
  if (qErr) return NextResponse.json({ error: qErr.message }, { status: 500 });
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "SEROMA <onboarding@resend.dev>";
  const site = siteUrl();
  let sent = 0, failed = 0;
  for (const r of rows ?? []) {
    if (!key) { await sb.from("notification_delivery_logs").update({ status: "skipped", last_error: "RESEND_API_KEY not set" }).eq("id", r.id); continue; }
    await sb.from("notification_delivery_logs").update({ status: "sending", attempts: r.attempts + 1 }).eq("id", r.id).eq("status", "queued");
    const p = (r.payload ?? {}) as { body?: string; link?: string; locale?: string };
    const link = p.link ? `${site}/${p.locale ?? "ms"}${p.link}` : site;
    const html = `<div style="font-family:Georgia,serif;max-width:560px;margin:auto;color:#252923"><p style="letter-spacing:.3em;color:#173A30;font-size:20px">SEROMA</p><h2>${esc(r.subject ?? "")}</h2><p>${esc(p.body ?? "")}</p><p><a href="${esc(link)}" style="background:#173A30;color:#FAF8F2;padding:10px 18px;border-radius:999px;text-decoration:none">SEROMA</a></p><p style="font-size:12px;color:#5d6359">THE ART OF LOCAL FRAGRANCE</p></div>`;
    try {
      const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: r.to_email, subject: r.subject, html }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      await sb.from("notification_delivery_logs").update({ status: "sent", sent_at: new Date().toISOString(), last_error: null }).eq("id", r.id);
      sent++;
    } catch (e) {
      const attempts = r.attempts + 1;
      const final = attempts >= 3;
      await sb.from("notification_delivery_logs").update({
        status: final ? "failed" : "queued", last_error: String(e).slice(0, 500), next_attempt_at: new Date(Date.now() + attempts * 15 * 60000).toISOString(),
      }).eq("id", r.id);
      if (final) await sb.from("automation_exceptions").insert({ job_key: "email_queue", entity: "notification_delivery_logs", entity_id: r.id, error: String(e).slice(0, 500), attempts });
      failed++;
    }
  }
  return NextResponse.json({ processed: rows?.length ?? 0, sent, failed });
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
