# SEROMA — The Art of Local Fragrance

Platform penemuan wangian tempatan Malaysia (Master Plan 5.2).
**Next.js 16 + Supabase (PostgreSQL, Auth, Storage) + Tailwind CSS.** Bahasa Melayu (lalai) & English.

> SEROMA **bukan** kedai dalam talian. Tiada troli, tiada checkout, tiada gateway bayaran produk.
> Pembelian berlaku terus antara pelanggan dan penjual (WhatsApp / pautan luar penjual).

## Apa yang ada dalam repo ini

| Folder | Isi |
|---|---|
| `src/app/[locale]/` | Semua halaman: awam, penjual (`/seller`), Super Admin (`/admin`) |
| `src/app/actions/` | Tindakan pelayan (borang) — awam, penjual, admin |
| `src/app/api/v1/` | API: analitik, klik rujukan, cron e-mel & automasi, eksport kewangan |
| `locales/ms`, `locales/en` | Semua teks antara muka (BM/EN) |
| `supabase/migrations/` | Skema pangkalan data, RLS, logik RM10/RM20/RM1, automasi, storan |
| `supabase/setup_all.sql` | Semua migrasi dalam SATU fail (untuk tampal di Supabase SQL Editor) |
| `supabase/seed_demo.sql` | Data demo (pilihan) — padam dengan `seed_demo_cleanup.sql` |
| `supabase/tests/` | Ujian peraturan perniagaan (50 ujian) |
| `docs/` | Panduan pemasangan, status, API, automasi, senarai semak pemilik |

## Mula di sini

1. **[docs/PANDUAN-PEMASANGAN.md](docs/PANDUAN-PEMASANGAN.md)** — langkah demi langkah (tanpa perlu pasang apa-apa di komputer).
2. **[docs/STATUS.md](docs/STATUS.md)** — apa yang siap, diuji, placeholder dan belum siap.
3. **[docs/SENARAI-SEMAK-PEMILIK.md](docs/SENARAI-SEMAK-PEMILIK.md)** — perkara yang pemilik perlu tetapkan sebelum pelancaran.

## Peraturan tetap (jangan ubah tanpa kelulusan pemilik)

RM10 pendaftaran tahun pertama · RM20 pembaharuan setiap 12 bulan · RM1 komisen bagi setiap unit jualan yang diluluskan ·
keahlian 12 bulan · tempoh tangguh 7 hari · jualan diisytiharkan penjual & disemak admin · paparan/klik/kegemaran bukan jualan ·
muat naik resit tidak mengaktifkan keahlian.

Peraturan ini dikuatkuasa dalam **pangkalan data** (`seroma_fee()`, kekangan `membership_fee_rule`, `admin_review_payment()`),
bukan hanya di skrin.

## Untuk pembangun

```bash
npm install
cp .env.example .env.local   # isi kunci Supabase
npm run dev                  # http://localhost:3000
npm test                     # ujian unit
npm run lint                 # semakan TypeScript
PGURL=postgres://postgres:postgres@localhost:5432 bash supabase/tests/run.sh   # ujian pangkalan data
npm run db:bundle            # jana semula supabase/setup_all.sql selepas ubah migrasi
```
