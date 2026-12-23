-- ============================================================================
-- 7TeenPOS V2 — Supabase Free-Tier Real-Time Sync Schema
-- Run this entire script ONCE in: Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Store Settings (single row per branch; default = 'default')
create table if not exists public.pos_settings (
  id text primary key default 'default',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Menu Catalog
create table if not exists public.pos_menu (
  id text primary key,
  code text not null default '',
  category_id text not null default 'coffee',
  station text not null default 'bar',
  price numeric(10,2) not null default 0,
  image text not null default '',
  name jsonb not null default '{}'::jsonb,
  modifier_groups jsonb not null default '[]'::jsonb,
  recipe jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3. Dining Tables
create table if not exists public.pos_tables (
  id text primary key,
  code text unique not null,
  zone text not null default 'Indoor',
  seats integer not null default 4,
  status text not null default 'available',
  active_order_id text,
  updated_at timestamptz not null default now()
);

-- 4. Raw Ingredients Inventory
create table if not exists public.pos_ingredients (
  id text primary key,
  name jsonb not null default '{}'::jsonb,
  unit text not null default 'g',
  stock numeric(12,2) not null default 0,
  reorder_at numeric(12,2) not null default 0,
  unit_cost numeric(12,4) not null default 0,
  supplier_id text not null default '',
  updated_at timestamptz not null default now()
);

-- 5. Orders (POS & Customer QR Self-Order)
create table if not exists public.pos_orders (
  id text primary key,
  order_no text not null,
  source text not null default 'pos',
  order_type text not null default 'dineIn',
  table_code text,
  cashier_name text not null default '',
  status text not null default 'open',
  kitchen_status text not null default 'pending',
  payment_status text not null default 'unpaid',
  payment_method text,
  tendered_usd numeric(10,2) not null default 0,
  tendered_khr numeric(14,2) not null default 0,
  change_usd numeric(10,2) not null default 0,
  created_at bigint not null,
  paid_at bigint,
  discount_usd numeric(10,2) not null default 0,
  subtotal numeric(10,2) not null default 0,
  tax numeric(10,2) not null default 0,
  service_charge numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pos_orders_created_at on public.pos_orders (created_at desc);
create index if not exists idx_pos_orders_kitchen_status on public.pos_orders (kitchen_status);

-- 6. Stock Movement Logs
create table if not exists public.pos_stock_logs (
  id text primary key,
  ts bigint not null,
  ingredient_id text not null,
  delta numeric(12,2) not null default 0,
  reason text not null default '',
  by_name text not null default 'System'
);

create index if not exists idx_pos_stock_logs_ts on public.pos_stock_logs (ts desc);

-- ============================================================================
-- Enable Row Level Security (Starter Single-Shop Open Policies)
-- Note: For multi-branch or strict staff auth, tighten these policies with
-- Supabase Auth roles before scaling beyond a single café.
-- ============================================================================
alter table public.pos_settings enable row level security;
alter table public.pos_menu enable row level security;
alter table public.pos_tables enable row level security;
alter table public.pos_ingredients enable row level security;
alter table public.pos_orders enable row level security;
alter table public.pos_stock_logs enable row level security;

grant usage on schema public to anon, authenticated;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'pos_settings',
    'pos_menu',
    'pos_tables',
    'pos_ingredients',
    'pos_orders',
    'pos_stock_logs'
  ] loop
    execute format('grant select, insert, update, delete on table public.%I to anon, authenticated', tbl);
    execute format('drop policy if exists "7teenpos_anon_all" on public.%I', tbl);
    execute format('create policy "7teenpos_anon_all" on public.%I for all to anon, authenticated using (true) with check (true)', tbl);
  end loop;
end $$;

-- ============================================================================
-- Enable Supabase Realtime WebSocket Broadcasts
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'pos_settings',
    'pos_menu',
    'pos_tables',
    'pos_ingredients',
    'pos_orders',
    'pos_stock_logs'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

-- ============================================================================
-- Optional: Public Storage Bucket for Custom Menu Photos (1 GB Free Tier)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('menu-photos', 'menu-photos', true)
on conflict (id) do nothing;

drop policy if exists "7teenpos_photos_read" on storage.objects;
create policy "7teenpos_photos_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'menu-photos');

drop policy if exists "7teenpos_photos_write" on storage.objects;
create policy "7teenpos_photos_write"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'menu-photos');

drop policy if exists "7teenpos_photos_update" on storage.objects;
create policy "7teenpos_photos_update"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'menu-photos');
