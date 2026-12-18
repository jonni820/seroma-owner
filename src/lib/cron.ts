import "server-only";
import type { NextRequest } from "next/server";

/** Lindungi laluan cron dengan CRON_SECRET (header Authorization: Bearer …) */
export function cronAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}
