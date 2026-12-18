# Nota Teknikal (untuk pembangun)

## Seni bina
- Next.js 16 App Router, Server Actions, `src/proxy.ts` (awalan bahasa `/ms` `/en` + segar semula sesi Supabase).
- Semua logik wang dalam fungsi `SECURITY DEFINER` PostgreSQL (`supabase/migrations/*003*`). UI hanya memanggil RPC.
- Peraturan tetap ialah fungsi SQL (`seroma_fee`, `seroma_commission_per_unit`, `seroma_membership_months`, `seroma_grace_days`), **bukan** tetapan, supaya tidak boleh diubah dari panel.
- `is_admin()` = peranan admin **dan** `aal2` (2FA).
- Pautan notifikasi disimpan tanpa awalan bahasa; aplikasi menambahnya.

## API
| Laluan | Kaedah | Kegunaan |
|---|---|---|
| `/api/v1/analytics/events` | POST | Jejak paparan/klik (hormat DNT & persetujuan kuki; tapis bot) |
| `/api/v1/go?p=<produk>&k=whatsapp/external` | GET | Rekod klik rujukan → ubah hala ke WhatsApp/pautan penjual (URL dari DB, bukan dari parameter) |
| `/api/v1/cron/email` | POST, `Authorization: Bearer CRON_SECRET` | Hantar e-mel beratur (Resend) |
| `/api/v1/cron/automation?job=daily (atau nama tugas)` | POST, Bearer | `run_daily_automation()` atau satu tugas |
| `/api/v1/admin/finance/export` | GET (admin) | CSV kewangan |

## Automasi (`automation_jobs`)
membership_status · membership_reminders (30/7/1 hari + invois RM20) · announcements · discovery_rankings ·
commission_invoices · commission_overdue · analytics_summary · analytics_retention. Setiap larian dilog; ralat → `automation_exceptions` + notifikasi admin.

## i18n
`locales/{ms,en}/*.json`. Kunci mesti sama dalam kedua-dua bahasa.

## Ujian
- `npm test` (vitest), `npm run lint` (tsc)
- `PGURL=... bash supabase/tests/run.sh` — 50 ujian peraturan perniagaan pada Postgres biasa (stub auth/storage)
- CI: `.github/workflows/ci.yml`
