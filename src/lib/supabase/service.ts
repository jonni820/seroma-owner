import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Klien service-role: memintas RLS. HANYA untuk tugas pelayan (cron e-mel/automasi).
 * Kunci ini tidak pernah dihantar ke pelayar (24: Never expose Supabase service role keys).
 */
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY tidak ditetapkan");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
}
