# Status Pembinaan SEROMA (18 Dis 2026)

Sumber: SEROMA Master Plan 5.2. Semua peraturan perniagaan dikekalkan tanpa perubahan.

## ✅ Siap & diuji

| Bahagian | Cara diuji |
|---|---|
| Skema pangkalan data (semua jadual Seksyen 20), RLS setiap jadual | Dipasang pada PostgreSQL 16 tanpa ralat |
| Yuran RM10 / RM20, keahlian 12 bulan, tangguh 7 hari, status penjual automatik | 50 ujian peraturan perniagaan lulus (`supabase/tests`) |
| Resit tidak mengaktifkan keahlian; hanya admin selepas semak transaksi bank | Diuji |
| Komisen RM1 × unit diluluskan, laporan jualan bertindih/berganda ditolak, ledger | Diuji |
| Pembaharuan awal menyambung dari tarikh tamat lama | Diuji |
| Paparan/klik/kegemaran tidak dikira jualan | Diuji |
| Admin wajib 2FA (aal2) — dikuatkuasa di pangkalan data | Diuji |
| Tiket sokongan (no. SRM-TYYMM-xxxxx), notifikasi + baris e-mel | Diuji |
| Automasi harian: status, peringatan 30/7/1 hari, invois RM20 auto, ranking, ringkasan analitik | Diuji |
| Semakan TypeScript & `next build` | Lulus |
| Ujian unit (vitest) | 9/9 lulus |

## 🟡 Siap tetapi belum diuji pada Supabase sebenar

Persekitaran pembinaan tidak dapat menjalankan Supabase penuh, jadi perkara berikut perlu dicuba selepas pemasangan:
- Log masuk / daftar / tetapan semula kata laluan / 2FA (Supabase Auth)
- Muat naik gambar produk, resit, logo (Supabase Storage)
- Semua halaman membaca data sebenar (PostgREST)
- Penghantaran e-mel melalui Resend
- Jadual pg_cron & GitHub Actions

## 🔶 Placeholder (pemilik perlu isi)

- Kaedah bayaran: satu QR DuitNow contoh — ganti dengan QR & akaun bank sebenar (Admin → Kaedah Bayaran)
- Teks polisi (Terma, Privasi, Kuki, Komuniti, dsb.) — draf v1; polisi Keahlian & Komisen sudah berisi peraturan sebenar
- Polisi bayaran balik: **tidak aktif** sehingga pemilik meluluskan
- Kekerapan invois komisen: **manual** (Admin → Tetapan) sehingga pemilik memutuskan (bulanan/manual)
- Gambar produk demo: botol ilustrasi, bukan foto sebenar

## ⬜ Belum dibina (di luar skop / fasa kemudian)

- Apl mudah alih (laman web sudah responsif untuk telefon)
- Gateway bayaran automatik untuk yuran (sengaja tiada; semakan manual oleh admin mengikut pelan)
- Notifikasi WhatsApp/SMS (berbayar — perlukan persetujuan pemilik)
- Carian teks penuh lanjutan (kini guna carian `ilike` biasa)

## Isu diketahui

- `supabase/config.jsonc` hanya untuk pembangunan setempat; tidak digunakan oleh projek Supabase dalam talian.
- Jika Supabase dijeda (tiada aktiviti 7 hari), laman akan ralat sehingga anda klik **Restore** di papan pemuka Supabase.
