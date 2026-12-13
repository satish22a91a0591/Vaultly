# Vaultly real-app setup

## 1. Create the backend
Create a Supabase project, then open its SQL Editor.

## 2. Run the database setup
Paste everything from `supabase.sql` into the SQL Editor and run it.

This creates:
- `expenses`
- `documents`
- Row Level Security policies
- a private `documents` Storage bucket
- per-user file access policies

## 3. Connect the website
Open `index.html` and replace:

YOUR_SUPABASE_URL
YOUR_SUPABASE_PUBLISHABLE_KEY

with your project's URL and publishable key.

Use the browser-safe publishable key only. Never put a Supabase service-role key in this file.

## 4. Auth
Enable Email/Password authentication in Supabase Auth.

If email confirmation is enabled, users must confirm their email before their first login.

## 5. Run
You can deploy the static `index.html` to any static host. For local testing, a simple static HTTP server is recommended rather than opening the file directly.

## Security
The SQL uses Postgres Row Level Security so authenticated users can access only their own expense rows and document metadata. Storage is private and files are placed under a user-specific path.

The app creates short-lived signed URLs when opening documents.

Official references:
- https://supabase.com/docs/guides/auth
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/storage/security/access-control


## Document encryption

The website now encrypts documents in the browser with AES-GCM before uploading them to the private `documents` bucket. The encryption key is derived in memory from the user's login password using PBKDF2-SHA-256. The password itself is never stored by the app, and the raw encryption key is not stored in Supabase.

Important:
- Existing documents uploaded by an older version of Vaultly are still unencrypted. They must be re-uploaded after this version is deployed if they need application-level encryption.
- If a user permanently loses the password used to encrypt their documents, the encrypted documents cannot be recovered by Supabase.
- After a browser refresh, the user stays signed in. Because the encryption key is intentionally kept only in memory, they are asked for their password once to unlock the vault the next time they open a document or an attachment.
- Never put a Supabase service-role/secret key in `index.html`.
