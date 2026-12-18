import Link from "next/link";

export function StatusTag({ status, label }: { status: string; label: string }) {
  const good = ["active", "verified", "published", "paid", "approved", "resolved", "success", "sent"];
  const warn = ["grace_period", "pending_payment", "payment_review", "pending_review", "pending_verification", "awaiting_payment", "submitted", "pending",
    "more_information_required", "amendment_requested", "open", "in_progress", "waiting_for_user", "scheduled", "draft", "queued", "running"];
  const cls = good.includes(status) ? "tag-ok" : warn.includes(status) ? "tag-warn" : "tag-bad";
  return <span className={cls}>{label}</span>;
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-soft">{label}</p>
      <p className="serif mt-1 text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-soft">{hint}</p>}
    </div>
  );
}

export function Stars({ n }: { n: number }) {
  const r = Math.round(n);
  return <span aria-label={`${n}/5`} className="text-gold">{"★★★★★".slice(0, r)}<span className="text-line">{"★★★★★".slice(0, 5 - r)}</span></span>;
}

export function SectionHead({ title, more, moreLabel, sub }: { title: string; more?: string; moreLabel?: string; sub?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="h2">{title}</h2>
        {sub && <p className="muted text-sm">{sub}</p>}
      </div>
      {more && <Link href={more} className="text-sm underline">{moreLabel}</Link>}
    </div>
  );
}

export function SideNav({ items, current }: { items: { href: string; label: string }[]; current?: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm ${current === i.href ? "bg-emerald text-warm" : "hover:bg-beige"}`}>{i.label}</Link>
      ))}
    </nav>
  );
}

export function Paragraphs({ text }: { text: string }) {
  return <>{text.split(/\n\n+/).map((p, i) => <p key={i} className="mb-3 whitespace-pre-line">{p}</p>)}</>;
}
