/** Ilustrasi botol (placeholder apabila tiada gambar produk). */
export function Bottle({ color = "#173A30", label = "", className = "" }: { color?: string; label?: string; className?: string }) {
  const id = "b" + Math.abs([...label + color].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)).toString(36);
  const init = label.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <svg viewBox="0 0 120 160" className={className} role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".7" /><stop offset="1" stopColor={color} /></linearGradient>
        <linearGradient id={id + "c"} x1="0" x2="1"><stop offset="0" stopColor="#C5A477" /><stop offset=".5" stopColor="#e8d3a8" /><stop offset="1" stopColor="#C5A477" /></linearGradient>
      </defs>
      <ellipse cx="60" cy="152" rx="44" ry="6" fill="#000" opacity=".12" />
      <rect x="50" y="38" width="20" height="16" fill="#d9d2c0" />
      <rect x="42" y="6" width="36" height="34" rx="5" fill={`url(#${id}c)`} />
      <rect x="28" y="52" width="64" height="94" rx="10" fill={`url(#${id})`} />
      <rect x="36" y="66" width="8" height="64" rx="4" fill="#fff" opacity=".3" />
      <rect x="44" y="96" width="32" height="22" rx="3" fill="#FAF8F2" opacity=".92" />
      <text x="60" y="111" textAnchor="middle" fontFamily="Georgia,serif" fontSize="11" fontWeight="700" fill="#173A30">{init}</text>
    </svg>
  );
}
