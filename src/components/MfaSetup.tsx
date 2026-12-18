"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type L = { intro: string; enroll: string; code: string; verify: string; enabled: string; needed: string; secret: string; ok: string; error: string };

/** Pendaftaran & pengesahan 2FA (TOTP) melalui Supabase Auth MFA (24: Admin 2FA) */
export function MfaSetup({ labels, next }: { labels: L; next?: string }) {
  const sb = createClient();
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aal, setAal] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await sb.auth.mfa.listFactors();
      const f = data?.totp?.find((x) => x.status === "verified");
      if (f) { setFactorId(f.id); setVerified(true); }
      const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      setAal(a?.currentLevel ?? null);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function enroll() {
    setMsg(null);
    const { data: list } = await sb.auth.mfa.listFactors();
    for (const f of list?.all ?? []) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "SEROMA" });
    if (error || !data) { setMsg({ ok: false, text: error?.message ?? labels.error }); return; }
    setFactorId(data.id); setQr(data.totp.qr_code); setSecret(data.totp.secret);
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (error) { setMsg({ ok: false, text: labels.error }); return; }
    setMsg({ ok: true, text: labels.ok }); setVerified(true); setAal("aal2");
    router.refresh();
    if (next) router.push(next);
  }

  return (
    <div className="card">
      <p className="mb-4 text-sm">{labels.intro}</p>
      {verified && aal === "aal2" && <p className="notice-ok">{labels.enabled}</p>}
      {verified && aal !== "aal2" && <p className="notice mb-3">{labels.needed}</p>}
      {!verified && !qr && <button className="btn-primary" onClick={enroll}>{labels.enroll}</button>}
      {qr && !verified && (
        <div className="mb-4">
          <img src={qr} alt="QR 2FA" className="h-48 w-48 bg-white p-2" />
          <p className="mt-2 text-xs">{labels.secret} <code className="break-all">{secret}</code></p>
        </div>
      )}
      {(qr || (verified && aal !== "aal2")) && (
        <form onSubmit={verify} className="mt-2 flex max-w-xs gap-2">
          <label htmlFor="otp" className="sr-only">{labels.code}</label>
          <input id="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className="input" placeholder={labels.code} required />
          <button className="btn-primary">{labels.verify}</button>
        </form>
      )}
      {msg && <p className={`mt-3 ${msg.ok ? "notice-ok" : "notice-bad"}`}>{msg.text}</p>}
    </div>
  );
}
