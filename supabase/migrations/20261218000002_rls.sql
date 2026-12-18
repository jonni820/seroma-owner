-- =====================================================================
-- SEROMA — RBAC & Row Level Security (Master Plan 5.2, seksyen 4 & 24)
-- Prinsip: pelanggan hanya nampak data sendiri; penjual hanya data kedai
-- sendiri; Super Admin perlu peranan 'admin' DAN sesi 2FA (aal2).
-- Jadual kewangan TIDAK boleh ditulis terus oleh klien — hanya melalui
-- fungsi SECURITY DEFINER dalam migrasi 0003.
-- =====================================================================

-- ---------- Fungsi pembantu ----------
create or replace function public.has_role(r app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles where user_id = auth.uid() and role = r)
$$;

-- Admin mesti lulus 2FA (Authenticator Assurance Level 2)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin') and coalesce(auth.jwt()->>'aal','aal1') = 'aal2'
$$;

create or replace function public.my_seller_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from seller_profiles where user_id = auth.uid() and deleted_at is null
$$;

-- Penjual yang produknya boleh dipaparkan kepada awam
create or replace function public.seller_is_listable(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from seller_profiles s where s.id = sid and s.deleted_at is null
     and s.status in ('active','grace_period')
     and s.verification_status not in ('rejected','suspended'))
$$;

create or replace function public.owns_product(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from products p where p.id = pid and p.seller_id = my_seller_id())
$$;

create or replace function public.product_is_public(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from products p where p.id = pid and p.status = 'published'
     and p.deleted_at is null and seller_is_listable(p.seller_id))
$$;

-- Supabase memberi akses jadual kepada anon/authenticated secara lalai; RLS yang menapis.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Aktifkan RLS pada SEMUA jadual
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------- Jadual baca-awam (taksonomi, tetapan) + admin urus ----------
do $$ declare t text; begin
  foreach t in array array['categories','fragrance_families','fragrance_notes','recommended_usage_categories',
      'forum_categories','product_discovery_rankings','homepage_section_settings','platform_policies',
      'policy_versions','platform_settings'] loop
    execute format('create policy public_read on public.%I for select using (true)', t);
    execute format('create policy admin_write on public.%I for all using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- ---------- Jadual admin sahaja (baca) ----------
do $$ declare t text; begin
  foreach t in array array['audit_logs','automation_jobs','automation_job_runs','automation_exceptions',
      'scheduled_tasks','notification_delivery_logs','visitor_sessions','website_visits','page_views',
      'product_views','store_views','referral_clicks','analytics_daily_summary','payment_audit_logs',
      'campaign_analytics'] loop
    execute format('create policy admin_read on public.%I for select using (is_admin())', t);
  end loop;
end $$;
create policy admin_manage on automation_jobs for update using (is_admin()) with check (is_admin());
create policy admin_resolve on automation_exceptions for update using (is_admin()) with check (is_admin());

-- ---------- profiles ----------
create policy own_read on profiles for select using (id = auth.uid() or is_admin());
create policy own_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke update on profiles from authenticated, anon;
grant update (full_name, phone, locale, avatar_url) on profiles to authenticated;

-- Nama paparan awam (forum, ulasan) tanpa data peribadi lain
create or replace view public.public_profiles as
  select id, coalesce(nullif(split_part(full_name,' ',1),''),'Ahli SEROMA') as display_name, avatar_url
  from profiles where deleted_at is null;
grant select on public.public_profiles to anon, authenticated;

-- ---------- user_roles ----------
create policy own_read on user_roles for select using (user_id = auth.uid() or is_admin());
revoke insert, update, delete on user_roles from authenticated, anon;

-- ---------- notifications ----------
create policy own_read on notifications for select using (user_id = auth.uid());
create policy own_mark_read on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on notifications from authenticated, anon;
grant update (read_at) on notifications to authenticated;

create policy own_all on notification_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Seller ----------
create policy own_or_admin_read on seller_profiles for select using (user_id = auth.uid() or is_admin());
create policy own_update on seller_profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on seller_profiles from authenticated, anon;
grant update (phone, email, business_address, state, city, district, brand_story_ms, brand_story_en, social_links)
  on seller_profiles to authenticated;

create policy public_read on seller_stores for select using (seller_is_listable(seller_id) or seller_id = my_seller_id() or is_admin());
create policy own_update on seller_stores for update using (seller_id = my_seller_id()) with check (seller_id = my_seller_id());
revoke insert, delete, update on seller_stores from authenticated, anon;
grant update (store_name, logo_path, banner_path, brand_color) on seller_stores to authenticated;

-- Maklumat kedai awam: hanya negeri/bandar/daerah, TIADA alamat peribadi (6.7)
create or replace view public.public_stores as
  select st.id, st.seller_id, st.store_name, st.slug, st.logo_path, st.banner_path, st.brand_color,
         sp.state, sp.city, sp.district, sp.brand_story_ms, sp.brand_story_en, sp.social_links,
         (sp.verification_status = 'verified') as is_verified, sp.created_at as joined_at
  from seller_stores st join seller_profiles sp on sp.id = st.seller_id
  where seller_is_listable(sp.id);
grant select on public.public_stores to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['seller_memberships','seller_verification_records','membership_invoices',
      'membership_history','membership_reminders','payment_submissions','commission_invoices',
      'seller_financial_ledger','seller_sales_reports','seller_policy_acceptances'] loop
    execute format('create policy own_or_admin_read on public.%I for select using (seller_id = my_seller_id() or is_admin())', t);
    execute format('revoke insert, update, delete on public.%I from authenticated, anon', t);
  end loop;
end $$;

create policy own_or_admin_read on payment_receipts for select using (is_admin() or exists
  (select 1 from payment_submissions s where s.id = submission_id and s.seller_id = my_seller_id()));
create policy own_or_admin_read on payment_verifications for select using (is_admin() or exists
  (select 1 from payment_submissions s where s.id = submission_id and s.seller_id = my_seller_id()));
create policy own_or_admin_read on commission_invoice_items for select using (is_admin() or exists
  (select 1 from commission_invoices i where i.id = invoice_id and i.seller_id = my_seller_id()));
create policy own_or_admin_read on commission_payments for select using (is_admin() or exists
  (select 1 from commission_invoices i where i.id = invoice_id and i.seller_id = my_seller_id()));
create policy own_or_admin_read on seller_sales_report_items for select using (is_admin() or exists
  (select 1 from seller_sales_reports r where r.id = report_id and r.seller_id = my_seller_id()));
create policy own_or_admin_read on seller_sales_report_amendments for select using (is_admin() or exists
  (select 1 from seller_sales_reports r where r.id = report_id and r.seller_id = my_seller_id()));
do $$ declare t text; begin
  foreach t in array array['payment_receipts','payment_verifications','commission_invoice_items','commission_payments',
     'seller_sales_report_items','seller_sales_report_amendments','payment_audit_logs'] loop
    execute format('revoke insert, update, delete on public.%I from authenticated, anon', t);
  end loop;
end $$;

-- ---------- Payment methods (bank-agnostic) ----------
create policy read_active on payment_methods for select using (is_active or is_admin());
create policy admin_write on payment_methods for all using (is_admin()) with check (is_admin());

-- ---------- Products ----------
create policy public_read on brands for select using (true);
create policy seller_write on brands for insert with check (seller_id = my_seller_id());
create policy seller_update on brands for update using (seller_id = my_seller_id()) with check (seller_id = my_seller_id());
create policy admin_write on brands for all using (is_admin()) with check (is_admin());

create policy visible_read on products for select using (
  (status = 'published' and deleted_at is null and seller_is_listable(seller_id))
  or seller_id = my_seller_id() or is_admin());
create policy seller_insert on products for insert with check (seller_id = my_seller_id());
create policy seller_update on products for update using (seller_id = my_seller_id()) with check (seller_id = my_seller_id());
create policy admin_update on products for update using (is_admin()) with check (is_admin());

-- Pengawal produk: penjual tidak boleh terbitkan sendiri / set Editor's Pick
create or replace function public.products_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() null = proses dalaman (service role / cron / seed)
  if is_admin() or auth.uid() is null then
    if new.status = 'published' and new.published_at is null then new.published_at = now(); end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft','pending_review') then new.status = 'pending_review'; end if;
    new.editor_pick = false; new.published_at = null; new.rejection_reason = null;
    return new;
  end if;
  new.seller_id = old.seller_id;
  new.editor_pick = old.editor_pick;
  new.published_at = old.published_at;
  new.rejection_reason = old.rejection_reason;
  if new.status not in ('draft','pending_review','archived') then
    -- penjual cuba set 'published'/'rejected' sendiri
    if not (new.status = old.status and old.status = 'published') then new.status = 'pending_review'; end if;
  end if;
  -- perubahan kandungan pada produk yang diterbitkan perlu disemak semula
  if old.status = 'published' and new.status = 'published' and
     (new.name, new.description_ms, new.description_en, new.family_id, new.concentration, new.whatsapp_url, new.external_url)
       is distinct from
     (old.name, old.description_ms, old.description_en, old.family_id, old.concentration, old.whatsapp_url, old.external_url) then
    new.status = 'pending_review';
  end if;
  return new;
end $$;
create trigger trg_products_guard before insert or update on products for each row execute function products_guard();

do $$ declare t text; begin
  foreach t in array array['product_images','product_variants','product_fragrance_notes','product_usage_categories','product_performance_attributes'] loop
    execute format('create policy visible_read on public.%I for select using (product_is_public(product_id) or owns_product(product_id) or is_admin())', t);
    execute format('create policy owner_write on public.%I for insert with check (owns_product(product_id))', t);
    execute format('create policy owner_update on public.%I for update using (owns_product(product_id)) with check (owns_product(product_id))', t);
    execute format('create policy owner_delete on public.%I for delete using (owns_product(product_id))', t);
  end loop;
end $$;

-- ---------- Forum ----------
create policy visible_read on forum_posts for select using (status in ('published','reported') or author_id = auth.uid() or is_admin());
create policy own_insert on forum_posts for insert with check (author_id = auth.uid() and status = 'published');
create policy own_update on forum_posts for update using (author_id = auth.uid()) with check (author_id = auth.uid() and status in ('published','pending'));
create policy admin_all on forum_posts for all using (is_admin()) with check (is_admin());
revoke update on forum_posts from authenticated;
grant update (title, body, image_path, linked_product_id, linked_store_id, status) on forum_posts to authenticated;

create policy visible_read on forum_comments for select using (status in ('published','reported') or author_id = auth.uid() or is_admin());
create policy own_insert on forum_comments for insert with check (author_id = auth.uid() and status = 'published');
create policy own_update on forum_comments for update using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy admin_all on forum_comments for all using (is_admin()) with check (is_admin());
revoke update on forum_comments from authenticated;
grant update (body) on forum_comments to authenticated;

create policy read_all on forum_likes for select using (true);
create policy own_write on forum_likes for insert with check (user_id = auth.uid());
create policy own_delete on forum_likes for delete using (user_id = auth.uid());
create policy own_read on forum_follows for select using (user_id = auth.uid());
create policy own_write on forum_follows for insert with check (user_id = auth.uid());
create policy own_delete on forum_follows for delete using (user_id = auth.uid());
create policy own_insert on forum_reports for insert with check (reporter_id = auth.uid());
create policy admin_all on forum_reports for all using (is_admin()) with check (is_admin());

-- ---------- Reviews ----------
create policy visible_read on product_reviews for select using (
  (status in ('published','reported') and product_is_public(product_id)) or user_id = auth.uid() or is_admin()
  or owns_product(product_id));
create policy own_insert on product_reviews for insert with check (user_id = auth.uid() and status = 'published'
  and product_is_public(product_id) and not owns_product(product_id));
create policy own_update on product_reviews for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy admin_all on product_reviews for all using (is_admin()) with check (is_admin());
revoke update on product_reviews from authenticated;
grant update (rating, body, experience, image_path) on product_reviews to authenticated;
create policy own_insert on product_review_reports for insert with check (reporter_id = auth.uid());
create policy admin_all on product_review_reports for all using (is_admin()) with check (is_admin());

-- ---------- Favourites ----------
create policy own_read on product_favourites for select using (user_id = auth.uid());
create policy own_insert on product_favourites for insert with check (user_id = auth.uid() and product_is_public(product_id));
create policy own_delete on product_favourites for delete using (user_id = auth.uid());

-- ---------- Announcements ----------
create or replace function public.announcement_visible(a announcements) returns boolean
language sql stable security definer set search_path = public as $$
  select a.deleted_at is null and a.status = 'published'
    and (a.publish_at is null or a.publish_at <= now())
    and (a.expires_at is null or a.expires_at > now())
    and case a.audience
      when 'public' then true
      when 'all_users' then auth.uid() is not null
      when 'sellers' then has_role('seller')
      when 'customers' then has_role('customer')
      when 'selected' then exists (select 1 from announcement_targets t where t.announcement_id = a.id and t.user_id = auth.uid())
    end
$$;
create policy visible_read on announcements for select using (announcement_visible(announcements) or is_admin());
create policy admin_all on announcements for all using (is_admin()) with check (is_admin());
create policy visible_read on announcement_translations for select using (
  exists (select 1 from announcements a where a.id = announcement_id));
create policy admin_all on announcement_translations for all using (is_admin()) with check (is_admin());
create policy visible_read on announcement_attachments for select using (
  exists (select 1 from announcements a where a.id = announcement_id));
create policy admin_all on announcement_attachments for all using (is_admin()) with check (is_admin());
create policy admin_all on announcement_targets for all using (is_admin()) with check (is_admin());
create policy own_read on announcement_reads for select using (user_id = auth.uid() or is_admin());
create policy own_insert on announcement_reads for insert with check (user_id = auth.uid());

-- ---------- Support ----------
create policy own_or_admin_read on support_tickets for select using (user_id = auth.uid() or is_admin());
create policy admin_update on support_tickets for update using (is_admin()) with check (is_admin());
revoke insert, delete on support_tickets from authenticated, anon;  -- dicipta melalui create_support_ticket()
create policy visible_read on support_messages for select using (is_admin() or exists
  (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid()));
revoke insert, update, delete on support_messages from authenticated, anon;  -- melalui reply_support_ticket()
create policy visible_read on support_attachments for select using (is_admin() or exists
  (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid()));
create policy own_insert on support_attachments for insert with check (uploaded_by = auth.uid() and exists
  (select 1 from support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or is_admin())));

-- ---------- Marketing ----------
create policy public_read on marketing_campaigns for select using ((is_active and now() between starts_at and ends_at) or is_admin());
create policy admin_all on marketing_campaigns for all using (is_admin()) with check (is_admin());
create policy public_read on campaign_products for select using (true);
create policy admin_all on campaign_products for all using (is_admin()) with check (is_admin());

-- ---------- Statistik produk awam ----------
-- Jualan HANYA daripada laporan yang diluluskan. Views/clicks/favourites diasingkan (3.5, 6.8).
create or replace view public.product_public_stats as
  select p.id as product_id,
    coalesce((select sum(i.units) from seller_sales_report_items i join seller_sales_reports r on r.id = i.report_id
              where i.product_id = p.id and r.status = 'approved'),0)::int as verified_units,
    (select count(*) from product_favourites f where f.product_id = p.id)::int as favourite_count,
    (select count(*) from product_views v where v.product_id = p.id)::int as view_count,
    (select round(avg(rating)::numeric,1) from product_reviews rv where rv.product_id = p.id and rv.status in ('published','reported')) as avg_rating,
    (select count(*) from product_reviews rv where rv.product_id = p.id and rv.status in ('published','reported'))::int as review_count
  from products p
  where p.status = 'published' and p.deleted_at is null and seller_is_listable(p.seller_id);
grant select on public.product_public_stats to anon, authenticated;
