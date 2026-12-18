-- Padam SATU kedai ujian dan semua datanya (produk, laporan jualan, invois, bayaran).
-- Tukar nama kedai di baris bawah jika perlu. Akaun pengguna & peranan admin TIDAK dipadam.
do $$
declare sid uuid; nama text := 'Kedai Ujian';
begin
  select seller_id into sid from seller_stores where store_name = nama;
  if sid is null then raise exception 'Kedai "%" tidak dijumpai', nama; end if;
  delete from commission_payments where invoice_id in (select id from commission_invoices where seller_id = sid)
     or submission_id in (select id from payment_submissions where seller_id = sid);
  delete from commission_invoice_items where invoice_id in (select id from commission_invoices where seller_id = sid);
  delete from payment_submissions where seller_id = sid;
  delete from commission_invoices where seller_id = sid;
  delete from membership_history where seller_id = sid;
  delete from seller_financial_ledger where seller_id = sid;
  delete from seller_sales_reports where seller_id = sid;
  delete from products where seller_id = sid;
  delete from membership_invoices where seller_id = sid;
  delete from seller_profiles where id = sid;
  delete from user_roles ur where ur.role = 'seller'
    and not exists (select 1 from seller_profiles sp where sp.user_id = ur.user_id);
  raise notice 'Kedai "%" dipadam', nama;
end $$;
