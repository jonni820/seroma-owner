import { describe, expect, it } from "vitest";
import { FIRST_REGISTRATION_FEE, RENEWAL_FEE, COMMISSION_PER_UNIT, GRACE_DAYS, MEMBERSHIP_MONTHS,
  membershipStatus, nextMembershipPeriod, invoiceKind, commissionFor, addMonths } from "./business";

describe("Peraturan tetap SEROMA (3.5)", () => {
  it("yuran & komisen tidak berubah", () => {
    expect(FIRST_REGISTRATION_FEE).toBe(10);
    expect(RENEWAL_FEE).toBe(20);
    expect(COMMISSION_PER_UNIT).toBe(1);
    expect(MEMBERSHIP_MONTHS).toBe(12);
    expect(GRACE_DAYS).toBe(7);
  });
  it("invois pertama RM10, selepas itu RM20", () => {
    expect(invoiceKind(false)).toEqual({ kind: "first_registration", amount: 10 });
    expect(invoiceKind(true)).toEqual({ kind: "renewal", amount: 20 });
  });
  it("komisen = unit diluluskan × RM1", () => expect(commissionFor(50)).toBe(50));
});

describe("Tempoh keahlian", () => {
  it("12 bulan dari tarikh pengesahan", () => expect(nextMembershipPeriod("first_registration", null, "2026-12-18")).toEqual({ start: "2026-12-18", end: "2027-12-18" }));
  it("pembaharuan awal disambung dari tarikh tamat lama", () =>
    expect(nextMembershipPeriod("renewal", "2027-01-10", "2026-12-18")).toEqual({ start: "2027-01-10", end: "2028-01-10" }));
  it("pembaharuan dalam tempoh tangguh disambung dari tarikh tamat lama", () =>
    expect(nextMembershipPeriod("renewal", "2026-12-15", "2026-12-18").start).toBe("2026-12-15"));
  it("pembaharuan selepas tamat bermula hari ini", () =>
    expect(nextMembershipPeriod("renewal", "2026-12-01", "2026-12-18").start).toBe("2026-12-18"));
  it("29 Feb ditangani", () => expect(addMonths("2028-02-29", 12)).toBe("2029-02-28"));
  it("status aktif / tangguh / tamat", () => {
    expect(membershipStatus(null, "2026-12-18")).toBe("pending_payment");
    expect(membershipStatus("2026-12-19", "2026-12-18")).toBe("active");
    expect(membershipStatus("2026-12-18", "2026-12-18")).toBe("grace_period");
    expect(membershipStatus("2026-12-12", "2026-12-18")).toBe("grace_period");
    expect(membershipStatus("2026-12-11", "2026-12-18")).toBe("expired");
  });
});
