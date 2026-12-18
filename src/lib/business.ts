/**
 * Peraturan perniagaan SEROMA (Master Plan 5.2, 3.5) — SALINAN UNTUK PAPARAN SAHAJA.
 * Sumber kebenaran ialah fungsi pangkalan data (supabase/migrations/…003_business_logic.sql).
 * Jangan ubah nilai ini tanpa kelulusan pemilik. Ujian src/lib/business.test.ts memastikannya.
 */
export const FIRST_REGISTRATION_FEE = 10; // RM10 — termasuk 12 bulan pertama
export const RENEWAL_FEE = 20; // RM20 — setiap 12 bulan mulai tahun kedua
export const COMMISSION_PER_UNIT = 1; // RM1 bagi setiap unit layak yang diluluskan
export const MEMBERSHIP_MONTHS = 12;
export const GRACE_DAYS = 7;
export const REMINDER_DAYS = [30, 7, 1] as const;

export type MembershipStatus = "pending_payment" | "active" | "grace_period" | "expired";

function addDays(iso: string, d: number) {
  const x = new Date(iso + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
}
export function addMonths(iso: string, m: number) {
  const x = new Date(iso + "T00:00:00Z");
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + m);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return x.toISOString().slice(0, 10);
}

/** Sama seperti compute_seller_status() dalam SQL */
export function membershipStatus(expiry: string | null, today: string): MembershipStatus {
  if (!expiry) return "pending_payment";
  if (today < expiry) return "active";
  if (today < addDays(expiry, GRACE_DAYS)) return "grace_period";
  return "expired";
}

/** Sama seperti admin_review_payment(): pembaharuan dalam tempoh aktif/tangguh disambung dari tarikh tamat lama. */
export function nextMembershipPeriod(kind: "first_registration" | "renewal", currentExpiry: string | null, today: string) {
  const start = kind === "renewal" && currentExpiry && today < addDays(currentExpiry, GRACE_DAYS) ? currentExpiry : today;
  return { start, end: addMonths(start, MEMBERSHIP_MONTHS) };
}

export function invoiceKind(hasPaidFirstRegistration: boolean) {
  return hasPaidFirstRegistration ? ({ kind: "renewal", amount: RENEWAL_FEE } as const) : ({ kind: "first_registration", amount: FIRST_REGISTRATION_FEE } as const);
}

export function commissionFor(approvedUnits: number) {
  return approvedUnits * COMMISSION_PER_UNIT;
}

export function daysBetween(fromIso: string, toIso: string) {
  return Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / 86400000);
}
