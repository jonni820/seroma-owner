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
