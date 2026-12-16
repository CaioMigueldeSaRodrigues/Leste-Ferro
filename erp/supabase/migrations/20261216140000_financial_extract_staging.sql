begin;
-- Immutable import staging, not the general ledger, nor an inventory or fiscal posting.
create table public.financial_extract_snapshots (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 deleted_at timestamptz,
 source_name text not null check(length(source_name) between 1 and 200),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 row_count integer not null check(row_count between 1 and 30000),
 dataset jsonb not null check(jsonb_typeof(dataset)='object' and dataset->>'version'='1'
   and jsonb_typeof(dataset->'rows')='array' and jsonb_array_length(dataset->'rows')=row_count
   and octet_length(dataset::text)<=16000000),
 unique(tenant_id,sha256)
);
comment on table public.financial_extract_snapshots is 'Immutable read-only historical financial staging. No accounting, receivable, purchase, stock or OS posting is generated.';
create index financial_extract_tenant_created_idx on public.financial_extract_snapshots(tenant_id,created_at desc) where deleted_at is null;
alter table public.financial_extract_snapshots enable row level security;
revoke all on public.financial_extract_snapshots from public,anon,authenticated;
grant select,insert on public.financial_extract_snapshots to authenticated;
create policy financial_extract_read on public.financial_extract_snapshots for select to authenticated using (
 deleted_at is null and exists(select 1 from public.memberships m where m.tenant_id=financial_extract_snapshots.tenant_id
 and m.user_id=auth.uid() and m.revoked_at is null and m.role::text in ('admin','diretor'))
);
create policy financial_extract_insert on public.financial_extract_snapshots for insert to authenticated with check (
 created_by=auth.uid() and deleted_at is null and exists(select 1 from public.memberships m where m.tenant_id=financial_extract_snapshots.tenant_id
 and m.user_id=auth.uid() and m.revoked_at is null and m.role::text in ('admin','diretor'))
);
commit;
