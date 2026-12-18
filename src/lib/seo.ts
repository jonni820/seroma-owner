/** URL kanonik + hreflang BM/EN (22: SEO requirements) */
export function alternates(locale: string, path: string) {
  const p = path === "/" ? "" : path;
  return { canonical: `/${locale}${p}`, languages: { ms: `/ms${p}`, en: `/en${p}`, "x-default": `/ms${p}` } };
}
