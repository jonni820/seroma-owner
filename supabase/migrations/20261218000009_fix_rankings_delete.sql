-- Betulkan ranking: Supabase menolak DELETE tanpa WHERE apabila dipanggil melalui API.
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
