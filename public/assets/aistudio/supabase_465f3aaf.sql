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

-- Ledger upgrade for databases created with an older version of this script:
-- adds the entry type (credit / debit / charge) and relaxes the old category requirement.
alter table public.expenses add column if not exists type text not null default 'debit';
alter table public.expenses alter column category drop not null;
alter table public.expenses add column if not exists person text;
alter table public.expenses add column if not exists method text;
alter table public.expenses add column if not exists image_path text;
alter table public.expenses add column if not exists transfer_id uuid;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  path text not null unique,
  created_at timestamptz not null default now()
);

alter table public.expenses enable row level security;
alter table public.documents enable row level security;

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

create policy "users delete own documents"
on storage.objects for delete to authenticated
using (bucket_id='documents' and (storage.foldername(name))[1]=(select auth.uid()::text));
