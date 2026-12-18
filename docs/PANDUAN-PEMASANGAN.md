# Panduan Pemasangan SEROMA (tanpa pasang apa-apa di komputer)

Semua perkhidmatan di bawah ada **pelan percuma**. Anda tidak perlu bayar apa-apa untuk mula.
Buat satu bahagian pada satu masa. Jika tersekat, berhenti dan tanya.

---

## Bahagian A — Pangkalan data (Supabase, percuma)

1. Buka https://supabase.com → **Start your project** → daftar (boleh guna akaun GitHub).
2. Klik **New project**. Nama: `seroma`. Region: **Southeast Asia (Singapore)**. Cipta kata laluan pangkalan data dan **simpan** di tempat selamat.
3. Tunggu 1–2 minit sehingga projek siap.
4. Menu kiri → **SQL Editor** → **New query**.
5. Buka fail `supabase/setup_all.sql` dalam repo, salin **semua** isinya, tampal, klik **Run**. Mesti keluar "Success".
6. Semak: menu kiri → **Database → Extensions** → `pg_cron` patut sudah hidup (fail SQL menghidupkannya sendiri).
   Jika tidak, hidupkan, kemudian jalankan semula blok `do $cron$ ... $cron$;` di hujung `setup_all.sql`.
7. Menu kiri → **Authentication → Sign In / Providers → Email**: pastikan Email dihidupkan.
8. **Authentication → Multi-Factor**: pastikan **TOTP (Authenticator app)** dihidupkan (percuma). Admin wajib guna 2FA.
9. **Project Settings → API**: salin 3 nilai ini (untuk Bahagian B):
   - Project URL
   - `anon` `public` key
   - `service_role` key (**RAHSIA** — jangan kongsi dengan sesiapa)

> Had percuma Supabase: 500 MB pangkalan data, 1 GB storan fail, projek **dijeda jika tiada aktiviti 7 hari**
> (GitHub Actions dalam repo ini "mengetuk" laman setiap 15 minit supaya ia tidak dijeda — lihat Bahagian D).

---

## Bahagian B — Laman web (Netlify, percuma, dibenarkan untuk kegunaan komersial)

1. Buka https://app.netlify.com → daftar dengan akaun GitHub.
2. **Add new site → Import an existing project → GitHub** → pilih repo `seroma`.
3. Netlify akan baca `netlify.toml` sendiri. Sebelum klik Deploy, buka **Environment variables** dan tambah:

| Nama | Nilai |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL dari Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (rahsia) |
| `NEXT_PUBLIC_SITE_URL` | alamat laman Netlify anda, cth. `https://seroma.netlify.app` |
| `CRON_SECRET` | satu kata rahsia panjang ciptaan anda (cth. 40 huruf rawak) |
| `RESEND_API_KEY` | (pilihan, untuk e-mel — Bahagian E) |
| `EMAIL_FROM` | (pilihan) cth. `SEROMA <noreply@domainanda.my>` |

4. Klik **Deploy**. Tunggu 3–5 minit. Buka alamat laman — anda patut nampak laman utama SEROMA (kosong, belum ada produk).
5. Kembali ke Supabase → **Authentication → URL Configuration**:
   - Site URL: alamat Netlify anda
   - Redirect URLs: tambah `https://ALAMAT-ANDA/auth/callback`

> Had percuma Netlify: 300 kredit sebulan (cukup untuk permulaan). Domain sendiri (cth. seroma.my) **tidak wajib** —
> hanya beli jika anda mahu, kemudian.

---

## Bahagian C — Jadikan diri anda Super Admin

1. Buka laman anda → **Daftar** → cipta akaun dengan e-mel anda → sahkan e-mel.
2. Di Supabase → SQL Editor, jalankan (tukar e-mel):

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'EMEL-ANDA@contoh.com';
```

3. Log masuk semula → **Akaun → Keselamatan** → imbas kod QR dengan Google Authenticator / Microsoft Authenticator → masukkan kod 6 digit.
4. Kini menu **Admin** akan muncul. Tanpa 2FA, pangkalan data sendiri akan menolak semua tindakan admin.

---

## Bahagian D — Automasi (GitHub Actions, percuma)

Ini menghantar e-mel beratur, menjalankan semakan harian (tamat keahlian, peringatan, ranking) dan menghalang Supabase dijeda.

1. Di GitHub, buka repo → **Settings → Secrets and variables → Actions**.
2. Tab **Secrets** → **New repository secret**:
   - `SITE_URL` = alamat laman anda (tanpa `/` di hujung)
   - `CRON_SECRET` = **sama** dengan yang anda letak di Netlify
3. Tab **Variables** → **New repository variable**: `CRON_ENABLED` = `true`
4. Tab **Actions** di repo → pastikan workflow "SEROMA cron" berjalan (tanda hijau).

---

## Bahagian E — E-mel (pilihan, Resend percuma 3,000 e-mel/bulan)

Tanpa ini, notifikasi tetap muncul **dalam laman** (ikon loceng), tetapi e-mel tidak dihantar.

1. Daftar di https://resend.com → **API Keys** → cipta kunci → letak sebagai `RESEND_API_KEY` di Netlify.
2. Untuk hantar dari domain sendiri, Resend perlukan domain disahkan. Sebelum ada domain, anda hanya boleh hantar ke e-mel anda sendiri (untuk ujian).

---

## Bahagian F — Data demo (pilihan)

Mahu lihat laman penuh dengan contoh penjual & produk (nama rekaan)?
- Jalankan `supabase/seed_demo.sql` di SQL Editor.
- Untuk buang semuanya sebelum pelancaran sebenar: jalankan `supabase/seed_demo_cleanup.sql`.

---

## Selepas pemasangan

Lihat **[SENARAI-SEMAK-PEMILIK.md](SENARAI-SEMAK-PEMILIK.md)** — perkara yang anda perlu isi sendiri (QR DuitNow sebenar, teks polisi, dsb.).
