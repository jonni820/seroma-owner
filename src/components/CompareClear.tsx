"use client";
import { useRouter } from "next/navigation";
import { setCompare } from "./CompareToggle";
export function CompareClear({ label }: { label: string }) {
  const router = useRouter();
  return <button className="btn btn-sm" onClick={() => { setCompare([]); router.replace(location.pathname); }}>{label}</button>;
}
