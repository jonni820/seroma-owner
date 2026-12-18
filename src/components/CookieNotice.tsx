"use client";
import { useEffect, useState } from "react";

export function CookieNotice({ text, ok, decline, privacyHref }: { text: string; ok: string; decline: string; privacyHref: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(!document.cookie.includes("seroma_consent=")), []);
  if (!show) return null;
  const set = (v: string) => { document.cookie = `seroma_consent=${v}; path=/; max-age=31536000; samesite=lax`; setShow(false); };
  return (
    <div className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-2xl border border-line bg-white p-4 text-sm shadow-xl">
      <p className="flex-1">{text} <a href={privacyHref} className="underline">↗</a></p>
      <button className="btn btn-sm" onClick={() => set("no")}>{decline}</button>
      <button className="btn-primary btn-sm" onClick={() => set("yes")}>{ok}</button>
    </div>
  );
}
