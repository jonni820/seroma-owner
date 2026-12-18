"use client";
import { useActionState } from "react";

export type ActionResult = { ok: boolean; message?: string } | null;

/** Borang dengan mesej hasil (berjaya/ralat) di bawahnya. */
export function ActionForm({ action, children, className = "" }: { action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>; children: React.ReactNode; className?: string }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.message && <p role="status" className={`mt-3 ${state.ok ? "notice-ok" : "notice-bad"}`}>{state.message}</p>}
    </form>
  );
}
