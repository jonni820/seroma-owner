-- =====================================================================
-- SEROMA — Logik perniagaan deterministik (Master Plan 5.2, seksyen 3, 8–10, 19.7)
-- Semua pengiraan wang, invois, tempoh keahlian, komisen & status bayaran
-- dibuat DI SINI (pangkalan data), bukan di pelayar pengguna.
-- =====================================================================

-- ---------- PERATURAN TETAP (3.5) — jangan ubah tanpa kelulusan pemilik ----------
create or replace function public.seroma_fee(k membership_invoice_kind) returns numeric
language sql immutable as $$ select case k when 'first_registration' then 10.00 when 'renewal' then 20.00 end $$;
create or replace function public.seroma_commission_per_unit() returns numeric language sql immutable as $$ select 1.00 $$;
create or replace function public.seroma_membership_months() returns int language sql immutable as $$ select 12 $$;
create or replace function public.seroma_grace_days() returns int language sql immutable as $$ select 7 $$;

create or replace function public.setting(k text, fallback jsonb default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select value from platform_settings where key = k), fallback) $$;

-- ---------- Audit & notifikasi ----------
create or replace function public.write_audit(p_action text, p_entity text, p_entity_id uuid, p_details jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into audit_logs(actor_id, action, entity, entity_id, details) values (auth.uid(), p_action, p_entity, p_entity_id, p_details)
$$;

-- Hantar notifikasi dalam aplikasi + barisan e-mel.
-- Mesej penting (akaun/kewangan) TIDAK boleh dimatikan oleh pilihan pemasaran (13.4).
create or replace function public.notify(p_user uuid, p_type text, p_title_ms text, p_title_en text,
  p_body_ms text default null, p_body_en text default null, p_link text default null, p_essential boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare nid uuid; pref notification_preferences; send_email boolean; addr text; loc text;
begin
  insert into notifications(user_id, type, title_ms, title_en, body_ms, body_en, link, is_essential)
  values (p_user, p_type, p_title_ms, p_title_en, p_body_ms, p_body_en, p_link, p_essential) returning id into nid;
  select * into pref from notification_preferences where user_id = p_user;
  send_email := p_essential or case
      when p_type like 'forum%' then coalesce(pref.forum_email, true)
      when p_type like 'review%' then coalesce(pref.review_email, true)
      when p_type like 'announcement%' then coalesce(pref.announcement_email, true)
      when p_type like 'marketing%' then coalesce(pref.marketing_email, false)
      else true end;
  if send_email then
    select email into addr from auth.users where id = p_user;
    select coalesce(locale,'ms') into loc from profiles where id = p_user;
    if addr is not null then
      insert into notification_delivery_logs(notification_id, user_id, template, to_email, subject, payload)
      values (nid, p_user, p_type, addr, case when loc = 'en' then p_title_en else p_title_ms end,
              jsonb_build_object('body', case when loc = 'en' then p_body_en else p_body_ms end, 'link', p_link, 'locale', loc));
    end if;
  end if;
  return nid;
end $$;

create or replace function public.notify_admins(p_type text, p_title_ms text, p_title_en text, p_body text default null, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a record; begin
  for a in select user_id from user_roles where role = 'admin' loop
    perform notify(a.user_id, p_type, p_title_ms, p_title_en, p_body, p_body, p_link, true);
  end loop;
end $$;

-- ---------- Pengguna baharu ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name, locale)
    values (new.id, new.raw_user_meta_data->>'full_name', coalesce(nullif(new.raw_user_meta_data->>'locale',''),'ms'))
    on conflict (id) do nothing;
  insert into user_roles(user_id, role) values (new.id, 'customer') on conflict do nothing;
  insert into notification_preferences(user_id) values (new.id) on conflict do nothing;
  perform notify(new.id, 'account_registration', 'Selamat datang ke SEROMA', 'Welcome to SEROMA',
    'Akaun anda telah berjaya didaftarkan.', 'Your account has been created.', '/account', true);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- Status penjual (dikira daripada tarikh keahlian) ----------
create or replace function public.compute_seller_status(p_seller uuid) returns seller_status
language plpgsql stable security definer set search_path = public as $$
declare sp seller_profiles; m seller_memberships; has_review boolean;
begin
  select * into sp from seller_profiles where id = p_seller;
  if sp.verification_status = 'suspended' then return 'suspended'; end if;
  select * into m from seller_memberships where seller_id = p_seller;
  if m.expiry_date is null then
    select exists(select 1 from membership_invoices where seller_id = p_seller and status = 'payment_review') into has_review;
    return case when has_review then 'payment_review'::seller_status else 'pending_payment'::seller_status end;
  end if;
  if current_date < m.expiry_date then return 'active'; end if;
  if current_date < m.expiry_date + seroma_grace_days() then return 'grace_period'; end if;
  return 'expired';
end $$;

create or replace function public.refresh_seller_status(p_seller uuid) returns seller_status
language plpgsql security definer set search_path = public as $$
declare s seller_status; begin
  s := compute_seller_status(p_seller);
  update seller_profiles set status = s where id = p_seller and status is distinct from s;
  return s;
end $$;

-- ---------- Invois keahlian: sistem tentukan RM10 / RM20 (8.4, 19.2) ----------
create or replace function public.create_membership_invoice(p_seller uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare inv uuid; k membership_invoice_kind; amt numeric;
begin
  perform 1 from seller_profiles where id = p_seller for update;  -- elak invois berganda serentak
  select id into inv from membership_invoices where seller_id = p_seller and status in ('awaiting_payment','payment_review');
  if inv is not null then return inv; end if;
  -- Pendaftaran pertama jika belum pernah ada invois pendaftaran yang dibayar; selainnya pembaharuan
  k := case when exists (select 1 from membership_invoices where seller_id = p_seller and kind = 'first_registration' and status = 'paid')
            then 'renewal' else 'first_registration' end;
  amt := seroma_fee(k);
  insert into membership_invoices(invoice_no, seller_id, kind, amount, due_date)
    values ('SRM-M' || to_char(now(),'YYMM') || '-' || lpad(nextval('membership_invoice_seq')::text, 5, '0'),
            p_seller, k, amt, current_date + 14)
    returning id into inv;
  insert into seller_financial_ledger(seller_id, entry_type, ref_id, description, debit)
    values (p_seller, 'membership_invoice', inv, case k when 'first_registration' then 'Pendaftaran tahun pertama' else 'Pembaharuan tahunan' end, amt);
  return inv;
end $$;
revoke execute on function public.create_membership_invoice(uuid) from public, anon, authenticated;

-- ---------- Pendaftaran penjual (8.1) ----------
create or replace function public.register_seller(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid; base_slug text; final_slug text; n int := 0; inv uuid; pv record;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if exists (select 1 from seller_profiles where user_id = auth.uid()) then raise exception 'ALREADY_SELLER'; end if;
  if coalesce((p->>'terms_accepted')::boolean, false) is not true then raise exception 'TERMS_REQUIRED'; end if;
  if coalesce(trim(p->>'owner_name'),'') = '' or coalesce(trim(p->>'business_name'),'') = '' or coalesce(trim(p->>'store_name'),'') = ''
     or coalesce(trim(p->>'phone'),'') = '' or coalesce(trim(p->>'email'),'') = '' or coalesce(trim(p->>'business_address'),'') = ''
     or coalesce(trim(p->>'state'),'') = '' or coalesce(trim(p->>'city'),'') = '' then
    raise exception 'MISSING_FIELDS';
  end if;
  if (p->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;

  insert into seller_profiles(user_id, owner_name, business_name, phone, email, business_address, state, city, district,
      brand_story_ms, brand_story_en, social_links, business_registration_no, terms_accepted_at, status)
  values (auth.uid(), trim(p->>'owner_name'), trim(p->>'business_name'), trim(p->>'phone'), lower(trim(p->>'email')),
      trim(p->>'business_address'), p->>'state', trim(p->>'city'), nullif(trim(p->>'district'),''),
      p->>'brand_story_ms', p->>'brand_story_en', coalesce(p->'social_links','{}'::jsonb), nullif(trim(p->>'business_registration_no'),''),
      now(), 'pending_registration')
  returning id into sid;

  base_slug := trim(both '-' from regexp_replace(lower(p->>'store_name'), '[^a-z0-9]+', '-', 'g'));
  if base_slug = '' then base_slug := 'kedai'; end if;
  final_slug := base_slug;
  while exists (select 1 from seller_stores where slug = final_slug) loop
    n := n + 1; final_slug := base_slug || '-' || n;
  end loop;
  insert into seller_stores(seller_id, store_name, slug) values (sid, trim(p->>'store_name'), final_slug);
  insert into seller_memberships(seller_id) values (sid);
  insert into brands(seller_id, name, slug) values (sid, trim(p->>'store_name'), final_slug) on conflict do nothing;
  insert into user_roles(user_id, role) values (auth.uid(), 'seller') on conflict do nothing;
  insert into seller_verification_records(seller_id, status, notes) values (sid, 'pending_verification', 'Pendaftaran baharu');

  -- Rekod versi polisi terkini yang dipersetujui (15)
  for pv in select distinct on (pp.id) v.id from platform_policies pp join policy_versions v on v.policy_id = pp.id
            where v.effective_date <= current_date order by pp.id, v.effective_date desc, v.created_at desc loop
    insert into seller_policy_acceptances(seller_id, policy_version_id) values (sid, pv.id) on conflict do nothing;
  end loop;

  inv := create_membership_invoice(sid);
  update seller_profiles set status = 'pending_payment' where id = sid;
  insert into membership_history(seller_id, invoice_id, event) values (sid, inv, 'registered');
  perform notify(auth.uid(), 'membership_invoice', 'Invois pendaftaran RM10 dijana', 'RM10 registration invoice generated',
    'Sila buat bayaran dan muat naik resit di papan pemuka penjual.', 'Please pay and upload your receipt in the seller dashboard.', '/seller/billing', true);
  perform notify_admins('seller_registration', 'Pendaftaran penjual baharu', 'New seller registration', trim(p->>'store_name'), '/admin/sellers');
  perform write_audit('seller.register', 'seller_profiles', sid, jsonb_build_object('store', p->>'store_name'));
  return sid;
end $$;

-- Penjual minta invois pembaharuan (sistem juga menjana secara automatik 30 hari sebelum tamat)
create or replace function public.seller_request_renewal() returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid := my_seller_id(); st seller_status;
begin
  if sid is null then raise exception 'NOT_SELLER'; end if;
  st := refresh_seller_status(sid);
  if st not in ('active','grace_period','expired') then raise exception 'NOT_ELIGIBLE_FOR_RENEWAL'; end if;
  return create_membership_invoice(sid);
end $$;

-- ---------- Bayaran: penjual hantar resit (10.3) ----------
-- Muat naik resit SAHAJA tidak sekali-kali mengaktifkan keahlian.
create or replace function public.submit_payment(p_invoice_type text, p_invoice_id uuid, p_method uuid,
  p_reference text, p_paid_on date, p_receipt_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid := my_seller_id(); amt numeric; sub uuid; dup boolean;
begin
  if sid is null then raise exception 'NOT_SELLER'; end if;
  if coalesce(trim(p_reference),'') = '' then raise exception 'REFERENCE_REQUIRED'; end if;
  if p_receipt_path is null or split_part(p_receipt_path,'/',1) <> auth.uid()::text then raise exception 'RECEIPT_REQUIRED'; end if;
  if p_paid_on > current_date then raise exception 'INVALID_DATE'; end if;
  if not exists (select 1 from payment_methods where id = p_method and is_active) then raise exception 'INVALID_METHOD'; end if;

  if p_invoice_type = 'membership' then
    select amount into amt from membership_invoices where id = p_invoice_id and seller_id = sid and status = 'awaiting_payment' for update;
  elsif p_invoice_type = 'commission' then
    select total into amt from commission_invoices where id = p_invoice_id and seller_id = sid and status in ('awaiting_payment','overdue') for update;
  else raise exception 'INVALID_INVOICE_TYPE'; end if;
  if amt is null then raise exception 'INVOICE_NOT_PAYABLE'; end if;

  select exists (select 1 from payment_submissions where lower(reference) = lower(trim(p_reference)) and status <> 'rejected') into dup;
  insert into payment_submissions(seller_id, membership_invoice_id, commission_invoice_id, payment_method_id, amount, reference, paid_on, possible_duplicate)
    values (sid, case when p_invoice_type = 'membership' then p_invoice_id end, case when p_invoice_type = 'commission' then p_invoice_id end,
            p_method, amt, trim(p_reference), p_paid_on, dup)
    returning id into sub;
  insert into payment_receipts(submission_id, file_path) values (sub, p_receipt_path);
  insert into payment_audit_logs(submission_id, action, actor_id, details) values (sub, 'submitted', auth.uid(), jsonb_build_object('amount', amt, 'duplicate_flag', dup));

  if p_invoice_type = 'membership' then
    update membership_invoices set status = 'payment_review' where id = p_invoice_id;
    update seller_profiles set status = 'payment_review' where id = sid and status = 'pending_payment';
  else
    update commission_invoices set status = 'payment_review' where id = p_invoice_id;
  end if;
  perform notify(auth.uid(), 'payment_submission', 'Resit bayaran diterima', 'Payment receipt received',
    'Bayaran anda sedang disemak oleh SEROMA. Keahlian/invois dikemas kini selepas transaksi bank disahkan.',
    'Your payment is being reviewed. Membership/invoice updates after the bank transaction is verified.', '/seller/billing', true);
  perform notify_admins('payment_submission', 'Bayaran baharu untuk disemak', 'New payment to verify', trim(p_reference), '/admin/payments');
  return sub;
end $$;

-- ---------- Bayaran: admin sahkan transaksi bank sebenar (10.3, 19.2) ----------
create or replace function public.admin_review_payment(p_submission uuid, p_decision payment_submission_status, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s payment_submissions; mi membership_invoices; m seller_memberships; uid uuid;
        new_start date; new_end date;
begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  if p_decision not in ('approved','rejected','more_information_required') then raise exception 'INVALID_DECISION'; end if;
  select * into s from payment_submissions where id = p_submission for update;
  if s.id is null then raise exception 'NOT_FOUND'; end if;
  if s.status <> 'pending' then raise exception 'ALREADY_REVIEWED'; end if;   -- idempotent: tiada tindakan kewangan berganda
  select user_id into uid from seller_profiles where id = s.seller_id;

  update payment_submissions set status = p_decision where id = s.id;
  insert into payment_verifications(submission_id, decision, notes, verified_by) values (s.id, p_decision, p_notes, auth.uid());
  insert into payment_audit_logs(submission_id, action, actor_id, details) values (s.id, p_decision::text, auth.uid(), jsonb_build_object('notes', p_notes));

  if p_decision = 'approved' then
    insert into seller_financial_ledger(seller_id, entry_type, ref_id, description, credit, created_by)
      values (s.seller_id, case when s.membership_invoice_id is not null then 'membership_payment' else 'commission_payment' end::ledger_entry_type,
              s.id, 'Bayaran disahkan: ' || s.reference, s.amount, auth.uid());
    if s.membership_invoice_id is not null then
      select * into mi from membership_invoices where id = s.membership_invoice_id for update;
      select * into m from seller_memberships where seller_id = s.seller_id for update;
      -- Pembaharuan dalam tempoh aktif/tangguh disambung dari tarikh tamat lama; selainnya bermula hari ini
      if mi.kind = 'renewal' and m.expiry_date is not null and current_date < m.expiry_date + seroma_grace_days() then
        new_start := m.expiry_date;
      else
        new_start := current_date;
      end if;
      new_end := (new_start + make_interval(months => seroma_membership_months()))::date;
      update membership_invoices set status = 'paid', paid_at = now() where id = mi.id;
      insert into seller_memberships(seller_id, start_date, expiry_date) values (s.seller_id, new_start, new_end)
        on conflict (seller_id) do update set start_date = excluded.start_date, expiry_date = excluded.expiry_date, updated_at = now();
      insert into membership_history(seller_id, invoice_id, event, period_start, period_end)
        values (s.seller_id, mi.id, case mi.kind when 'first_registration' then 'activated' else 'renewed' end, new_start, new_end);
      perform refresh_seller_status(s.seller_id);
      perform notify(uid, 'payment_approved', 'Bayaran disahkan — keahlian aktif', 'Payment verified — membership active',
        'Keahlian anda sah sehingga ' || to_char(new_end,'DD/MM/YYYY') || '.', 'Your membership is valid until ' || to_char(new_end,'DD/MM/YYYY') || '.', '/seller', true);
    else
      update commission_invoices set status = 'paid', paid_at = now() where id = s.commission_invoice_id;
      insert into commission_payments(invoice_id, submission_id, amount) values (s.commission_invoice_id, s.id, s.amount);
      perform notify(uid, 'payment_approved', 'Bayaran komisen disahkan', 'Commission payment verified', null, null, '/seller/billing', true);
    end if;
  else
    if s.membership_invoice_id is not null then
      update membership_invoices set status = 'awaiting_payment' where id = s.membership_invoice_id and status = 'payment_review';
      perform refresh_seller_status(s.seller_id);
    else
      update commission_invoices set status = case when due_date < current_date then 'overdue' else 'awaiting_payment' end::commission_invoice_status
        where id = s.commission_invoice_id and status = 'payment_review';
    end if;
    perform notify(uid, 'payment_rejected',
      case p_decision when 'rejected' then 'Bayaran ditolak' else 'Maklumat tambahan diperlukan untuk bayaran' end,
      case p_decision when 'rejected' then 'Payment rejected' else 'More information needed for your payment' end,
      p_notes, p_notes, '/seller/billing', true);
  end if;
  perform write_audit('payment.' || p_decision::text, 'payment_submissions', s.id, jsonb_build_object('amount', s.amount, 'notes', p_notes));
end $$;

-- ---------- Pengesahan penjual (8.2) ----------
create or replace function public.admin_set_seller_verification(p_seller uuid, p_status seller_verification_status, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid; begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  update seller_profiles set verification_status = p_status where id = p_seller returning user_id into uid;
  if uid is null then raise exception 'NOT_FOUND'; end if;
  insert into seller_verification_records(seller_id, status, notes, reviewed_by) values (p_seller, p_status, p_notes, auth.uid());
  perform refresh_seller_status(p_seller);
  perform notify(uid, 'seller_verification', 'Status pengesahan penjual dikemas kini', 'Seller verification status updated',
    p_status::text || coalesce(': ' || p_notes, ''), p_status::text || coalesce(': ' || p_notes, ''), '/seller', true);
  perform write_audit('seller.verification', 'seller_profiles', p_seller, jsonb_build_object('status', p_status, 'notes', p_notes));
end $$;

-- ---------- Moderasi produk ----------
create or replace function public.admin_moderate_product(p_product uuid, p_status product_status, p_reason text default null, p_editor_pick boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid; pname text; begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  update products set status = p_status, rejection_reason = case when p_status = 'rejected' then p_reason end,
      editor_pick = coalesce(p_editor_pick, editor_pick),
      published_at = case when p_status = 'published' then coalesce(published_at, now()) else published_at end
    where id = p_product returning name into pname;
  if pname is null then raise exception 'NOT_FOUND'; end if;
  select sp.user_id into uid from products p join seller_profiles sp on sp.id = p.seller_id where p.id = p_product;
  perform notify(uid, 'product_status', 'Status produk: ' || pname, 'Product status: ' || pname, p_status::text || coalesce(' — ' || p_reason,''),
    p_status::text || coalesce(' — ' || p_reason,''), '/seller/products', false);
  perform write_audit('product.moderate', 'products', p_product, jsonb_build_object('status', p_status, 'reason', p_reason, 'editor_pick', p_editor_pick));
end $$;

-- ---------- Pengisytiharan jualan (9.1, 9.2) ----------
create or replace function public.submit_sales_report(p_period_start date, p_period_end date, p_channel text,
  p_items jsonb, p_evidence_path text default null, p_confirm boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare sid uuid := my_seller_id(); rid uuid; it jsonb; total int := 0; dup boolean := false;
begin
  if sid is null then raise exception 'NOT_SELLER'; end if;
  if not p_confirm then raise exception 'DECLARATION_REQUIRED'; end if;
  if p_period_start is null or p_period_end is null or p_period_end < p_period_start or p_period_end > current_date then raise exception 'INVALID_PERIOD'; end if;
  if coalesce(trim(p_channel),'') = '' then raise exception 'CHANNEL_REQUIRED'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'ITEMS_REQUIRED'; end if;
  if p_evidence_path is not null and split_part(p_evidence_path,'/',1) <> auth.uid()::text then raise exception 'INVALID_EVIDENCE'; end if;
  if (select status from seller_profiles where id = sid) in ('pending_registration','pending_payment','payment_review','suspended') then
    raise exception 'MEMBERSHIP_NOT_ACTIVE';
  end if;
  -- Semak tempoh laporan berganda
  if exists (select 1 from seller_sales_reports where seller_id = sid and status <> 'rejected'
             and period_start = p_period_start and period_end = p_period_end and lower(sales_channel) = lower(trim(p_channel))) then
    raise exception 'DUPLICATE_PERIOD';
  end if;

  insert into seller_sales_reports(seller_id, period_start, period_end, sales_channel, evidence_path, declaration_confirmed)
    values (sid, p_period_start, p_period_end, trim(p_channel), p_evidence_path, true) returning id into rid;
  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from products where id = (it->>'product_id')::uuid and seller_id = sid) then raise exception 'INVALID_PRODUCT'; end if;
    if coalesce((it->>'units')::int, 0) <= 0 then raise exception 'INVALID_UNITS'; end if;
    insert into seller_sales_report_items(report_id, product_id, units, sale_dates)
      values (rid, (it->>'product_id')::uuid, (it->>'units')::int, it->>'sale_dates');
    total := total + (it->>'units')::int;
    -- Kesan laporan bertindih bagi produk yang sama
    if exists (select 1 from seller_sales_report_items i join seller_sales_reports r on r.id = i.report_id
               where r.seller_id = sid and r.id <> rid and r.status <> 'rejected' and i.product_id = (it->>'product_id')::uuid
                 and daterange(r.period_start, r.period_end, '[]') && daterange(p_period_start, p_period_end, '[]')) then
      dup := true;
    end if;
  end loop;
  update seller_sales_reports set possible_duplicate = dup where id = rid;
  perform notify_admins('sales_report', 'Laporan jualan baharu untuk disemak', 'New sales report to review', total || ' unit', '/admin/sales');
  perform write_audit('sales.submit', 'seller_sales_reports', rid, jsonb_build_object('units', total, 'possible_duplicate', dup));
  return jsonb_build_object('report_id', rid, 'units', total, 'estimated_commission', total * seroma_commission_per_unit(), 'possible_duplicate', dup);
end $$;

-- Pindaan (hanya apabila admin minta pindaan) — sejarah disimpan
create or replace function public.amend_sales_report(p_report uuid, p_items jsonb, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid := my_seller_id(); r seller_sales_reports; it jsonb;
begin
  select * into r from seller_sales_reports where id = p_report and seller_id = sid for update;
  if r.id is null then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'amendment_requested' then raise exception 'NOT_AMENDABLE'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'ITEMS_REQUIRED'; end if;
  insert into seller_sales_report_amendments(report_id, snapshot, reason, created_by)
    values (r.id, jsonb_build_object('report', to_jsonb(r), 'items', (select jsonb_agg(to_jsonb(i)) from seller_sales_report_items i where i.report_id = r.id)), p_reason, auth.uid());
  delete from seller_sales_report_items where report_id = r.id;
  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from products where id = (it->>'product_id')::uuid and seller_id = sid) then raise exception 'INVALID_PRODUCT'; end if;
    if coalesce((it->>'units')::int, 0) <= 0 then raise exception 'INVALID_UNITS'; end if;
    insert into seller_sales_report_items(report_id, product_id, units, sale_dates) values (r.id, (it->>'product_id')::uuid, (it->>'units')::int, it->>'sale_dates');
  end loop;
  update seller_sales_reports set status = 'submitted' where id = r.id;
  perform write_audit('sales.amend', 'seller_sales_reports', r.id, jsonb_build_object('reason', p_reason));
end $$;

-- Semakan admin; komisen = unit diluluskan × RM1 (9.4)
create or replace function public.admin_review_sales_report(p_report uuid, p_decision sales_report_status, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r seller_sales_reports; units int; comm numeric; uid uuid;
begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  if p_decision not in ('approved','rejected','amendment_requested') then raise exception 'INVALID_DECISION'; end if;
  select * into r from seller_sales_reports where id = p_report for update;
  if r.id is null then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'submitted' then raise exception 'ALREADY_REVIEWED'; end if;
  select coalesce(sum(i.units),0) into units from seller_sales_report_items i where i.report_id = r.id;
  comm := units * seroma_commission_per_unit();
  update seller_sales_reports set status = p_decision, review_notes = p_notes, reviewed_by = auth.uid(), reviewed_at = now() where id = r.id;
  if p_decision = 'approved' then
    insert into seller_financial_ledger(seller_id, entry_type, ref_id, description, debit, created_by)
      values (r.seller_id, 'commission_accrued', r.id, units || ' unit × RM1 (' || r.period_start || ' – ' || r.period_end || ')', comm, auth.uid());
  end if;
  select user_id into uid from seller_profiles where id = r.seller_id;
  perform notify(uid, 'sales_report_status', 'Status laporan jualan: ' || p_decision::text, 'Sales report status: ' || p_decision::text,
    coalesce(p_notes,''), coalesce(p_notes,''), '/seller/sales', true);
  perform write_audit('sales.' || p_decision::text, 'seller_sales_reports', r.id, jsonb_build_object('units', units, 'commission', comm, 'notes', p_notes));
  return jsonb_build_object('units', units, 'commission', case when p_decision = 'approved' then comm else 0 end);
end $$;

-- Jana invois komisen bagi laporan diluluskan yang belum diinvois (19.3)
-- Kekerapan kutipan BELUM diputuskan pemilik → dikawal oleh tetapan 'commission_invoice_frequency' (lalai: manual)
create or replace function public.generate_commission_invoices(p_until date default current_date) returns int
language plpgsql security definer set search_path = public as $$
declare s record; inv uuid; cnt int := 0; terms int;
begin
  if auth.uid() is not null and not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  terms := coalesce((setting('commission_payment_terms_days','14'))::text::int, 14);
  for s in select r.seller_id, min(r.period_start) ps, max(r.period_end) pe
           from seller_sales_reports r
           where r.status = 'approved' and r.period_end <= p_until
             and not exists (select 1 from commission_invoice_items ci where ci.report_id = r.id)
           group by r.seller_id loop
    insert into commission_invoices(invoice_no, seller_id, period_start, period_end, total, due_date)
      values ('SRM-C' || to_char(now(),'YYMM') || '-' || lpad(nextval('commission_invoice_seq')::text,5,'0'), s.seller_id, s.ps, s.pe, 0, current_date + terms)
      returning id into inv;
    insert into commission_invoice_items(invoice_id, report_id, units, amount)
      select inv, r.id, sum(i.units), sum(i.units) * seroma_commission_per_unit()
      from seller_sales_reports r join seller_sales_report_items i on i.report_id = r.id
      where r.seller_id = s.seller_id and r.status = 'approved' and r.period_end <= p_until
        and not exists (select 1 from commission_invoice_items ci where ci.report_id = r.id)
      group by r.id;
    update commission_invoices set total = (select coalesce(sum(amount),0) from commission_invoice_items where invoice_id = inv) where id = inv;
    perform notify((select user_id from seller_profiles where id = s.seller_id), 'commission_invoice', 'Invois komisen baharu', 'New commission invoice',
      null, null, '/seller/billing', true);
    cnt := cnt + 1;
  end loop;
  perform write_audit('commission.generate_invoices', 'commission_invoices', null, jsonb_build_object('count', cnt, 'until', p_until));
  return cnt;
end $$;

-- ---------- Kegemaran (7.10) ----------
create or replace function public.toggle_favourite(p_product uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if exists (select 1 from product_favourites where user_id = auth.uid() and product_id = p_product) then
    delete from product_favourites where user_id = auth.uid() and product_id = p_product; return false;
  end if;
  if not product_is_public(p_product) then raise exception 'NOT_FOUND'; end if;
  insert into product_favourites(user_id, product_id) values (auth.uid(), p_product) on conflict do nothing;
  return true;
end $$;

-- ---------- Ulasan: maklum balas penjual ----------
create or replace function public.respond_to_review(p_review uuid, p_response text) returns void
language plpgsql security definer set search_path = public as $$
declare rv product_reviews; begin
  select * into rv from product_reviews where id = p_review;
  if rv.id is null or not owns_product(rv.product_id) then raise exception 'NOT_ALLOWED'; end if;
  update product_reviews set seller_response = left(trim(p_response), 2000), seller_responded_at = now() where id = p_review;
  perform notify(rv.user_id, 'review_activity', 'Penjual membalas ulasan anda', 'The seller replied to your review', null, null, null, false);
end $$;

-- Laporan kandungan → masuk barisan moderasi
create or replace function public.flag_reported_content() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'product_review_reports' then
    update product_reviews set status = 'reported' where id = new.review_id and status = 'published';
  elsif new.post_id is not null and new.comment_id is null then
    update forum_posts set status = 'reported' where id = new.post_id and status = 'published';
  elsif new.comment_id is not null then
    update forum_comments set status = 'reported' where id = new.comment_id and status = 'published';
  end if;
  return new;
end $$;
create trigger trg_review_report after insert on product_review_reports for each row execute function flag_reported_content();
create trigger trg_forum_report after insert on forum_reports for each row execute function flag_reported_content();

-- ---------- Had kadar & anti-spam (11, 12, 24) ----------
create or replace function public.rate_limit_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; lim int; win interval; who uuid;
begin
  if tg_table_name = 'forum_posts' then
    who := new.author_id; lim := 5; win := interval '10 minutes';
    select count(*) into n from forum_posts where author_id = who and created_at > now() - win;
  elsif tg_table_name = 'forum_comments' then
    who := new.author_id; lim := 20; win := interval '10 minutes';
    select count(*) into n from forum_comments where author_id = who and created_at > now() - win;
  elsif tg_table_name = 'product_reviews' then
    who := new.user_id; lim := 10; win := interval '1 day';
    select count(*) into n from product_reviews where user_id = who and created_at > now() - win;
  end if;
  if n >= lim then raise exception 'RATE_LIMITED'; end if;
  -- Penapis pautan spam ringkas
  if tg_table_name in ('forum_posts','forum_comments') and (select count(*) from regexp_matches(new.body, 'https?://', 'g')) > 3 then
    new.status := 'pending';
  end if;
  return new;
end $$;
create trigger trg_rl_posts before insert on forum_posts for each row execute function rate_limit_guard();
create trigger trg_rl_comments before insert on forum_comments for each row execute function rate_limit_guard();
create trigger trg_rl_reviews before insert on product_reviews for each row execute function rate_limit_guard();

-- Notifikasi balasan forum kepada penulis & pengikut
create or replace function public.notify_forum_reply() returns trigger
language plpgsql security definer set search_path = public as $$
declare p forum_posts; f record; begin
  select * into p from forum_posts where id = new.post_id;
  for f in select distinct uid from (select p.author_id as uid union select user_id from forum_follows where post_id = p.id) x where uid <> new.author_id loop
    perform notify(f.uid, 'forum_reply', 'Balasan baharu: ' || left(p.title,60), 'New reply: ' || left(p.title,60), left(new.body,140), left(new.body,140), '/forum/' || p.id, false);
  end loop;
  return new;
end $$;
create trigger trg_forum_reply after insert on forum_comments for each row execute function notify_forum_reply();

-- ---------- Pusat Sokongan (14) ----------
create or replace function public.create_support_ticket(p_category ticket_category, p_subject text, p_body text, p_is_complaint boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare tid uuid; tno text; begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if (select count(*) from support_tickets where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 5 then raise exception 'RATE_LIMITED'; end if;
  if length(coalesce(trim(p_body),'')) < 4 then raise exception 'BODY_REQUIRED'; end if;
  tno := 'SRM-T' || to_char(now(),'YYMM') || '-' || lpad(nextval('support_ticket_seq')::text,5,'0');
  insert into support_tickets(ticket_no, user_id, category, subject, is_complaint) values (tno, auth.uid(), p_category, trim(p_subject), p_is_complaint) returning id into tid;
  insert into support_messages(ticket_id, author_id, body) values (tid, auth.uid(), trim(p_body));
  insert into support_messages(ticket_id, is_system, body) values (tid, true,
    'Terima kasih. Tiket ' || tno || ' telah diterima dan akan dibalas oleh pasukan SEROMA. / Thank you. Ticket ' || tno || ' has been received.');
  perform notify(auth.uid(), 'support_ticket', 'Tiket ' || tno || ' diterima', 'Ticket ' || tno || ' received', null, null, '/support/' || tid, true);
  perform notify_admins('support_ticket', 'Tiket sokongan baharu ' || tno, 'New support ticket ' || tno, trim(p_subject), '/admin/support');
  return jsonb_build_object('id', tid, 'ticket_no', tno);
end $$;

create or replace function public.reply_support_ticket(p_ticket uuid, p_body text, p_status ticket_status default null, p_resolution text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t support_tickets; staff boolean := is_admin(); begin
  select * into t from support_tickets where id = p_ticket for update;
  if t.id is null or (t.user_id <> auth.uid() and not staff) then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(trim(p_body),'') <> '' then
    insert into support_messages(ticket_id, author_id, is_staff, body) values (t.id, auth.uid(), staff, trim(p_body));
  end if;
  if staff then
    update support_tickets set status = coalesce(p_status, case when t.status = 'open' then 'waiting_for_user'::ticket_status else t.status end),
      resolution_notes = coalesce(p_resolution, resolution_notes) where id = t.id;
    perform notify(t.user_id, 'support_ticket', 'Kemas kini tiket ' || t.ticket_no, 'Ticket update ' || t.ticket_no, left(p_body,140), left(p_body,140), '/support/' || t.id, true);
    perform write_audit('support.update', 'support_tickets', t.id, jsonb_build_object('status', p_status));
  else
    if t.status in ('resolved','closed') then raise exception 'TICKET_CLOSED'; end if;
    update support_tickets set status = 'open' where id = t.id and status = 'waiting_for_user';
  end if;
end $$;

-- ---------- Polisi: penerimaan semula ----------
create or replace function public.accept_policy_version(p_version uuid) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid := my_seller_id(); begin
  if sid is null then raise exception 'NOT_SELLER'; end if;
  insert into seller_policy_acceptances(seller_id, policy_version_id) values (sid, p_version) on conflict do nothing;
end $$;

-- ---------- Pengurusan pengguna (admin) ----------
create or replace function public.admin_set_role(p_user uuid, p_role app_role, p_grant boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  if p_user = auth.uid() and p_role = 'admin' and not p_grant then raise exception 'CANNOT_REMOVE_OWN_ADMIN'; end if;
  if p_grant then insert into user_roles(user_id, role) values (p_user, p_role) on conflict do nothing;
  else delete from user_roles where user_id = p_user and role = p_role; end if;
  perform write_audit(case when p_grant then 'role.grant' else 'role.revoke' end, 'user_roles', p_user, jsonb_build_object('role', p_role));
end $$;

-- ---------- Analitik (17): rekod acara tanpa IP mentah ----------
create or replace function public.track_event(p_kind text, p_visitor text, p_path text default null, p_product uuid default null,
  p_store uuid default null, p_device text default null, p_referrer_host text default null) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid; begin
  if p_visitor is null or length(p_visitor) < 8 or length(p_visitor) > 64 then return; end if;
  insert into website_visits(visitor_id) values (p_visitor) on conflict do nothing;
  update visitor_sessions set last_seen_at = now() where id = (select id from visitor_sessions where visitor_id = p_visitor and last_seen_at > now() - interval '30 minutes' order by last_seen_at desc limit 1)
    returning id into sid;
  if sid is null then
    insert into visitor_sessions(visitor_id, device, referrer_host) values (p_visitor, left(p_device,20), left(p_referrer_host,120));
  end if;
  if p_kind = 'page_view' and p_path is not null then
    insert into page_views(visitor_id, path) values (p_visitor, left(p_path,300));
  elsif p_kind = 'product_view' and p_product is not null then
    -- kurangkan acara berganda: satu paparan setiap pelawat/produk setiap 30 minit
    if not exists (select 1 from product_views where product_id = p_product and visitor_id = p_visitor and created_at > now() - interval '30 minutes') then
      insert into product_views(product_id, visitor_id) values (p_product, p_visitor);
    end if;
  elsif p_kind = 'store_view' and p_store is not null then
    if not exists (select 1 from store_views where store_id = p_store and visitor_id = p_visitor and created_at > now() - interval '30 minutes') then
      insert into store_views(store_id, visitor_id) values (p_store, p_visitor);
    end if;
  elsif p_kind in ('whatsapp','external') and p_product is not null then
    insert into referral_clicks(product_id, seller_id, kind, visitor_id)
      select p.id, p.seller_id, p_kind, p_visitor from products p where p.id = p_product;
  end if;
end $$;
grant execute on function public.track_event(text,text,text,uuid,uuid,text,text) to anon, authenticated;

-- ---------- Papan pemuka penjual (8.5, 17.3) — data sendiri sahaja ----------
create or replace function public.seller_dashboard(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := my_seller_id(); since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365))); res jsonb;
begin
  if sid is null then raise exception 'NOT_SELLER'; end if;
  select jsonb_build_object(
    'store_visitors', (select count(*) from store_views v join seller_stores s on s.id = v.store_id where s.seller_id = sid and v.created_at >= since),
    'unique_visitors_est', (select count(distinct visitor_id) from (
        select v.visitor_id from store_views v join seller_stores s on s.id = v.store_id where s.seller_id = sid and v.created_at >= since
        union select pv.visitor_id from product_views pv join products p on p.id = pv.product_id where p.seller_id = sid and pv.created_at >= since) x),
    'product_views', (select count(*) from product_views pv join products p on p.id = pv.product_id where p.seller_id = sid and pv.created_at >= since),
    'whatsapp_clicks', (select count(*) from referral_clicks where seller_id = sid and kind = 'whatsapp' and created_at >= since),
    'external_clicks', (select count(*) from referral_clicks where seller_id = sid and kind = 'external' and created_at >= since),
    'declared_units', (select coalesce(sum(i.units),0) from seller_sales_report_items i join seller_sales_reports r on r.id = i.report_id where r.seller_id = sid),
    'approved_units', (select coalesce(sum(i.units),0) from seller_sales_report_items i join seller_sales_reports r on r.id = i.report_id where r.seller_id = sid and r.status = 'approved'),
    'commission_accrued', (select coalesce(sum(debit),0) from seller_financial_ledger where seller_id = sid and entry_type = 'commission_accrued'),
    'commission_outstanding', (select coalesce(sum(debit),0) from seller_financial_ledger where seller_id = sid and entry_type = 'commission_accrued')
                             - (select coalesce(sum(credit),0) from seller_financial_ledger where seller_id = sid and entry_type = 'commission_payment'),
    'top_viewed', (select coalesce(jsonb_agg(x),'[]') from (select p.name, count(*) n from product_views pv join products p on p.id = pv.product_id
                    where p.seller_id = sid and pv.created_at >= since group by p.name order by n desc limit 5) x),
    'top_favourited', (select coalesce(jsonb_agg(x),'[]') from (select p.name, count(*) n from product_favourites f join products p on p.id = f.product_id
                    where p.seller_id = sid group by p.name order by n desc limit 5) x),
    'best_selling', (select coalesce(jsonb_agg(x),'[]') from (select p.name, sum(i.units) n from seller_sales_report_items i join seller_sales_reports r on r.id = i.report_id
                    join products p on p.id = i.product_id where r.seller_id = sid and r.status = 'approved' group by p.name order by n desc limit 5) x)
  ) into res;
  return res;
end $$;

-- ---------- Papan pemuka Super Admin (18.1) ----------
create or replace function public.admin_overview(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365))); begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  return jsonb_build_object(
    'sellers_total', (select count(*) from seller_profiles where deleted_at is null),
    'sellers_active', (select count(*) from seller_profiles where status in ('active','grace_period')),
    'sellers_pending', (select count(*) from seller_profiles where status in ('pending_registration','pending_payment','payment_review')),
    'sellers_expired', (select count(*) from seller_profiles where status = 'expired'),
    'sellers_verified', (select count(*) from seller_profiles where verification_status = 'verified'),
    'products_total', (select count(*) from products where deleted_at is null),
    'products_published', (select count(*) from products where status = 'published' and deleted_at is null),
    'products_pending', (select count(*) from products where status = 'pending_review'),
    'products_rejected', (select count(*) from products where status = 'rejected'),
    'first_registrations', (select count(*) from membership_invoices where kind = 'first_registration' and status = 'paid'),
    'renewals', (select count(*) from membership_invoices where kind = 'renewal' and status = 'paid'),
    'membership_revenue', (select coalesce(sum(credit),0) from seller_financial_ledger where entry_type = 'membership_payment'),
    'commission_accrued', (select coalesce(sum(debit),0) from seller_financial_ledger where entry_type = 'commission_accrued'),
    'commission_paid', (select coalesce(sum(credit),0) from seller_financial_ledger where entry_type = 'commission_payment'),
    'pending_payments', (select count(*) from payment_submissions where status = 'pending'),
    'declared_units', (select coalesce(sum(i.units),0) from seller_sales_report_items i),
    'approved_units', (select coalesce(sum(i.units),0) from seller_sales_report_items i join seller_sales_reports r on r.id = i.report_id where r.status = 'approved'),
    'pending_sales_reports', (select count(*) from seller_sales_reports where status = 'submitted'),
    'visitors', (select count(*) from visitor_sessions where started_at >= since),
    'unique_visitors_est', (select count(distinct visitor_id) from visitor_sessions where started_at >= since),
    'page_views', (select count(*) from page_views where created_at >= since),
    'visitors_today', (select count(distinct visitor_id) from website_visits where day = current_date),
    'live_visitors_est', (select count(distinct visitor_id) from visitor_sessions where last_seen_at > now() - interval '5 minutes'),
    'open_tickets', (select count(*) from support_tickets where status in ('open','in_progress','escalated')),
    'open_exceptions', (select count(*) from automation_exceptions where resolved_at is null),
    'failed_emails', (select count(*) from notification_delivery_logs where status = 'failed'),
    'top_pages', (select coalesce(jsonb_agg(x),'[]') from (select path, count(*) n from page_views where created_at >= since group by path order by n desc limit 8) x),
    'devices', (select coalesce(jsonb_agg(x),'[]') from (select coalesce(device,'?') device, count(*) n from visitor_sessions where started_at >= since group by 1 order by n desc) x),
    'sources', (select coalesce(jsonb_agg(x),'[]') from (select coalesce(referrer_host,'(direct)') source, count(*) n from visitor_sessions where started_at >= since group by 1 order by n desc limit 8) x),
    'daily', (select coalesce(jsonb_agg(x order by d),'[]') from (select started_at::date d, count(distinct visitor_id) n from visitor_sessions where started_at >= since group by 1) x)
  );
end $$;

-- Hadkan fungsi dalaman daripada dipanggil terus oleh klien
revoke execute on function public.notify(uuid,text,text,text,text,text,text,boolean) from public, anon, authenticated;
revoke execute on function public.notify_admins(text,text,text,text,text) from public, anon, authenticated;
revoke execute on function public.write_audit(text,text,uuid,jsonb) from public, anon, authenticated;
revoke execute on function public.refresh_seller_status(uuid) from public, anon, authenticated;
