-- Projek Supabase baharu tidak lagi memberi akses jadual secara automatik kepada service_role.
-- service_role digunakan HANYA oleh tugas pelayan (cron e-mel & automasi), tidak pernah di pelayar.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
