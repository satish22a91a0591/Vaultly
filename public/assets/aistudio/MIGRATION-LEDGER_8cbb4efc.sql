-- Vaultly ledger migration
-- Run this ONCE in your Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It upgrades the existing `expenses` table into a ledger:
--   - new `type` column: 'credit' (money in), 'debit' (money out), 'charge' (fees)
--   - existing rows are kept and treated as debits (they were expenses)
--   - `category` becomes optional (the ledger uses entry types instead)
-- Safe to run more than once.

alter table public.expenses
  add column if not exists type text not null default 'debit';

alter table public.expenses
  alter column category drop not null;

-- v2: party + payment method tracking
alter table public.expenses
  add column if not exists person text;

alter table public.expenses
  add column if not exists method text;

-- v3: image attachments on ledger entries (encrypted file path in private storage)
alter table public.expenses
  add column if not exists image_path text;

-- v4: transfers between two people's accounts (links the two legs of one transfer)
alter table public.expenses
  add column if not exists transfer_id uuid;
