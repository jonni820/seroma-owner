/** Alamat laman. SITE_URL dibaca semasa larian (Cloudflare), NEXT_PUBLIC_SITE_URL sebagai sandaran. */
export function siteUrl() {
  return (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}
