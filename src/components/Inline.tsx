import { ActionForm, type ActionResult } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";

/** Borang ringkas: medan tersembunyi + butang keputusan + catatan pilihan */
export function DecisionForm({ action, hidden, decisions, notesLabel, extra }: {
  action: (p: ActionResult, fd: FormData) => Promise<ActionResult>; hidden: Record<string, string>;
  decisions: { name?: string; value: string; label: string; cls?: string }[]; notesLabel?: string; extra?: React.ReactNode;
}) {
  return (
    <ActionForm action={action} className="mt-2">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {extra}
      {notesLabel && <input name="notes" placeholder={notesLabel} className="input mb-2" maxLength={1000} aria-label={notesLabel} />}
      <div className="flex flex-wrap gap-2">{decisions.map((d) => <SubmitButton key={d.value} name={d.name ?? "decision"} value={d.value} className={d.cls ?? "btn btn-sm"}>{d.label}</SubmitButton>)}</div>
    </ActionForm>
  );
}
