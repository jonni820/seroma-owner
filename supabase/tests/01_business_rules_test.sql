-- =====================================================================
-- Ujian peraturan perniagaan SEROMA (Master Plan 5.2, seksyen 26)
-- Jalankan: bash supabase/tests/run.sh   (perlukan PostgreSQL tempatan)
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;

create or replace function pg_temp.as_user(uid text, aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"role":"anon"}', false); execute 'set role anon'; end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'GAGAL: %', msg; end if; raise notice 'LULUS: %', msg; end $$;
set client_min_messages = notice;

-- Pengguna ujian
insert into auth.users(id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','penjual@test.my','{"full_name":"Penjual Ujian"}'),
 ('22222222-2222-2222-2222-222222222222','admin@test.my','{"full_name":"Admin Ujian"}'),
 ('33333333-3333-3333-3333-333333333333','pelanggan@test.my','{"full_name":"Pelanggan Ujian"}');
insert into user_roles(user_id, role) values ('22222222-2222-2222-2222-222222222222','admin');
select pg_temp.ok((select count(*) from profiles) = 3, 'profil & peranan pelanggan dicipta automatik');

-- ---------- 26.1 Membership ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select register_seller('{"owner_name":"Ali","business_name":"Ali Ent","store_name":"Kedai Ujian Wangi","phone":"0123","email":"ali@test.my",
  "business_address":"No 1 Jalan Rahsia","state":"Selangor","city":"Shah Alam","terms_accepted":true}'::jsonb);
select pg_temp.ok((select amount from membership_invoices) = 10.00 and (select kind::text from membership_invoices) = 'first_registration', 'invois pendaftaran pertama = RM10');
select pg_temp.ok((select status::text from seller_profiles) = 'pending_payment', 'status = pending_payment');
do $$ begin perform register_seller('{"terms_accepted":true}'); raise exception 'patut gagal'; exception when others then
  perform pg_temp.ok(sqlerrm = 'ALREADY_SELLER', 'tidak boleh daftar dua kali'); end $$;
do $$ begin update membership_invoices set amount = 1; perform pg_temp.ok((select amount from membership_invoices) = 10, 'penjual tidak boleh ubah amaun invois');
  exception when insufficient_privilege then perform pg_temp.ok(true, 'penjual tidak boleh ubah amaun invois'); end $$;

select submit_payment('membership', (select id from membership_invoices), (select id from payment_methods limit 1), 'REF001', current_date,
  '11111111-1111-1111-1111-111111111111/resit.jpg');
select pg_temp.ok((select status::text from seller_profiles) = 'active', 'RINGKAS: hantar resit -> aktif terus');
select pg_temp.ok((select expiry_date from seller_memberships) = (current_date + interval '12 months')::date, 'RINGKAS: tamat tempoh = +12 bulan');
do $$ begin perform submit_payment('membership', (select id from membership_invoices), (select id from payment_methods limit 1), 'REF002', current_date,
  '11111111-1111-1111-1111-111111111111/r2.jpg'); raise exception 'patut gagal'; exception when others then
  perform pg_temp.ok(sqlerrm = 'INVOICE_NOT_PAYABLE', 'penghantaran bayaran berganda dihalang'); end $$;

-- admin tanpa 2FA
reset role; select pg_temp.as_user('22222222-2222-2222-2222-222222222222','aal1');
do $$ begin perform admin_review_payment((select id from payment_submissions), 'approved'); raise exception 'patut gagal'; exception when others then
  perform pg_temp.ok(sqlerrm = 'ADMIN_2FA_REQUIRED', 'admin tanpa 2FA ditolak'); end $$;
reset role; select pg_temp.as_user('22222222-2222-2222-2222-222222222222','aal2');
select admin_review_payment((select id from payment_submissions), 'approved', 'Disemak dalam akaun bank');
select pg_temp.ok((select status::text from seller_profiles) = 'active', 'kekal aktif selepas admin sahkan duit masuk');
select pg_temp.ok((select expiry_date from seller_memberships) = (current_date + interval '12 months')::date, 'sahkan tidak menambah tempoh berganda');
do $$ begin perform admin_review_payment((select id from payment_submissions), 'approved'); raise exception 'patut gagal'; exception when others then
  perform pg_temp.ok(sqlerrm = 'ALREADY_REVIEWED', 'kelulusan berganda dihalang (idempotent)'); end $$;
select pg_temp.ok((select count(*) from seller_financial_ledger where entry_type = 'membership_payment') = 1, 'lejar: satu rekod bayaran');

-- Simulasi masa: tamat tempoh -> tempoh tangguh -> tamat
reset role; select set_config('request.jwt.claims', '', false);
update seller_memberships set expiry_date = current_date - 3;
select run_job('membership_status');
select pg_temp.ok((select status::text from seller_profiles) = 'grace_period', 'tempoh tangguh 7 hari bermula');
update seller_memberships set expiry_date = current_date - 8;
select run_job('membership_status');
select pg_temp.ok((select status::text from seller_profiles) = 'expired', 'tamat tempoh selepas 7 hari');
update seller_memberships set expiry_date = current_date + 7;
select run_job('membership_status');
select run_job('membership_reminders');
select pg_temp.ok((select amount from membership_invoices where status = 'awaiting_payment') = 20.00, 'invois pembaharuan automatik = RM20');
select pg_temp.ok((select count(*) from membership_reminders) >= 2, 'peringatan 30/7 hari dihantar');
select run_job('membership_reminders');
select pg_temp.ok((select count(*) from membership_invoices) = 2, 'tiada invois pembaharuan berganda');

-- Pembaharuan semasa aktif: disambung dari tarikh tamat lama
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select submit_payment('membership', (select id from membership_invoices where status = 'awaiting_payment'), (select id from payment_methods limit 1), 'REF003', current_date,
  '11111111-1111-1111-1111-111111111111/r3.jpg');
reset role; select pg_temp.as_user('22222222-2222-2222-2222-222222222222','aal2');
select pg_temp.ok((select expiry_date from seller_memberships) = (current_date + 7 + interval '12 months')::date, 'pembaharuan disambung dari tarikh tamat lama');
select admin_review_payment((select id from payment_submissions where status = 'pending'), 'rejected', 'Tiada dalam bank');
select pg_temp.ok((select expiry_date from seller_memberships) = current_date + 7, 'RINGKAS: Tolak memulihkan tarikh tamat lama');
select pg_temp.ok((select status::text from membership_invoices where kind = 'renewal') = 'awaiting_payment', 'RINGKAS: invois dibuka semula selepas Tolak');
reset role; select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select submit_payment('membership', (select id from membership_invoices where status = 'awaiting_payment'), (select id from payment_methods limit 1), 'REF004', current_date,
  '11111111-1111-1111-1111-111111111111/r4.jpg');
reset role; select pg_temp.as_user('22222222-2222-2222-2222-222222222222','aal2');
select admin_review_payment((select id from payment_submissions where status = 'pending'), 'approved');
select pg_temp.ok((select expiry_date from seller_memberships) = (current_date + 7 + interval '12 months')::date, 'bayar semula -> aktif semula');

-- ---------- Produk & moderasi ----------
reset role; select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into products(seller_id, name, slug, price, size_ml, concentration, status, editor_pick, family_id)
  values (my_seller_id(), 'Kasturi Ujian', 'kasturi-ujian', 99, 50, 'EDP', 'published', true, (select id from fragrance_families where slug='musky'));
select pg_temp.ok((select status::text from products) = 'published' and not (select editor_pick from products), 'RINGKAS: produk terus terbit; penjual tidak boleh set Editor''s Pick');
update products set name = 'Kasturi Ujian 2';
select pg_temp.ok((select status::text from products) = 'published', 'RINGKAS: suntingan tidak perlu semakan semula');
reset role; select pg_temp.as_anon();
select pg_temp.ok((select count(*) from products) = 1, 'produk diterbitkan kelihatan kepada awam');
select pg_temp.ok((select count(*) from seller_profiles) = 0, 'awam tidak boleh baca profil penjual (alamat peribadi)');
select pg_temp.ok((select count(*) from public_stores) = 1, 'kedai awam kelihatan (negeri/bandar sahaja)');
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_name = 'public_stores' and column_name in ('business_address','phone','email')), 'public_stores tiada alamat/telefon/e-mel');

-- ---------- 26.3 Sales & Commission ----------
reset role; select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.ok((submit_sales_report(current_date - 30, current_date - 1, 'WhatsApp',
  jsonb_build_array(jsonb_build_object('product_id', (select id from products), 'units', 50)), null, true)->>'estimated_commission')::numeric = 50, 'anggaran komisen 50 unit = RM50');
do $$ begin perform submit_sales_report(current_date - 30, current_date - 1, 'whatsapp',
  jsonb_build_array(jsonb_build_object('product_id', (select id from products), 'units', 5)), null, true); raise exception 'patut gagal'; exception when others then
  perform pg_temp.ok(sqlerrm = 'DUPLICATE_PERIOD', 'tempoh laporan berganda dikesan'); end $$;
select submit_sales_report(current_date - 10, current_date - 1, 'Booth',
  jsonb_build_array(jsonb_build_object('product_id', (select id from products), 'units', 3)), null, true);
select pg_temp.ok((select possible_duplicate from seller_sales_reports where sales_channel = 'Booth'), 'laporan bertindih ditanda kemungkinan berganda');
reset role; select pg_temp.as_anon();
select pg_temp.ok((select verified_units from product_public_stats) = 0, 'jualan belum diluluskan TIDAK dikira');
reset role; select pg_temp.as_user('22222222-2222-2222-2222-222222222222','aal2');
select pg_temp.ok((admin_review_sales_report((select id from seller_sales_reports where sales_channel = 'WhatsApp'), 'approved')->>'commission')::numeric = 50, 'komisen = unit diluluskan × RM1');
select admin_review_sales_report((select id from seller_sales_reports where sales_channel = 'Booth'), 'rejected', 'berganda');
reset role; select pg_temp.as_anon();
select pg_temp.ok((select verified_units from product_public_stats) = 50, 'Verified Seller-Reported Sales = 50 (yang diluluskan sahaja)');
reset role; select pg_temp.as_user('22222222-2222-2222-2222-222222222222','aal2');
select pg_temp.ok(generate_commission_invoices() = 1, 'satu invois komisen dijana');
select pg_temp.ok((select total from commission_invoices) = 50, 'jumlah invois komisen RM50');
select pg_temp.ok(generate_commission_invoices() = 0, 'tiada invois komisen berganda');

-- ---------- Kegemaran & paparan bukan jualan ----------
reset role; select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select pg_temp.ok(toggle_favourite((select id from products)), 'kegemaran ditambah');
select pg_temp.ok(not toggle_favourite((select id from products)), 'kegemaran dibuang (toggle)');
select toggle_favourite((select id from products));
do $$ begin insert into product_favourites(user_id, product_id) values (auth.uid(), (select id from products)); raise exception 'patut gagal';
  exception when unique_violation then perform pg_temp.ok(true, 'kegemaran unik (tiada berganda)'); end $$;
reset role; select pg_temp.as_anon();
select track_event('product_view', 'visitor-abcdef12', null, (select id from products));
select track_event('product_view', 'visitor-abcdef12', null, (select id from products));
select track_event('whatsapp', 'visitor-abcdef12', null, (select id from products));
select pg_temp.ok((select view_count from product_public_stats) = 1, 'paparan berganda dikurangkan');
select pg_temp.ok((select verified_units from product_public_stats) = 50, 'paparan/klik/kegemaran TIDAK dikira sebagai jualan');

-- ---------- Ulasan & sokongan ----------
reset role; select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
insert into product_reviews(product_id, user_id, rating, body) values ((select id from products), auth.uid(), 5, 'Sangat wangi');
do $$ begin insert into product_reviews(product_id, user_id, rating, body) values ((select id from products), auth.uid(), 1, 'Lagi sekali'); raise exception 'patut gagal';
  exception when unique_violation then perform pg_temp.ok(true, 'ulasan berganda dihalang'); end $$;
select pg_temp.ok((create_support_ticket('payment', 'Soalan bayaran', 'Bagaimana bayar?')->>'ticket_no') like 'SRM-T%', 'nombor tiket dijana automatik');
select pg_temp.ok((select count(*) from support_messages where is_system) = 1, 'pengakuan automatik dihantar');

-- ---------- RLS: penjual hanya nampak data sendiri ----------
select pg_temp.ok((select count(*) from membership_invoices) = 0, 'pelanggan tidak nampak invois penjual');
select pg_temp.ok((select count(*) from seller_financial_ledger) = 0, 'pelanggan tidak nampak lejar');
do $$ begin perform seller_dashboard(); raise exception 'patut gagal'; exception when others then
  perform pg_temp.ok(sqlerrm = 'NOT_SELLER', 'bukan penjual tidak boleh lihat analitik penjual'); end $$;
select pg_temp.ok((select count(*) from notifications) >= 1 and (select count(distinct user_id) from notifications) = 1, 'notifikasi hanya milik sendiri');

reset role; select set_config('request.jwt.claims', '', false);
select run_daily_automation();
select pg_temp.ok((select count(*) from automation_job_runs where status = 'failed') = 0, 'semua kerja automasi berjaya');
select pg_temp.ok((select count(*) from product_discovery_rankings where section = 'best_sellers') = 1, 'Best Sellers guna jualan diluluskan');
select pg_temp.ok((select count(*) from notification_delivery_logs where status = 'queued') > 0, 'e-mel dimasukkan ke barisan');
select pg_temp.ok((select count(*) from audit_logs) > 5, 'rekod audit dijana');
\echo 'SEMUA UJIAN LULUS'
