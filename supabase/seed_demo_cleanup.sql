-- Padam SEMUA data demo (akaun demo-*@seroma-demo.invalid dan data berkaitan).
-- Jalankan di Supabase > SQL Editor sebelum pelancaran sebenar.
begin;
delete from product_discovery_rankings where product_id::text like 'd0000004-%';
delete from product_favourites where product_id::text like 'd0000004-%';
delete from product_reviews where product_id::text like 'd0000004-%';
delete from forum_posts where id::text like 'd0000006-%';
delete from announcements where id::text like 'd0000007-%';
delete from seller_financial_ledger where seller_id::text like 'd0000002-%';
delete from seller_sales_reports where seller_id::text like 'd0000002-%';
delete from products where seller_id::text like 'd0000002-%';
delete from membership_invoices where seller_id::text like 'd0000002-%';
delete from seller_profiles where id::text like 'd0000002-%';
delete from auth.users where email like 'demo-%@seroma-demo.invalid';
commit;
