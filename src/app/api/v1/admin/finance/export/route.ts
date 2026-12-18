import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Eksport lejar kewangan (CSV) — RLS memastikan hanya admin 2FA mendapat data */
export async function GET() {
  const sb = await createClient();
  const { data, error } = await sb.from("seller_financial_ledger").select("created_at, entry_type, description, debit, credit, seller:seller_profiles(business_name)").order("created_at");
  if (error || !data) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["date", "seller", "type", "description", "debit_rm", "credit_rm"], ...data.map((r) => [r.created_at, (r.seller as unknown as { business_name: string } | null)?.business_name, r.entry_type, r.description, r.debit, r.credit])];
  return new NextResponse(rows.map((r) => r.map(esc).join(",")).join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="seroma-ledger.csv"` } });
}
