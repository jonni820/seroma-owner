import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";
export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/ms/admin", "/en/admin", "/ms/seller", "/en/seller", "/ms/account", "/en/account"] }], sitemap: `${site}/sitemap.xml` };
}
