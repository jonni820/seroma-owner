"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleFavourite } from "@/app/actions/public";

export function FavButton({ productId, initial, count, loggedIn, locale }: { productId: string; initial: boolean; count: number; loggedIn: boolean; locale: string }) {
  const [on, setOn] = useState(initial);
  const [n, setN] = useState(count);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" aria-pressed={on} disabled={pending}
      aria-label={on ? (locale === "en" ? "Remove from favourites" : "Buang daripada kegemaran") : (locale === "en" ? "Add to favourites" : "Tambah ke kegemaran")}
      className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-bad text-bad" : "border-line text-soft"}`}
      onClick={() => {
        if (!loggedIn) { router.push(`/${locale}/login?next=${encodeURIComponent(location.pathname)}`); return; }
        start(async () => {
          const r = await toggleFavourite(productId);
          if (r.ok) { setOn(r.on!); setN((x) => x + (r.on ? 1 : -1)); }
        });
      }}>
      <span aria-hidden>{on ? "♥" : "♡"}</span> {n}
    </button>
  );
}
