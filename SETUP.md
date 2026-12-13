# Vaultly Setup Guide

## 1. Create the Supabase backend
Create a Supabase project, then open its SQL Editor and run `supabase/schema.sql` (or `supabase/migration-ledger.sql` if upgrading an older `expenses` table).

This creates:
- `expenses` and `documents` tables with Row Level Security (RLS)
- a private `documents` Storage bucket
- per-user storage object policies (`auth.uid()` folder prefix)

## 2. Configure environment variables
Set the browser-safe Supabase environment variables in `.env` or your hosting provider's environment settings:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Use only the browser-safe publishable/anon key. Never put a Supabase `service_role` or secret key in client configuration.

If these variables are omitted, Vaultly runs in **Interactive Demo Mode** locally in your browser.

## 3. Auth
Enable Email/Password authentication in Supabase Auth.

## 4. Document encryption
Documents and ledger receipt images are encrypted in the browser with AES-256-GCM (`VLY1` format) before upload.
- New vaults wrap a randomly generated 256-bit master vault key with a key derived from the user's password via PBKDF2-SHA-256 (600,000 iterations), and remain backward-compatible with legacy password-derived `VLY1` files.
- Files are downloaded as encrypted blobs and decrypted in memory to temporary local `blob:` URLs for preview or download (no signed URLs are exposed).
- Because the key stays strictly in memory, refreshing the page prompts once to unlock your document vault when you open or upload an encrypted file.
- If a user resets a forgotten password without having unlocked/re-wrapped their vault key first, previously encrypted files cannot be decrypted.
