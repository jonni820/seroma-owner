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
