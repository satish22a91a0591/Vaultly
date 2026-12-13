-- Vaultly ledger, profiles, and chat migration
-- Run this ONCE in your Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to run more than once.

alter table public.expenses
  add column if not exists type text not null default 'debit';

alter table public.expenses
  alter column category drop not null;

alter table public.expenses
  add column if not exists person text;

alter table public.expenses
  add column if not exists method text;

alter table public.expenses
  add column if not exists image_path text;

alter table public.expenses
  add column if not exists transfer_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'expenses_type_check'
  ) then
    alter table public.expenses
      add constraint expenses_type_check check (type in ('credit','debit','charge'));
  end if;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  vault_code text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists vault_code text;
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'username'
  ) then
    alter table public.profiles alter column username drop not null;
  end if;
end $$;

insert into public.profiles (id, vault_code, display_name)
select
  u.id,
  coalesce(
    nullif(u.raw_user_meta_data->>'vault_code', ''),
    'VLT-' || upper(substr(replace(u.id::text, '-', ''), 1, 4) || '-' || substr(replace(u.id::text, '-', ''), 5, 4))
  ),
  coalesce(
    nullif(u.raw_user_meta_data->>'display_name', ''),
    nullif(split_part(u.email, '@', 1), ''),
    'Vaultly User'
  )
from auth.users u
on conflict (id) do update
  set vault_code = coalesce(nullif(public.profiles.vault_code, ''), excluded.vault_code),
      display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name);

create unique index if not exists profiles_vault_code_unique_idx
  on public.profiles (vault_code)
  where vault_code is not null;

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_code text not null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  recipient_code text not null,
  body text not null check (char_length(body) > 0 and char_length(body) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_participants_idx
  on public.chat_messages (sender_id, recipient_id, created_at);

alter table public.profiles enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "authenticated users lookup profiles" on public.profiles;
drop policy if exists "users insert own profile" on public.profiles;
drop policy if exists "users update own profile" on public.profiles;

create policy "authenticated users lookup profiles" on public.profiles for select to authenticated using (true);
create policy "users insert own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "users update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "users read own chat messages" on public.chat_messages;
drop policy if exists "users send own chat messages" on public.chat_messages;

create policy "users read own chat messages" on public.chat_messages
  for select to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);

create policy "users send own chat messages" on public.chat_messages
  for insert to authenticated
  with check ((select auth.uid()) = sender_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

drop policy if exists "users read shared chat documents" on storage.objects;

create policy "users read shared chat documents"
on storage.objects for select to authenticated
using (
  bucket_id='documents'
  and (storage.foldername(name))[2]='shared'
  and (storage.foldername(name))[3]=(select auth.uid()::text)
);
