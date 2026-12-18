"use client";
import { useEffect, useState } from "react";

const KEY = "seroma_compare";
export function readCompare(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function write(ids: string[]) {
  localStorage.setItem(KEY, JSON.stringify(ids.slice(0, 4)));
  window.dispatchEvent(new Event("seroma-compare"));
}
export function setCompare(ids: string[]) { write(ids); }

export function CompareToggle({ id, label, activeLabel }: { id: string; label: string; activeLabel: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(readCompare().includes(id));
    sync();
    window.addEventListener("seroma-compare", sync);
    return () => window.removeEventListener("seroma-compare", sync);
  }, [id]);
  return (
    <button type="button" aria-pressed={on} className={`min-h-9 rounded-full border px-3 text-sm ${on ? "border-emerald bg-emerald text-warm" : "border-line"}`}
      onClick={() => { const cur = readCompare(); write(on ? cur.filter((x) => x !== id) : [...cur.filter((x) => x !== id), id].slice(-4)); }}>
      {on ? "✓ " + activeLabel : "⇄ " + label}
    </button>
  );
}

/** Butang terapung untuk membuka halaman perbandingan */
export function CompareBar({ locale, label }: { locale: string; label: string }) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setIds(readCompare());
    sync();
    window.addEventListener("seroma-compare", sync);
    return () => window.removeEventListener("seroma-compare", sync);
  }, []);
  if (!ids.length) return null;
  return (
    <a href={`/${locale}/compare?ids=${ids.join(",")}`} className="btn-primary fixed bottom-4 right-4 z-40 shadow-lg">
      {label.replace("{n}", String(ids.length))}
    </a>
  );
}
