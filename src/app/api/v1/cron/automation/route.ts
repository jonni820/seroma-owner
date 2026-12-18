import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cronAuthorized } from "@/lib/cron";

/**
 * Sandaran untuk enjin automasi jika pg_cron tidak diaktifkan.
 * ?job=daily (lalai) | announcements | discovery_rankings
 */
export async function POST(req: NextRequest) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sb = createServiceClient();
  const job = req.nextUrl.searchParams.get("job") ?? "daily";
  const { data, error } = job === "daily" ? await sb.rpc("run_daily_automation") : await sb.rpc("run_job", { p_key: job });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}
