-- =====================================================================
-- SEROMA — Enjin Automasi (Master Plan 5.2, seksyen 19)
-- Setiap kerja direkod dalam automation_job_runs; kegagalan masuk
-- automation_exceptions dan Super Admin dimaklumkan. Semua kerja idempotent.
-- =====================================================================

insert into automation_jobs(key, description, schedule) values
  ('membership_status',    'Kemas kini status Aktif / Tempoh Tangguh / Tamat Tempoh', 'harian 00:05 MYT'),
  ('membership_reminders', 'Peringatan pembaharuan 30/7/1 hari & invois pembaharuan RM20', 'harian 00:05 MYT'),
  ('announcements',        'Terbit pengumuman berjadual & tamatkan yang luput', 'setiap 15 minit'),
  ('discovery_rankings',   'Kira semula Best Sellers, Trending, Hidden Gems dll.', 'setiap jam'),
  ('commission_invoices',  'Jana invois komisen ikut polisi kutipan (lalai: manual)', 'harian 00:05 MYT'),
  ('commission_overdue',   'Tanda invois komisen lewat & hantar peringatan', 'harian 00:05 MYT'),
  ('analytics_summary',    'Ringkasan analitik harian', 'harian 00:05 MYT'),
  ('analytics_retention',  'Padam data analitik mentah melebihi tempoh simpanan', 'harian 00:05 MYT')
on conflict (key) do nothing;

-- Pembungkus: rekod larian + tangkap ralat
create or replace function public.run_job(p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rid uuid; n int := 0; enabled boolean;
begin
  if auth.uid() is not null and not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  select j.enabled into enabled from automation_jobs j where key = p_key;
  if enabled is null then raise exception 'UNKNOWN_JOB'; end if;
  if not enabled then return jsonb_build_object('job', p_key, 'skipped', true); end if;
  insert into automation_job_runs(job_key) values (p_key) returning id into rid;
  begin
    n := case p_key
      when 'membership_status' then job_membership_status()
      when 'membership_reminders' then job_membership_reminders()
      when 'announcements' then job_announcements()
      when 'discovery_rankings' then job_discovery_rankings()
      when 'commission_invoices' then job_commission_invoices()
      when 'commission_overdue' then job_commission_overdue()
      when 'analytics_summary' then job_analytics_summary()
      when 'analytics_retention' then job_analytics_retention()
    end;
    update automation_job_runs set status = 'success', processed = n, finished_at = now() where id = rid;
    return jsonb_build_object('job', p_key, 'processed', n, 'status', 'success');
  exception when others then
    update automation_job_runs set status = 'failed', error = sqlerrm, finished_at = now() where id = rid;
    insert into automation_exceptions(job_key, entity, error) values (p_key, 'job', sqlerrm);
    perform notify_admins('automation_failure', 'Automasi gagal: ' || p_key, 'Automation failed: ' || p_key, sqlerrm, '/admin/automation');
    return jsonb_build_object('job', p_key, 'status', 'failed', 'error', sqlerrm);
  end;
end $$;

-- 1) Status keahlian
create or replace function public.job_membership_status() returns int
language plpgsql security definer set search_path = public as $$
declare s record; new_s seller_status; n int := 0; begin
  for s in select sp.id, sp.user_id, sp.status from seller_profiles sp join seller_memberships m on m.seller_id = sp.id
           where m.expiry_date is not null and sp.status in ('active','grace_period','expired') loop
    new_s := compute_seller_status(s.id);
    if new_s is distinct from s.status then
      update seller_profiles set status = new_s where id = s.id;
      insert into membership_history(seller_id, event) values (s.id, 'status:' || new_s::text);
      if new_s = 'grace_period' then
        perform notify(s.user_id, 'membership_expiry', 'Keahlian tamat — tempoh tangguh 7 hari bermula', 'Membership expired — 7-day grace period started',
          'Sila bayar pembaharuan RM20 untuk mengekalkan kedai anda.', 'Please pay the RM20 renewal to keep your store listed.', '/seller/billing', true);
      elsif new_s = 'expired' then
        perform notify(s.user_id, 'membership_expiry', 'Keahlian telah tamat tempoh', 'Membership has expired',
          'Produk anda tidak lagi dipaparkan sehingga pembaharuan disahkan.', 'Your products are hidden until renewal is verified.', '/seller/billing', true);
      end if;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- 2) Peringatan pembaharuan & invois RM20 automatik
create or replace function public.job_membership_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare s record; d int; n int := 0; inv uuid; begin
  for s in select sp.id, sp.user_id, m.expiry_date from seller_profiles sp join seller_memberships m on m.seller_id = sp.id
           where m.expiry_date is not null and sp.status in ('active','grace_period')
             and m.expiry_date - current_date <= 30 loop
    begin
      inv := create_membership_invoice(s.id);  -- idempotent: pulangkan invois terbuka jika sudah ada
      foreach d in array array[30,7,1] loop
        if s.expiry_date - current_date <= d and s.expiry_date - current_date >= 0 then
          insert into membership_reminders(seller_id, expiry_date, days_before) values (s.id, s.expiry_date, d)
            on conflict do nothing;
          if found then
            perform notify(s.user_id, 'membership_renewal', 'Peringatan: keahlian tamat dalam ' || (s.expiry_date - current_date) || ' hari',
              'Reminder: membership expires in ' || (s.expiry_date - current_date) || ' days',
              'Pembaharuan RM20 untuk 12 bulan. Invois sudah tersedia.', 'Renewal is RM20 for 12 months. Your invoice is ready.', '/seller/billing', true);
            n := n + 1;
          end if;
        end if;
      end loop;
    exception when others then
      insert into automation_exceptions(job_key, entity, entity_id, error) values ('membership_reminders', 'seller_profiles', s.id, sqlerrm);
    end;
  end loop;
  return n;
end $$;

-- 3) Pengumuman berjadual
create or replace function public.job_announcements() returns int
language plpgsql security definer set search_path = public as $$
declare a int; b int; begin
  update announcements set status = 'published' where status = 'scheduled' and publish_at <= now() and deleted_at is null;
  get diagnostics a = row_count;
  update announcements set status = 'expired' where status = 'published' and expires_at is not null and expires_at <= now();
  get diagnostics b = row_count;
  return a + b;
end $$;

-- 4) Kedudukan penemuan (7.1–7.8, 7.11: setiap seksyen guna asas tersendiri, tidak dicampur)
create or replace function public.job_discovery_rankings() returns int
language plpgsql security definer set search_path = public as $$
declare days int := coalesce((setting('trending_period_days','7'))::text::int, 7);
        gem_days int := coalesce((setting('hidden_gems_new_seller_days','180'))::text::int, 180);
        n int;
begin
  delete from product_discovery_rankings where true;  -- Supabase pg_safeupdate menolak DELETE tanpa WHERE
  create temp table pub on commit drop as
    select p.* from products p where p.status = 'published' and p.deleted_at is null and seller_is_listable(p.seller_id);

  insert into product_discovery_rankings(section, product_id, score, rank, basis)
  select 'best_sellers', id, s, row_number() over (order by s desc, published_at desc), 'approved_units' from (
    select pub.id, pub.published_at, sum(i.units) s from pub
    join seller_sales_report_items i on i.product_id = pub.id
    join seller_sales_reports r on r.id = i.report_id and r.status = 'approved'
    group by pub.id, pub.published_at) x;

  insert into product_discovery_rankings(section, product_id, score, rank, basis)
  select 'community_favourites', id, s, row_number() over (order by s desc), 'unique_favourites' from (
    select pub.id, count(f.user_id) s from pub join product_favourites f on f.product_id = pub.id group by pub.id) x;

  insert into product_discovery_rankings(section, product_id, score, rank, basis)
  select 'trending', id, s, row_number() over (order by s desc), 'engagement_growth_' || days || 'd' from (
    select pub.id,
      ((select count(*) from product_views v where v.product_id = pub.id and v.created_at > now() - make_interval(days => days))
     + (select count(*) from product_favourites f where f.product_id = pub.id and f.created_at > now() - make_interval(days => days)) * 3
     + (select count(*) from referral_clicks c where c.product_id = pub.id and c.created_at > now() - make_interval(days => days)) * 2)
     - ((select count(*) from product_views v where v.product_id = pub.id and v.created_at between now() - make_interval(days => days*2) and now() - make_interval(days => days))
     + (select count(*) from product_favourites f where f.product_id = pub.id and f.created_at between now() - make_interval(days => days*2) and now() - make_interval(days => days)) * 3
     + (select count(*) from referral_clicks c where c.product_id = pub.id and c.created_at between now() - make_interval(days => days*2) and now() - make_interval(days => days)) * 2) s
    from pub) x where s > 0;

  insert into product_discovery_rankings(section, product_id, score, rank, basis)
  select 'most_viewed', id, s, row_number() over (order by s desc), 'valid_views_30d' from (
    select pub.id, count(v.id) s from pub join product_views v on v.product_id = pub.id and v.created_at > now() - interval '30 days' group by pub.id) x;

  -- Hidden Gems: jenama baharu ATAU produk kurang tontonan (dedahan adil)
  insert into product_discovery_rankings(section, product_id, score, rank, basis)
  select 'hidden_gems', id, s, row_number() over (order by s asc, random()), 'low_exposure' from (
    select pub.id, (select count(*) from product_views v where v.product_id = pub.id and v.created_at > now() - interval '30 days') s
    from pub join seller_profiles sp on sp.id = pub.seller_id
    where sp.created_at > now() - make_interval(days => gem_days)
       or (select count(*) from product_views v where v.product_id = pub.id and v.created_at > now() - interval '30 days') < 50) x;

  -- Best Value: harga seunit ml (boleh dibanding) — bukan dakwaan kualiti
  insert into product_discovery_rankings(section, product_id, score, rank, basis)
  select 'best_value', id, round(price / size_ml, 4), row_number() over (order by price / size_ml asc), 'price_per_ml' from pub where size_ml > 0;

  select count(*) into n from product_discovery_rankings;
  return n;
end $$;

-- 5) Invois komisen ikut polisi (lalai manual — pemilik belum putuskan kekerapan)
create or replace function public.job_commission_invoices() returns int
language plpgsql security definer set search_path = public as $$
declare freq text := coalesce(setting('commission_invoice_frequency','"manual"')#>>'{}','manual'); begin
  if freq = 'monthly' and extract(day from current_date) = 1 then
    return generate_commission_invoices((date_trunc('month', current_date) - interval '1 day')::date);
  end if;
  return 0;
end $$;

-- 6) Invois komisen lewat + peringatan
create or replace function public.job_commission_overdue() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; begin
  for r in update commission_invoices set status = 'overdue' where status = 'awaiting_payment' and due_date < current_date
           returning seller_id, invoice_no loop
    perform notify((select user_id from seller_profiles where id = r.seller_id), 'commission_invoice', 'Invois komisen lewat: ' || r.invoice_no,
      'Commission invoice overdue: ' || r.invoice_no, null, null, '/seller/billing', true);
    n := n + 1;
  end loop;
  return n;
end $$;

-- 7) Ringkasan analitik harian (semalam)
create or replace function public.job_analytics_summary() returns int
language plpgsql security definer set search_path = public as $$
declare d date := current_date - 1; begin
  delete from analytics_daily_summary where day = d;
  insert into analytics_daily_summary(day, metric, entity_id, value)
    select d, 'visitors', null::uuid, count(distinct visitor_id) from website_visits where day = d
    union all select d, 'page_views', null::uuid, count(*) from page_views where created_at::date = d
    union all select d, 'product_views', product_id, count(*) from product_views where created_at::date = d group by product_id
    union all select d, 'store_views', store_id, count(*) from store_views where created_at::date = d group by store_id
    union all select d, 'referral_clicks', seller_id, count(*) from referral_clicks where created_at::date = d and seller_id is not null group by seller_id;
  return (select count(*) from analytics_daily_summary where day = d);
end $$;

-- 8) Kawalan tempoh simpanan data (PDPA — data minimisation)
create or replace function public.job_analytics_retention() returns int
language plpgsql security definer set search_path = public as $$
declare keep int := coalesce((setting('analytics_retention_days','400'))::text::int, 400); a int; b int; begin
  delete from page_views where created_at < now() - make_interval(days => keep); get diagnostics a = row_count;
  delete from visitor_sessions where last_seen_at < now() - make_interval(days => keep); get diagnostics b = row_count;
  return a + b;
end $$;

create or replace function public.run_daily_automation() returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb := '[]'; k text; begin
  foreach k in array array['membership_status','membership_reminders','commission_invoices','commission_overdue','analytics_summary','analytics_retention','discovery_rankings'] loop
    out := out || jsonb_build_array(run_job(k));
  end loop;
  return out;
end $$;

do $$ declare f text; begin
  foreach f in array array['job_membership_status','job_membership_reminders','job_announcements','job_discovery_rankings',
     'job_commission_invoices','job_commission_overdue','job_analytics_summary','job_analytics_retention','run_daily_automation'] loop
    execute format('revoke execute on function public.%I() from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------- Jadual pg_cron (percuma di Supabase) ----------
-- Dipasang hanya jika sambungan pg_cron tersedia.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('seroma-daily', '5 16 * * *', 'select public.run_daily_automation()');        -- 00:05 MYT
    perform cron.schedule('seroma-announcements', '*/15 * * * *', $c$select public.run_job('announcements')$c$);
    perform cron.schedule('seroma-rankings', '15 * * * *', $c$select public.run_job('discovery_rankings')$c$);
  else
    raise notice 'pg_cron tiada — aktifkan di Supabase Dashboard > Database > Extensions, kemudian jalankan semula blok ini.';
  end if;
end $$;
