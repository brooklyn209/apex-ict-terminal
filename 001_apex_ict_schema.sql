-- ============================================================================
-- APEX ICT Terminal — Supabase PostgreSQL Schema, RLS Policies & Private Storage
-- Run once in your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. TRADES TABLE
create table if not exists public.trades (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date text not null,
  time text not null default '',
  pair text not null,
  side text not null check (side in ('Long', 'Short')),
  strategy text not null check (strategy in ('ICT', 'SMC', 'CRT', 'JeaFx Hybrid')),
  killzone text not null check (killzone in ('London', 'NY AM', 'NY PM', 'Asian')),
  entry double precision not null default 0,
  sl double precision not null default 0,
  tp double precision not null default 0,
  exit double precision not null default 0,
  lots double precision not null default 0,
  risk double precision not null default 0,
  pnl double precision not null default 0,
  r double precision not null default 0,
  conf integer not null default 80 check (conf >= 0 and conf <= 100),
  emotion text not null default 'Calm',
  grade text not null default 'A' check (grade in ('A+', 'A', 'B', 'C')),
  thesis text not null default '',
  lesson text not null default '',
  notes text not null default '',
  img_before text not null default '',
  img_after text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_trades_user_date on public.trades (user_id, date desc);

alter table public.trades enable row level security;

drop policy if exists "trades_select_own" on public.trades;
create policy "trades_select_own" on public.trades
  for select using (auth.uid() = user_id);

drop policy if exists "trades_insert_own" on public.trades;
create policy "trades_insert_own" on public.trades
  for insert with check (auth.uid() = user_id);

drop policy if exists "trades_update_own" on public.trades;
create policy "trades_update_own" on public.trades
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "trades_delete_own" on public.trades;
create policy "trades_delete_own" on public.trades
  for delete using (auth.uid() = user_id);

-- 2. CHECKLIST ITEMS TABLE
create table if not exists public.checklist_items (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  cat text not null check (cat in ('HTF Bias', 'Liquidity', 'Entry Trigger', 'Risk & Timing')),
  text text not null,
  weight integer not null default 10 check (weight >= 1 and weight <= 100),
  checked boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.checklist_items enable row level security;

drop policy if exists "checklist_all_own" on public.checklist_items;
create policy "checklist_all_own" on public.checklist_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. STUDY NOTES TABLE
create table if not exists public.study_notes (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  tag text not null check (tag in ('ICT', 'SMC', 'CRT', 'Psychology')),
  date text not null,
  body text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.study_notes enable row level security;

drop policy if exists "study_notes_all_own" on public.study_notes;
create policy "study_notes_all_own" on public.study_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 4. MT5 SYMBOL MAPPINGS TABLE
create table if not exists public.symbol_mappings (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  tv text not null,
  mt5 text not null,
  sort_order integer not null default 0
);

create index if not exists idx_symbol_mappings_user on public.symbol_mappings (user_id, sort_order);

alter table public.symbol_mappings enable row level security;

drop policy if exists "symbol_mappings_all_own" on public.symbol_mappings;
create policy "symbol_mappings_all_own" on public.symbol_mappings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 5. WORKSPACE STATE TABLE (11-Month Roadmap, Daily Routine, Streak, Flashcards Mastery, Coach History)
create table if not exists public.workspace_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  roadmap jsonb not null default '[]'::jsonb,
  daily_routine jsonb not null default '{}'::jsonb,
  streak jsonb not null default '{"count":1,"lastDate":""}'::jsonb,
  mastered_ids jsonb not null default '[]'::jsonb,
  coach_messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.workspace_state enable row level security;

drop policy if exists "workspace_state_all_own" on public.workspace_state;
create policy "workspace_state_all_own" on public.workspace_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 6. PRICE ALERTS TABLE (Ready for Phase 5)
create table if not exists public.price_alerts (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null,
  condition text not null check (condition in ('above', 'below')),
  target_price double precision not null,
  note text not null default '',
  active boolean not null default true,
  triggered_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.price_alerts enable row level security;

drop policy if exists "price_alerts_all_own" on public.price_alerts;
create policy "price_alerts_all_own" on public.price_alerts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 7. MT5 DEMO WEBHOOK SIGNAL LOGS (Ready for Phase 5 — Demo Logging Only)
create table if not exists public.mt5_webhook_signals (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  alert_id text unique,
  symbol text not null,
  mt5_symbol text not null,
  action text not null check (action in ('buy', 'sell')),
  lot_size double precision,
  sl double precision,
  tp double precision,
  strategy text not null default '',
  execution_mode text not null default 'demo_log_only' check (execution_mode = 'demo_log_only'),
  verified boolean not null default true,
  raw_payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

alter table public.mt5_webhook_signals enable row level security;

drop policy if exists "mt5_signals_select_own" on public.mt5_webhook_signals;
create policy "mt5_signals_select_own" on public.mt5_webhook_signals
  for select using (auth.uid() = user_id);

-- 8. PRIVATE TRADE SCREENSHOTS STORAGE BUCKET
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trade-screenshots',
  'trade-screenshots',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

drop policy if exists "screenshots_select_own" on storage.objects;
create policy "screenshots_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'trade-screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "screenshots_insert_own" on storage.objects;
create policy "screenshots_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'trade-screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "screenshots_delete_own" on storage.objects;
create policy "screenshots_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'trade-screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
