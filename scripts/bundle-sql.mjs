// Gabungkan semua migrasi ke supabase/setup_all.sql (untuk ditampal di Supabase SQL Editor)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = "supabase/migrations";
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const out = ["-- SEROMA: SEMUA MIGRASI DALAM SATU FAIL. Jalankan SEKALI SAHAJA pada projek Supabase baharu.", "-- Dijana oleh: npm run db:bundle", ""];
for (const f of files) out.push(`-- ===================== ${f} =====================`, readFileSync(`${dir}/${f}`, "utf8"), "");
writeFileSync("supabase/setup_all.sql", out.join("\n"));
console.log(`OK: ${files.length} fail digabung`);
