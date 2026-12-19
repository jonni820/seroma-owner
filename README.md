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

## Peraturan semasa: SEROMA Ringkas (keputusan pemilik, 19 Dis 2026)

- Yuran penjual: RM10 tahun pertama, RM20 setiap pembaharuan. Keahlian 12 bulan, tempoh tangguh 7 hari.
- Penjual **aktif terus** selepas hantar resit. Admin semak bank kemudian di **Admin → Duit Masuk**, dan "Tolak" membatalkan keahlian.
- Produk terus diterbitkan, tanpa kelulusan admin. Admin masih boleh menyembunyikan produk.
- **Tiada komisen** dan tiada laporan jualan. Kod lama masih ada tetapi dimatikan.
- Satu halaman **Terma & Privasi** (`/terms`).

Peraturan ini dikuatkuasa dalam pangkalan data (`supabase/migrations/20261219000010_seroma_ringkas.sql`).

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
