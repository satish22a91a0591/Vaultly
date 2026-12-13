-- Vaultly database + security setup for Supabase
create extension if not exists pgcrypto;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  category text,
  type text not null default 'debit' check (type in ('credit','debit','charge')),
  person text,
  method text,
  image_path text,
  transfer_id uuid,
  expense_date date not null default current_date,
  created_at timestamptz not null default now()
);

alter table public.expenses add column if not exists type text not null default 'debit';
alter table public.expenses alter column category drop not null;
alter table public.expenses add column if not exists person text;
alter table public.expenses add column if not exists method text;
alter table public.expenses add column if not exists image_path text;
alter table public.expenses add column if not exists transfer_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'expenses_type_check'
  ) then
    alter table public.expenses
      add constraint expenses_type_check check (type in ('credit','debit','charge'));
  end if;
end $$;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  path text not null unique,
  created_at timestamptz not null default now()
);

-- Unique user Vault ID profiles for user-to-user messaging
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

-- Real-time direct messages between Vaultly users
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

alter table public.expenses enable row level security;
alter table public.documents enable row level security;
alter table public.profiles enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "users read own expenses" on public.expenses;
drop policy if exists "users insert own expenses" on public.expenses;
drop policy if exists "users update own expenses" on public.expenses;
drop policy if exists "users delete own expenses" on public.expenses;

create policy "users read own expenses" on public.expenses for select to authenticated using ((select auth.uid()) = user_id);
create policy "users insert own expenses" on public.expenses for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "users update own expenses" on public.expenses for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "users delete own expenses" on public.expenses for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "users read own documents" on public.documents;
drop policy if exists "users insert own documents" on public.documents;
drop policy if exists "users delete own documents" on public.documents;

create policy "users read own documents" on public.documents for select to authenticated using ((select auth.uid()) = user_id);
create policy "users insert own documents" on public.documents for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "users delete own documents" on public.documents for delete to authenticated using ((select auth.uid()) = user_id);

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

-- Enable Supabase Realtime for live chat delivery
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- Create a PRIVATE bucket named exactly: documents
insert into storage.buckets (id, name, public)
values ('documents','documents',false)
on conflict (id) do update set public=false;

drop policy if exists "users upload own documents" on storage.objects;
drop policy if exists "users read own documents" on storage.objects;
drop policy if exists "users delete own documents" on storage.objects;

create policy "users upload own documents"
on storage.objects for insert to authenticated
with check (bucket_id='documents' and (storage.foldername(name))[1]=(select auth.uid()::text));

create policy "users read own documents"
on storage.objects for select to authenticated
using (bucket_id='documents' and (storage.foldername(name))[1]=(select auth.uid()::text));

drop policy if exists "users read shared chat documents" on storage.objects;

create policy "users read shared chat documents"
on storage.objects for select to authenticated
using (
  bucket_id='documents'
  and (storage.foldername(name))[2]='shared'
  and (storage.foldername(name))[3]=(select auth.uid()::text)
);

create policy "users delete own documents"
on storage.objects for delete to authenticated
using (bucket_id='documents' and (storage.foldername(name))[1]=(select auth.uid()::text));
