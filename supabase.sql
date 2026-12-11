-- Run this SQL in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.santa_rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  creator_name text not null,
  budget text not null default 'до 2000 ₽',
  event_date date,
  started boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.santa_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.santa_rooms(id) on delete cascade,
  name text not null,
  token text unique not null,
  is_creator boolean not null default false,
  assigned_member_id uuid references public.santa_members(id),
  created_at timestamptz not null default now(),
  unique(room_id, name)
);
create index if not exists santa_members_room_id_idx on public.santa_members(room_id);
-- The backend uses the Supabase service-role key. Never expose it in browser/client code.
-- Disable public table access with RLS; backend's service-role key bypasses RLS.
alter table public.santa_rooms enable row level security;
alter table public.santa_members enable row level security;
