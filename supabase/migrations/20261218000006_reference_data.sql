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
