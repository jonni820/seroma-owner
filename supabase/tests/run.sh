#!/usr/bin/env bash
# Uji migrasi + peraturan perniagaan pada PostgreSQL tempatan (bukan Supabase sebenar).
# Guna: PGURL=postgres://postgres@localhost:5432 bash supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
PGURL="${PGURL:-postgres://postgres@localhost:5432}"
psql "$PGURL/postgres" -qc "drop database if exists seroma_test" -c "create database seroma_test"
DB="$PGURL/seroma_test"
psql "$DB" -q -v ON_ERROR_STOP=1 -f supabase/tests/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do psql "$DB" -q -v ON_ERROR_STOP=1 -f "$f"; done
psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/01_business_rules_test.sql
