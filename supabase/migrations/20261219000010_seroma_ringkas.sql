-- =====================================================================
-- SEROMA RINGKAS (keputusan pemilik, 19 Dis 2026)
--  * Penjual AKTIF TERUS selepas hantar resit. Admin semak bank kemudian;
--    "Tolak" membatalkan pengaktifan.
--  * Produk terus diterbitkan (tiada kelulusan admin).
--  * Komisen RM1 & laporan jualan ditutup.
--  * Yuran kekal: RM10 tahun pertama, RM20 pembaharuan, 12 bulan, tangguh 7 hari.
-- =====================================================================

-- ---------- Aktifkan keahlian daripada satu bayaran (dalaman) ----------
create or replace function public.activate_membership_from_submission(p_submission uuid)
returns date language plpgsql security definer set search_path = public as $$
declare s payment_submissions; mi membership_invoices; m seller_memberships; uid uuid; new_start date; new_end date;
begin
  select * into s from payment_submissions where id = p_submission;
  select * into mi from membership_invoices where id = s.membership_invoice_id for update;
  if mi.status = 'paid' then return null; end if;            -- idempotent
  select * into m from seller_memberships where seller_id = s.seller_id for update;
  select user_id into uid from seller_profiles where id = s.seller_id;

  -- simpan tarikh lama supaya "Tolak" boleh memulihkannya
  insert into payment_audit_logs(submission_id, action, actor_id, details)
    values (s.id, 'auto_activated', null, jsonb_build_object('prev_start', m.start_date, 'prev_expiry', m.expiry_date));

  if mi.kind = 'renewal' and m.expiry_date is not null and current_date < m.expiry_date + seroma_grace_days() then
    new_start := m.expiry_date;
  else
    new_start := current_date;
  end if;
  new_end := (new_start + make_interval(months => seroma_membership_months()))::date;

  update membership_invoices set status = 'paid', paid_at = now() where id = mi.id;
  insert into seller_memberships(seller_id, start_date, expiry_date) values (s.seller_id, new_start, new_end)
    on conflict (seller_id) do update set start_date = excluded.start_date, expiry_date = excluded.expiry_date, updated_at = now();
  insert into seller_financial_ledger(seller_id, entry_type, ref_id, description, credit)
    values (s.seller_id, 'membership_payment', s.id, 'Bayaran diterima: ' || s.reference, s.amount)
    on conflict do nothing;
  insert into membership_history(seller_id, invoice_id, event, period_start, period_end)
    values (s.seller_id, mi.id, case mi.kind when 'first_registration' then 'activated' else 'renewed' end, new_start, new_end);
  perform refresh_seller_status(s.seller_id);
  perform notify(uid, 'payment_approved', 'Terima kasih! Kedai anda kini aktif', 'Thank you! Your store is now active',
    'Keahlian anda sah sehingga ' || to_char(new_end,'DD/MM/YYYY') || '.', 'Your membership is valid until ' || to_char(new_end,'DD/MM/YYYY') || '.', '/seller', true);
  return new_end;
end $$;
revoke execute on function public.activate_membership_from_submission(uuid) from public, anon, authenticated;

-- ---------- Penjual hantar resit -> aktif terus ----------
create or replace function public.submit_payment(p_invoice_type text, p_invoice_id uuid, p_method uuid,
  p_reference text, p_paid_on date, p_receipt_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid := my_seller_id(); amt numeric; sub uuid; dup boolean;
begin
  if sid is null then raise exception 'NOT_SELLER'; end if;
  if p_invoice_type <> 'membership' then raise exception 'INVALID_INVOICE_TYPE'; end if;
  if coalesce(trim(p_reference),'') = '' then raise exception 'REFERENCE_REQUIRED'; end if;
  if p_receipt_path is null or split_part(p_receipt_path,'/',1) <> auth.uid()::text then raise exception 'RECEIPT_REQUIRED'; end if;
  if p_paid_on > current_date then raise exception 'INVALID_DATE'; end if;
  if not exists (select 1 from payment_methods where id = p_method and is_active) then raise exception 'INVALID_METHOD'; end if;

  select amount into amt from membership_invoices where id = p_invoice_id and seller_id = sid and status = 'awaiting_payment' for update;
  if amt is null then raise exception 'INVOICE_NOT_PAYABLE'; end if;

  select exists (select 1 from payment_submissions where lower(reference) = lower(trim(p_reference)) and status <> 'rejected') into dup;
  insert into payment_submissions(seller_id, membership_invoice_id, payment_method_id, amount, reference, paid_on, possible_duplicate)
    values (sid, p_invoice_id, p_method, amt, trim(p_reference), p_paid_on, dup)
    returning id into sub;
  insert into payment_receipts(submission_id, file_path) values (sub, p_receipt_path);
  insert into payment_audit_logs(submission_id, action, actor_id, details) values (sub, 'submitted', auth.uid(), jsonb_build_object('amount', amt, 'duplicate_flag', dup));

  perform activate_membership_from_submission(sub);
  perform notify_admins('payment_submission', 'Bayaran masuk: semak bank', 'Payment received: check bank',
    'RM' || amt || ' · ' || trim(p_reference), '/admin/payments');
  return sub;
end $$;

-- ---------- Admin: "Duit masuk" (sahkan) atau "Tolak" (batal pengaktifan) ----------
create or replace function public.admin_review_payment(p_submission uuid, p_decision payment_submission_status, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s payment_submissions; uid uuid; prev jsonb; still_open boolean;
begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'INVALID_DECISION'; end if;
  select * into s from payment_submissions where id = p_submission for update;
  if s.id is null then raise exception 'NOT_FOUND'; end if;
  if s.status <> 'pending' then raise exception 'ALREADY_REVIEWED'; end if;
  select user_id into uid from seller_profiles where id = s.seller_id;

  update payment_submissions set status = p_decision where id = s.id;
  insert into payment_verifications(submission_id, decision, notes, verified_by) values (s.id, p_decision, p_notes, auth.uid());
  insert into payment_audit_logs(submission_id, action, actor_id, details) values (s.id, p_decision::text, auth.uid(), jsonb_build_object('notes', p_notes));

  if s.membership_invoice_id is not null then
    if p_decision = 'approved' then
      perform activate_membership_from_submission(s.id);   -- tiada kesan jika sudah aktif
    else
      select details into prev from payment_audit_logs where submission_id = s.id and action = 'auto_activated' order by created_at desc limit 1;
      select exists(select 1 from membership_invoices where id = s.membership_invoice_id and status <> 'paid') into still_open;
      if prev is not null and not still_open then
        update seller_memberships set start_date = (prev->>'prev_start')::date, expiry_date = (prev->>'prev_expiry')::date, updated_at = now()
          where seller_id = s.seller_id;
        update membership_invoices set status = 'awaiting_payment', paid_at = null where id = s.membership_invoice_id;
        insert into seller_financial_ledger(seller_id, entry_type, ref_id, description, debit, created_by)
          values (s.seller_id, 'adjustment', s.id, 'Bayaran ditolak: ' || s.reference, s.amount, auth.uid()) on conflict do nothing;
        insert into membership_history(seller_id, invoice_id, event) values (s.seller_id, s.membership_invoice_id, 'payment_rejected');
      end if;
      perform refresh_seller_status(s.seller_id);
      perform notify(uid, 'payment_rejected', 'Bayaran tidak diterima', 'Payment not received',
        coalesce(p_notes, 'Kami tidak menjumpai bayaran ini dalam akaun bank. Sila bayar semula.'),
        coalesce(p_notes, 'We could not find this payment in our bank account. Please pay again.'), '/seller/billing', true);
    end if;
  end if;
  perform write_audit('payment.' || p_decision::text, 'payment_submissions', s.id, jsonb_build_object('amount', s.amount, 'notes', p_notes));
end $$;

-- ---------- Produk terus diterbitkan ----------
create or replace function public.products_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_admin() or auth.uid() is null then
    if new.status = 'published' and new.published_at is null then new.published_at = now(); end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.seller_id = old.seller_id;
    new.editor_pick = old.editor_pick;
    -- produk yang disembunyikan admin kekal tersembunyi
    if old.status = 'rejected' and new.status <> 'archived' then new.status = 'rejected'; end if;
  else
    new.editor_pick = false;
  end if;
  if new.status in ('pending_review','published') then new.status = 'published'; end if;
  if new.status = 'rejected' and (tg_op = 'INSERT' or old.status <> 'rejected') then new.status = 'draft'; end if;
  new.rejection_reason = case when tg_op = 'UPDATE' then old.rejection_reason end;
  new.published_at = case when new.status = 'published' then coalesce(case when tg_op = 'UPDATE' then old.published_at end, now())
                          else case when tg_op = 'UPDATE' then old.published_at end end;
  return new;
end $$;

-- Produk yang sedang menunggu semakan: terbitkan terus
update products set status = 'published', published_at = coalesce(published_at, now()) where status = 'pending_review';

-- ---------- Tutup komisen ----------
update automation_jobs set enabled = false where key in ('commission_invoices','commission_overdue');
update platform_settings set value = '"manual"'::jsonb where key = 'commission_invoice_frequency';

-- ---------- Satu halaman: Terma & Privasi ringkas (boleh disunting di Admin → Terma) ----------
insert into platform_policies(key, title_ms, title_en) values ('terms-ringkas', 'Terma & Privasi SEROMA', 'SEROMA Terms & Privacy')
  on conflict (key) do nothing;
insert into policy_versions(policy_id, version, body_ms, body_en)
select id, '1.0',
$ms$1. SEROMA ialah direktori wangian tempatan Malaysia. SEROMA bukan kedai: pembelian, bayaran produk dan penghantaran dibuat terus antara pelanggan dan penjual.

2. Penjual membayar yuran keahlian: RM10 untuk tahun pertama dan RM20 untuk setiap pembaharuan. Setiap bayaran sah selama 12 bulan, dengan tempoh tangguh 7 hari selepas tamat.

3. Kedai aktif sebaik resit dihantar. Jika bayaran tidak dijumpai dalam akaun bank SEROMA, keahlian dibatalkan sehingga bayaran dibuat semula.

4. Penjual bertanggungjawab atas ketepatan maklumat produk. Produk tiruan, palsu, berbahaya atau maklumat yang mengelirukan tidak dibenarkan. SEROMA boleh menyembunyikan produk atau kedai yang melanggar terma ini.

5. Privasi: kami menyimpan nama, e-mel dan maklumat kedai yang anda berikan. Nama kedai, negeri, bandar dan pautan WhatsApp/kedai dipaparkan kepada umum. Alamat, telefon dan e-mel peribadi tidak dipaparkan. Statistik pelawat adalah tanpa nama. Data tidak dijual kepada pihak lain.

6. Untuk soalan atau memadam akaun, hubungi kami melalui halaman Bantuan.$ms$,
$en$1. SEROMA is a directory of Malaysian local fragrances. SEROMA is not a shop: purchases, product payments and delivery are arranged directly between customers and sellers.

2. Sellers pay a membership fee: RM10 for the first year and RM20 for each renewal. Each payment is valid for 12 months, with a 7-day grace period after expiry.

3. A store becomes active as soon as the receipt is submitted. If the payment is not found in SEROMA's bank account, the membership is cancelled until payment is made again.

4. Sellers are responsible for accurate product information. Counterfeit, fake or harmful products and misleading information are not allowed. SEROMA may hide products or stores that break these terms.

5. Privacy: we store the name, email and store details you provide. Store name, state, city and WhatsApp/store links are shown publicly. Private address, phone and email are not shown. Visitor statistics are anonymous. Data is never sold.

6. For questions or account deletion, contact us through the Help page.$en$
from platform_policies where key = 'terms-ringkas'
on conflict (policy_id, version) do nothing;
