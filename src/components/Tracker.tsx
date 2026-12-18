"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Rekod paparan halaman/produk/kedai tanpa nama (17.4). Hormati pilihan "Tolak statistik". */
export function Tracker({ productId, storeId }: { productId?: string; storeId?: string }) {
  const path = usePathname();
  useEffect(() => {
    if (document.cookie.includes("seroma_consent=no")) return;
    let vid = localStorage.getItem("seroma_vid");
    if (!vid) { vid = crypto.randomUUID(); localStorage.setItem("seroma_vid", vid); }
    const device = /Mobi|Android/i.test(navigator.userAgent) ? "mobile" : /iPad|Tablet/i.test(navigator.userAgent) ? "tablet" : "desktop";
    let ref: string | null = null;
    try { ref = document.referrer ? new URL(document.referrer).hostname : null; if (ref === location.hostname) ref = null; } catch {}
    const body = { kind: productId ? "product_view" : storeId ? "store_view" : "page_view", visitor: vid, path, productId, storeId, device, referrer: ref };
    fetch("/api/v1/analytics/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
  }, [path, productId, storeId]);
  return null;
}
