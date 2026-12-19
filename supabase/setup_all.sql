-- SEROMA: SEMUA MIGRASI DALAM SATU FAIL. Jalankan SEKALI SAHAJA pada projek Supabase baharu.
-- Dijana oleh: npm run db:bundle

-- ===================== 20261218000001_schema.sql =====================
-- =====================================================================
-- SEROMA — Skema pangkalan data (Master Plan 5.2, seksyen 20)
-- Semua jadual guna UUID, foreign key, index, timestamp & kekangan.
-- RLS diaktifkan dalam fail migrasi seterusnya.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- ENUM ----------
create type app_role as enum ('customer','seller','admin');
create type seller_verification_status as enum ('pending_verification','verified','rejected','more_information_required','suspended');
create type seller_status as enum ('pending_registration','pending_payment','payment_review','active','grace_period','expired','suspended');
create type product_status as enum ('draft','pending_review','published','rejected','archived');
create type concentration as enum ('EDC','EDT','EDP','Extrait de Parfum');
create type gender_target as enum ('men','women','unisex');
create type note_tier as enum ('top','middle','base');
create type perf_attribute as enum ('longevity','sillage','projection');
create type perf_source as enum ('seller_estimate','manufacturer_specification','independently_verified');
create type membership_invoice_kind as enum ('first_registration','renewal');
create type membership_invoice_status as enum ('awaiting_payment','payment_review','paid','cancelled');
create type commission_invoice_status as enum ('draft','submitted','awaiting_payment','payment_review','paid','overdue','disputed','cancelled');
create type payment_method_kind as enum ('duitnow_qr','bank_qr','bank_transfer','other');
create type payment_submission_status as enum ('pending','approved','rejected','more_information_required');
create type sales_report_status as enum ('submitted','approved','rejected','amendment_requested');
create type content_status as enum ('published','pending','reported','removed');
create type announcement_status as enum ('draft','scheduled','published','expired');
create type announcement_audience as enum ('public','all_users','sellers','customers','selected');
create type ticket_status as enum ('open','in_progress','waiting_for_user','escalated','resolved','closed');
create type ticket_category as enum ('account','membership','payment','product','seller','commission','technical_issue','forum','other');
create type ledger_entry_type as enum ('membership_invoice','membership_payment','commission_accrued','commission_invoice','commission_payment','adjustment');

-- Fungsi umum updated_at
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- =====================================================================
-- 20.1 Authentication
-- =====================================================================
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  locale text not null default 'ms' check (locale in ('ms','en')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger trg_profiles_upd before update on profiles for each row execute function set_updated_at();

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
create index on user_roles(user_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title_ms text not null,
  title_en text not null,
  body_ms text,
  body_en text,
  link text,
  is_essential boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications(user_id, created_at desc);

create table notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  marketing_email boolean not null default false,
  forum_email boolean not null default true,
  review_email boolean not null default true,
  announcement_email boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Barisan e-mel (queued, retried, logged) — 13.4
create table notification_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references notifications(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  channel text not null default 'email',
  template text not null,
  to_email text,
  subject text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','skipped')),
  attempts int not null default 0,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notification_delivery_logs(status, next_attempt_at);

-- =====================================================================
-- 20.2 Seller
-- =====================================================================
create table seller_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  owner_name text not null,
  business_name text not null,
  phone text not null,
  email text not null,
  business_address text not null,          -- PERIBADI: tidak dipaparkan kepada awam
  state text not null,
  city text not null,
  district text,
  brand_story_ms text,
  brand_story_en text,
  social_links jsonb not null default '{}'::jsonb,
  business_registration_no text,
  verification_status seller_verification_status not null default 'pending_verification',
  status seller_status not null default 'pending_registration',
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on seller_profiles(status);
create index on seller_profiles(verification_status);
create trigger trg_sp_upd before update on seller_profiles for each row execute function set_updated_at();

create table seller_stores (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null unique references seller_profiles(id) on delete cascade,
  store_name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  logo_path text,
  banner_path text,
  brand_color text default '#173A30',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_ss_upd before update on seller_stores for each row execute function set_updated_at();

create table seller_memberships (
  seller_id uuid primary key references seller_profiles(id) on delete cascade,
  start_date date,
  expiry_date date,
  updated_at timestamptz not null default now()
);

create table seller_verification_records (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete cascade,
  status seller_verification_status not null,
  notes text,
  document_path text,
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index on seller_verification_records(seller_id, created_at desc);

-- =====================================================================
-- 20.3 Membership
-- =====================================================================
create sequence membership_invoice_seq;
create table membership_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  seller_id uuid not null references seller_profiles(id) on delete restrict,
  kind membership_invoice_kind not null,
  amount numeric(10,2) not null,
  status membership_invoice_status not null default 'awaiting_payment',
  due_date date not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  -- Peraturan tidak boleh diubah: RM10 pendaftaran pertama, RM20 pembaharuan
  constraint membership_fee_rule check (
    (kind = 'first_registration' and amount = 10.00) or (kind = 'renewal' and amount = 20.00))
);
create index on membership_invoices(seller_id, created_at desc);
-- Perlindungan invois berganda: hanya satu invois terbuka bagi setiap penjual
create unique index membership_one_open_invoice on membership_invoices(seller_id)
  where status in ('awaiting_payment','payment_review');
-- Hanya satu invois pendaftaran pertama bagi setiap penjual
create unique index membership_one_first_registration on membership_invoices(seller_id)
  where kind = 'first_registration' and status <> 'cancelled';

create table membership_history (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete cascade,
  invoice_id uuid references membership_invoices(id),
  event text not null,
  period_start date,
  period_end date,
  created_at timestamptz not null default now()
);
create index on membership_history(seller_id, created_at desc);

create table membership_reminders (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete cascade,
  expiry_date date not null,
  days_before int not null,
  sent_at timestamptz not null default now(),
  unique (seller_id, expiry_date, days_before)
);

-- =====================================================================
-- 20.4 Payment (bank-agnostic — tiada bank di-hardcode)
-- =====================================================================
create table payment_methods (
  id uuid primary key default gen_random_uuid(),
  kind payment_method_kind not null,
  label_ms text not null,
  label_en text not null,
  bank_name text,
  account_holder text,
  account_number text,
  qr_path text,
  instructions_ms text,
  instructions_en text,
  reference_format text default 'SEROMA-{INVOICE}',
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payment_methods_one_default on payment_methods((true)) where is_default;
create trigger trg_pm_upd before update on payment_methods for each row execute function set_updated_at();

create table commission_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  seller_id uuid not null references seller_profiles(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  total numeric(12,2) not null check (total >= 0),
  status commission_invoice_status not null default 'awaiting_payment',
  due_date date not null,
  paid_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on commission_invoices(seller_id, created_at desc);
create sequence commission_invoice_seq;
create trigger trg_ci_upd before update on commission_invoices for each row execute function set_updated_at();

create table payment_submissions (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete restrict,
  membership_invoice_id uuid references membership_invoices(id),
  commission_invoice_id uuid references commission_invoices(id),
  payment_method_id uuid not null references payment_methods(id),
  amount numeric(12,2) not null check (amount > 0),
  reference text not null,
  paid_on date not null,
  status payment_submission_status not null default 'pending',
  possible_duplicate boolean not null default false,
  created_at timestamptz not null default now(),
  constraint one_invoice_target check ((membership_invoice_id is null) <> (commission_invoice_id is null))
);
create index on payment_submissions(status, created_at);
create unique index payment_one_pending_membership on payment_submissions(membership_invoice_id) where status = 'pending';
create unique index payment_one_pending_commission on payment_submissions(commission_invoice_id) where status = 'pending';

create table payment_receipts (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references payment_submissions(id) on delete cascade,
  file_path text not null,
  created_at timestamptz not null default now()
);

create table payment_verifications (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references payment_submissions(id) on delete cascade,
  decision payment_submission_status not null,
  notes text,
  verified_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table payment_audit_logs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid references payment_submissions(id) on delete set null,
  action text not null,
  actor_id uuid references auth.users(id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- 20.5 / 20.6 Product & Fragrance
-- =====================================================================
create table categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ms text not null,
  name_en text not null,
  sort int not null default 0
);

create table brands (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete cascade,
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table fragrance_families (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null,
  name_ms text not null,
  sort int not null default 0,
  is_active boolean not null default true
);

create table fragrance_notes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tier note_tier not null,
  sort int not null default 0,
  is_active boolean not null default true,
  unique (name, tier)
);

create table recommended_usage_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null,
  name_ms text not null,
  sort int not null default 0
);

create table products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete restrict,
  brand_id uuid references brands(id),
  category_id uuid references categories(id),
  family_id uuid references fragrance_families(id),
  name text not null check (length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description_ms text,
  description_en text,
  price numeric(10,2) not null check (price >= 0),
  size_ml int not null check (size_ml > 0),
  gender gender_target not null default 'unisex',
  concentration concentration not null,
  characteristics text[] not null default '{}',
  in_stock boolean not null default true,
  whatsapp_url text check (whatsapp_url is null or whatsapp_url ~ '^https://(wa\.me|api\.whatsapp\.com)/'),
  external_url text check (external_url is null or external_url ~ '^https://'),
  status product_status not null default 'draft',
  rejection_reason text,
  editor_pick boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on products(status, published_at desc);
create index on products(seller_id);
create index on products(family_id);
create index products_name_search on products using gin (to_tsvector('simple', name || ' ' || coalesce(description_ms,'') || ' ' || coalesce(description_en,'')));
create trigger trg_products_upd before update on products for each row execute function set_updated_at();

create table product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  path text not null,
  sort int not null default 0
);
create index on product_images(product_id, sort);

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  size_ml int not null check (size_ml > 0),
  price numeric(10,2) not null check (price >= 0),
  unique (product_id, size_ml)
);

create table product_fragrance_notes (
  product_id uuid not null references products(id) on delete cascade,
  note_id uuid not null references fragrance_notes(id) on delete restrict,
  primary key (product_id, note_id)
);
create index on product_fragrance_notes(note_id);

create table product_usage_categories (
  product_id uuid not null references products(id) on delete cascade,
  usage_id uuid not null references recommended_usage_categories(id) on delete restrict,
  primary key (product_id, usage_id)
);

create table product_performance_attributes (
  product_id uuid not null references products(id) on delete cascade,
  attribute perf_attribute not null,
  value text not null,
  source perf_source not null default 'seller_estimate',  -- label sumber wajib (6.6)
  primary key (product_id, attribute)
);

-- =====================================================================
-- 20.7 Sales & Commission
-- =====================================================================
create table seller_sales_reports (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  sales_channel text not null,
  evidence_path text,
  declaration_confirmed boolean not null check (declaration_confirmed),
  status sales_report_status not null default 'submitted',
  possible_duplicate boolean not null default false,
  review_notes text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start)
);
create index on seller_sales_reports(seller_id, period_start);
create index on seller_sales_reports(status);
create trigger trg_ssr_upd before update on seller_sales_reports for each row execute function set_updated_at();

create table seller_sales_report_items (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references seller_sales_reports(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  units int not null check (units > 0 and units <= 100000),
  sale_dates text,
  unique (report_id, product_id)
);
create index on seller_sales_report_items(product_id);

create table seller_sales_report_amendments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references seller_sales_reports(id) on delete cascade,
  snapshot jsonb not null,
  reason text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table commission_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references commission_invoices(id) on delete cascade,
  report_id uuid not null unique references seller_sales_reports(id),  -- satu laporan hanya diinvois sekali
  units int not null check (units >= 0),
  amount numeric(12,2) not null check (amount >= 0)
);

create table commission_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references commission_invoices(id),
  submission_id uuid not null unique references payment_submissions(id),
  amount numeric(12,2) not null,
  paid_at timestamptz not null default now()
);

-- Lejar kewangan: satu rekod bagi setiap fakta kewangan (idempotent)
create table seller_financial_ledger (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references seller_profiles(id) on delete restrict,
  entry_type ledger_entry_type not null,
  ref_id uuid not null,
  description text,
  debit numeric(12,2) not null default 0 check (debit >= 0),   -- jumlah dihutang penjual kepada SEROMA
  credit numeric(12,2) not null default 0 check (credit >= 0), -- bayaran diterima
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (entry_type, ref_id)
);
create index on seller_financial_ledger(seller_id, created_at);

-- =====================================================================
-- 20.8 Forum & Reviews
-- =====================================================================
create table forum_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ms text not null,
  name_en text not null,
  sort int not null default 0
);

create table forum_posts (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references forum_categories(id),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 4 and 160),
  body text not null check (length(body) between 4 and 10000),
  image_path text,
  linked_product_id uuid references products(id) on delete set null,
  linked_store_id uuid references seller_stores(id) on delete set null,
  status content_status not null default 'published',
  view_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on forum_posts(status, created_at desc);
create index forum_posts_search on forum_posts using gin (to_tsvector('simple', title || ' ' || body));
create trigger trg_fp_upd before update on forum_posts for each row execute function set_updated_at();

create table forum_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references forum_posts(id) on delete cascade,
  parent_id uuid references forum_comments(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(body) between 1 and 5000),
  status content_status not null default 'published',
  created_at timestamptz not null default now()
);
create index on forum_comments(post_id, created_at);

create table forum_likes (
  post_id uuid not null references forum_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table forum_follows (
  post_id uuid not null references forum_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table forum_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references forum_posts(id) on delete cascade,
  comment_id uuid references forum_comments(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (post_id is not null or comment_id is not null)
);

create table product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  body text not null check (length(body) between 4 and 3000),
  experience text,
  image_path text,
  seller_response text,
  seller_responded_at timestamptz,
  status content_status not null default 'published',
  created_at timestamptz not null default now(),
  unique (product_id, user_id)   -- halang ulasan berganda
);
create index on product_reviews(product_id, status);

create table product_review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references product_reviews(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (review_id, reporter_id)
);

-- =====================================================================
-- 20.9 Favourites & Discovery
-- =====================================================================
create table product_favourites (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)   -- unique constraint (7.10)
);
create index on product_favourites(product_id);

create table product_discovery_rankings (
  section text not null,
  product_id uuid not null references products(id) on delete cascade,
  score numeric not null,
  rank int not null,
  basis text not null,
  computed_at timestamptz not null default now(),
  primary key (section, product_id)
);
create index on product_discovery_rankings(section, rank);

create table homepage_section_settings (
  key text primary key,
  enabled boolean not null default true,
  sort int not null default 0
);

-- =====================================================================
-- 20.10 Analytics (tiada IP mentah disimpan)
-- =====================================================================
create table visitor_sessions (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  device text,
  referrer_host text,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index on visitor_sessions(visitor_id, last_seen_at desc);
create index on visitor_sessions(last_seen_at);

create table website_visits (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  day date not null default current_date,
  unique (visitor_id, day)
);

create table page_views (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  path text not null,
  created_at timestamptz not null default now()
);
create index on page_views(created_at);

create table product_views (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  visitor_id text not null,
  created_at timestamptz not null default now()
);
create index on product_views(product_id, created_at);

create table store_views (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references seller_stores(id) on delete cascade,
  visitor_id text not null,
  created_at timestamptz not null default now()
);
create index on store_views(store_id, created_at);

create table referral_clicks (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references products(id) on delete set null,
  seller_id uuid references seller_profiles(id) on delete set null,
  kind text not null check (kind in ('whatsapp','external')),
  visitor_id text not null,
  created_at timestamptz not null default now()
);
create index on referral_clicks(seller_id, created_at);

create table analytics_daily_summary (
  day date not null,
  metric text not null,
  entity_id uuid,
  value numeric not null
);
-- entity_id boleh null (metrik seluruh platform); index unik berasingan
create unique index analytics_daily_summary_uq on analytics_daily_summary(day, metric, coalesce(entity_id,'00000000-0000-0000-0000-000000000000'::uuid));

-- =====================================================================
-- 20.11 Announcement & Notifications
-- =====================================================================
create table announcements (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  audience announcement_audience not null default 'public',
  priority int not null default 0,
  pinned boolean not null default false,
  status announcement_status not null default 'draft',
  publish_at timestamptz,
  expires_at timestamptz,
  cta_url text,
  image_path text,
  show_homepage_banner boolean not null default false,
  impressions int not null default 0,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger trg_ann_upd before update on announcements for each row execute function set_updated_at();

create table announcement_translations (
  announcement_id uuid not null references announcements(id) on delete cascade,
  locale text not null check (locale in ('ms','en')),
  title text not null,
  body text not null,
  primary key (announcement_id, locale)
);

create table announcement_targets (
  announcement_id uuid not null references announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (announcement_id, user_id)
);

create table announcement_reads (
  announcement_id uuid not null references announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create table announcement_attachments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references announcements(id) on delete cascade,
  path text not null
);

-- =====================================================================
-- 20.12 Customer Support
-- =====================================================================
create sequence support_ticket_seq;
create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_no text unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  category ticket_category not null,
  subject text not null check (length(subject) between 4 and 200),
  is_complaint boolean not null default false,
  status ticket_status not null default 'open',
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on support_tickets(user_id, created_at desc);
create index on support_tickets(status);
create trigger trg_st_upd before update on support_tickets for each row execute function set_updated_at();

create table support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  author_id uuid references auth.users(id),
  is_staff boolean not null default false,
  is_system boolean not null default false,
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index on support_messages(ticket_id, created_at);

create table support_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  path text not null,
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- =====================================================================
-- 20.13 Policy
-- =====================================================================
create table platform_policies (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title_ms text not null,
  title_en text not null
);

create table policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references platform_policies(id) on delete cascade,
  version text not null,
  body_ms text not null,
  body_en text not null,
  publish_date date not null default current_date,
  effective_date date not null default current_date,
  requires_reacceptance boolean not null default false,
  created_at timestamptz not null default now(),
  unique (policy_id, version)
);

create table seller_policy_acceptances (
  seller_id uuid not null references seller_profiles(id) on delete cascade,
  policy_version_id uuid not null references policy_versions(id),
  accepted_at timestamptz not null default now(),
  primary key (seller_id, policy_version_id)
);

-- =====================================================================
-- 20.14 Marketing
-- =====================================================================
create table marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('featured_brand','seller_spotlight','fragrance_of_month','seasonal','brand_launch','promo_banner','homepage_featured')),
  title_ms text not null,
  title_en text not null,
  body_ms text,
  body_en text,
  slug text unique,
  store_id uuid references seller_stores(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table campaign_products (
  campaign_id uuid not null references marketing_campaigns(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  primary key (campaign_id, product_id)
);

create table campaign_analytics (
  campaign_id uuid not null references marketing_campaigns(id) on delete cascade,
  day date not null,
  impressions int not null default 0,
  clicks int not null default 0,
  primary key (campaign_id, day)
);

-- =====================================================================
-- 20.15 Administration & Automation
-- =====================================================================
create table platform_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on audit_logs(created_at desc);
create index on audit_logs(entity, entity_id);

create table automation_jobs (
  key text primary key,
  description text not null,
  schedule text not null,
  enabled boolean not null default true
);

create table automation_job_runs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null references automation_jobs(key),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','failed')),
  processed int not null default 0,
  error text
);
create index on automation_job_runs(job_key, started_at desc);

create table automation_exceptions (
  id uuid primary key default gen_random_uuid(),
  job_key text,
  entity text,
  entity_id uuid,
  error text not null,
  attempts int not null default 1,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index on automation_exceptions(resolved_at);

create table scheduled_tasks (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  run_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','done','failed','cancelled')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index on scheduled_tasks(status, run_at);


-- ===================== 20261218000002_rls.sql =====================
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


-- ===================== 20261218000003_business_logic.sql =====================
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


-- ===================== 20261218000004_automation.sql =====================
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


-- ===================== 20261218000005_storage.sql =====================
-- =====================================================================
-- SEROMA — Storan fail (Supabase Storage) & muat naik selamat (24)
-- Folder pertama setiap laluan = ID pengguna pemilik fail.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-media', 'public-media', true, 5242880, array['image/jpeg','image/png','image/webp']),   -- gambar produk, logo, banner, forum
  ('payment-qr',   'payment-qr',   true, 2097152, array['image/jpeg','image/png','image/webp']),   -- QR bayaran SEROMA (admin)
  ('receipts',     'receipts',     false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf']),  -- PERIBADI
  ('private-docs', 'private-docs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])   -- bukti jualan, lampiran sokongan
on conflict (id) do nothing;

create policy "media_public_read" on storage.objects for select using (bucket_id in ('public-media','payment-qr'));
create policy "media_own_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_own_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "qr_admin_write" on storage.objects for insert to authenticated with check (bucket_id = 'payment-qr' and public.is_admin());
create policy "qr_admin_delete" on storage.objects for delete to authenticated using (bucket_id = 'payment-qr' and public.is_admin());

create policy "private_own_write" on storage.objects for insert to authenticated
  with check (bucket_id in ('receipts','private-docs') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "private_own_or_admin_read" on storage.objects for select to authenticated
  using (bucket_id in ('receipts','private-docs') and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));


-- ===================== 20261218000006_reference_data.sql =====================
-- =====================================================================
-- SEROMA — Data rujukan (taksonomi, tetapan, kategori, polisi)
-- Diperlukan dalam produksi. Super Admin boleh urus selepas ini.
-- =====================================================================

insert into fragrance_families(slug, name_en, name_ms, sort) values
 ('fresh','Fresh','Segar',1),('citrus','Citrus','Sitrus',2),('floral','Floral','Bunga',3),('woody','Woody','Kayu',4),
 ('oriental-amber','Oriental/Amber','Oriental/Ambar',5),('gourmand','Gourmand','Gourmand',6),('aquatic','Aquatic','Akuatik',7),
 ('aromatic','Aromatic','Aromatik',8),('fruity','Fruity','Buah-buahan',9),('spicy','Spicy','Rempah',10),('musky','Musky','Kasturi',11),
 ('green','Green','Kehijauan',12),('leather','Leather','Kulit',13)
on conflict (slug) do nothing;

insert into fragrance_notes(name, tier, sort) values
 ('Bergamot','top',1),('Lemon','top',2),('Mandarin','top',3),('Grapefruit','top',4),('Mint','top',5),('Pink Pepper','top',6),
 ('Rose','middle',1),('Jasmine','middle',2),('Lavender','middle',3),('Geranium','middle',4),('Cinnamon','middle',5),('Ylang-Ylang','middle',6),
 ('Oud','base',1),('Sandalwood','base',2),('Amber','base',3),('Vanilla','base',4),('Musk','base',5),('Patchouli','base',6),('Cedarwood','base',7)
on conflict do nothing;

insert into recommended_usage_categories(slug, name_en, name_ms, sort) values
 ('daily-use','Daily Use','Kegunaan harian',1),('office','Office','Pejabat',2),('business-meeting','Business Meeting','Mesyuarat perniagaan',3),
 ('casual-wear','Casual Wear','Santai',4),('outdoor-activities','Outdoor Activities','Aktiviti luar',5),('date-night','Date Night','Malam temu janji',6),
 ('romantic-occasion','Romantic Occasion','Majlis romantik',7),('evening-wear','Evening Wear','Waktu malam',8),('special-occasion','Special Occasion','Majlis istimewa',9),
 ('wedding','Wedding','Perkahwinan',10),('party-and-events','Party and Events','Parti & acara',11),('travel','Travel','Melancong',12)
on conflict (slug) do nothing;

insert into categories(slug, name_ms, name_en, sort) values
 ('perfume','Minyak wangi','Perfume',1),('attar','Attar / minyak wangi tanpa alkohol','Attar / alcohol-free oil',2),
 ('body-mist','Body mist','Body mist',3),('home-fragrance','Wangian rumah','Home fragrance',4),('gift-set','Set hadiah','Gift set',5)
on conflict (slug) do nothing;

insert into forum_categories(slug, name_ms, name_en, sort) values
 ('perfume-talk','Bual Wangian','Perfume Talk',1),('local-discovery','Penemuan Wangian Tempatan','Local Fragrance Discovery',2),
 ('brand-introduction','Pengenalan Jenama','Brand Introduction',3),('product-reviews','Ulasan Produk','Product Reviews',4),
 ('recommendations','Cadangan Wangian','Fragrance Recommendations',5),('tips','Tip Wangian','Fragrance Tips',6),
 ('new-arrivals','Ketibaan Baharu','New Arrivals',7),('seller-promotions','Promosi Penjual','Seller Promotions',8),
 ('general','Perbincangan Umum','General Discussion',9)
on conflict (slug) do nothing;

insert into homepage_section_settings(key, enabled, sort) values
 ('hero',true,1),('search',true,2),('announcement_banner',true,3),('find_your_fragrance',true,4),('best_sellers',true,5),
 ('community_favourites',true,6),('trending',true,7),('explore_notes',true,8),('explore_occasion',true,9),('new_arrivals',true,10),
 ('hidden_gems',true,11),('local_brands',true,12),('editors_picks',true,13),('forum',true,14),('seller_spotlight',true,15),('become_seller',true,16)
on conflict (key) do nothing;

-- Tetapan boleh ubah. NOTA: yuran RM10/RM20/RM1, 12 bulan & 7 hari SENGAJA tidak diletak di sini
-- (ia peraturan tetap dalam fungsi seroma_fee() dll.) supaya tidak boleh diubah secara tidak sengaja.
insert into platform_settings(key, value, description) values
 ('trending_period_days', '7', 'Tempoh (hari) untuk Trending Now: 7 atau 30'),
 ('hidden_gems_new_seller_days', '180', 'Penjual dianggap baharu untuk Hidden Gems (hari)'),
 ('commission_invoice_frequency', '"manual"', 'manual | monthly — BELUM diputuskan pemilik (9.6)'),
 ('commission_payment_terms_days', '14', 'Tempoh bayaran invois komisen (hari)'),
 ('analytics_retention_days', '400', 'Tempoh simpanan data analitik mentah (hari)'),
 ('refund_policy_active', 'false', 'Polisi jualan dibatalkan/refund/pemulangan — perlu kelulusan pemilik sebelum diaktifkan')
on conflict (key) do nothing;

-- Polisi (draf awal — pemilik perlu semak/kemas kini kandungan sebenar)
insert into platform_policies(key, title_ms, title_en) values
 ('seller-terms','Terma & Syarat Penjual','Seller Terms & Conditions'),
 ('membership','Polisi Keahlian','Membership Policy'),
 ('commission','Polisi Komisen','Commission Policy'),
 ('listing-guidelines','Garis Panduan Penyenaraian Produk','Product Listing Guidelines'),
 ('prohibited-products','Polisi Produk Larangan','Prohibited Products Policy'),
 ('privacy','Dasar Privasi','Privacy Policy'),
 ('platform-usage','Polisi Penggunaan Platform','Platform Usage Policy'),
 ('community-guidelines','Garis Panduan Komuniti','Community Guidelines')
on conflict (key) do nothing;

insert into policy_versions(policy_id, version, body_ms, body_en)
select id, 'v1',
  case key
    when 'membership' then 'Pendaftaran tahun pertama RM10 (12 bulan). Pembaharuan RM20 setiap 12 bulan bermula tahun kedua. Tiada caj bulanan. Tempoh tangguh 7 hari. Keahlian aktif hanya selepas bayaran disahkan oleh SEROMA.'
    when 'commission' then 'Komisen RM1 bagi setiap unit jualan layak yang dilaporkan oleh penjual dan diluluskan oleh SEROMA. Paparan, klik dan kegemaran bukan jualan.'
    else '[DRAF] Kandungan polisi ini perlu disediakan oleh pemilik SEROMA sebelum pelancaran.' end,
  case key
    when 'membership' then 'First-year registration RM10 (12 months). Renewal RM20 every 12 months from year two. No monthly fees. 7-day grace period. Membership activates only after SEROMA verifies payment.'
    when 'commission' then 'Commission is RM1 per qualifying unit reported by the seller and approved by SEROMA. Views, clicks and favourites are not sales.'
    else '[DRAFT] This policy must be written by the SEROMA owner before launch.' end
from platform_policies
on conflict do nothing;

-- Kaedah bayaran PLACEHOLDER — pemilik kemas kini bank & QR sebenar selepas deployment (10.4)
insert into payment_methods(kind, label_ms, label_en, bank_name, account_holder, account_number, instructions_ms, instructions_en, is_default, is_active, sort)
values ('duitnow_qr','DuitNow QR','DuitNow QR','(belum ditetapkan)','(belum ditetapkan)','(belum ditetapkan)',
  'Imbas kod QR menggunakan aplikasi bank anda. Masukkan nombor invois sebagai rujukan.',
  'Scan the QR with your banking app. Use your invoice number as the reference.', true, true, 1);


-- ===================== 20261218000007_admin_extras.sql =====================
-- =====================================================================
-- SEROMA — Tambahan Super Admin: status invois komisen, audit automatik,
-- cuba semula e-mel, eksport kewangan.
-- =====================================================================

-- Tukar status invois komisen (Dipertikai / Dibatalkan). Pembatalan merekod pelarasan lejar sekali sahaja.
create or replace function public.admin_set_commission_invoice_status(p_invoice uuid, p_status commission_invoice_status, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare inv commission_invoices; begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  if p_status not in ('disputed','cancelled','awaiting_payment') then raise exception 'INVALID_DECISION'; end if;
  select * into inv from commission_invoices where id = p_invoice for update;
  if inv.id is null then raise exception 'NOT_FOUND'; end if;
  if inv.status = 'paid' then raise exception 'ALREADY_REVIEWED'; end if;
  update commission_invoices set status = p_status, notes = coalesce(p_notes, notes) where id = inv.id;
  if p_status = 'cancelled' then
    -- Laporan dilepaskan supaya boleh diinvois semula selepas pembetulan; komisen terakru dikekalkan
    delete from commission_invoice_items where invoice_id = inv.id;
  end if;
  perform notify((select user_id from seller_profiles where id = inv.seller_id), 'commission_invoice',
    'Status invois komisen ' || inv.invoice_no || ': ' || p_status::text, 'Commission invoice ' || inv.invoice_no || ' status: ' || p_status::text,
    p_notes, p_notes, '/seller/billing', true);
  perform write_audit('commission.invoice_status', 'commission_invoices', inv.id, jsonb_build_object('status', p_status, 'notes', p_notes));
end $$;

-- Admin boleh cuba semula e-mel gagal
create policy admin_retry on notification_delivery_logs for update using (is_admin()) with check (is_admin());

-- Ringkasan baki tertunggak bagi setiap penjual (admin)
create or replace function public.admin_outstanding_by_seller() returns table (seller_id uuid, store_name text, accrued numeric, paid numeric, outstanding numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ADMIN_2FA_REQUIRED'; end if;
  return query
    select l.seller_id, st.store_name,
      coalesce(sum(l.debit) filter (where l.entry_type = 'commission_accrued'),0),
      coalesce(sum(l.credit) filter (where l.entry_type = 'commission_payment'),0),
      coalesce(sum(l.debit) filter (where l.entry_type = 'commission_accrued'),0) - coalesce(sum(l.credit) filter (where l.entry_type = 'commission_payment'),0)
    from seller_financial_ledger l join seller_stores st on st.seller_id = l.seller_id
    group by l.seller_id, st.store_name order by 5 desc;
end $$;

-- Audit automatik bagi jadual yang diurus terus oleh admin
create or replace function public.audit_admin_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare rid uuid; begin
  begin rid := (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id'; exception when others then rid := null; end;
  insert into audit_logs(actor_id, action, entity, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, rid,
          case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end - 'account_number');
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['payment_methods','announcements','platform_settings','homepage_section_settings','fragrance_families',
     'fragrance_notes','recommended_usage_categories','marketing_campaigns','policy_versions','platform_policies','forum_categories','categories'] loop
    execute format('create trigger trg_audit_%s after insert or update or delete on public.%I for each row execute function audit_admin_change()', t, t);
  end loop;
end $$;


-- ===================== 20261218000008_service_role_grants.sql =====================
-- Projek Supabase baharu tidak lagi memberi akses jadual secara automatik kepada service_role.
-- service_role digunakan HANYA oleh tugas pelayan (cron e-mel & automasi), tidak pernah di pelayar.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;


-- ===================== 20261218000009_fix_rankings_delete.sql =====================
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


-- ===================== 20261219000010_seroma_ringkas.sql =====================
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

