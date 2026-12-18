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
