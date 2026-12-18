"use client";
import { useState } from "react";
export function ShareButton({ label, copied, title }: { label: string; copied: string; title: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-sm" onClick={async () => {
      const url = location.href;
      if (navigator.share) { try { await navigator.share({ title, url }); return; } catch { /* dibatalkan */ } }
      await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000);
    }}>↗ {done ? copied : label}</button>
  );
}
