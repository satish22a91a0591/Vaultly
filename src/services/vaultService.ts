import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LedgerEntry, VaultDocument, VaultUser } from '../types/vaultly';
import {
  base64ToBytes,
  bytesToBase64,
  decryptBlob,
  derivePasswordKey,
  encryptBlob,
  generateSaltBase64,
  generateVaultMasterKey,
  unwrapVaultKey,
  wrapVaultKey,
} from '../utils/crypto';
import type { NewEntryPayload } from '../utils/ledger';
import { deriveDeterministicVaultCode, generateRandomVaultCode } from '../utils/vaultId';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let sbClient: SupabaseClient | null = null;
export function getSupabase(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error('Supabase environment variables are not configured.');
  }
  if (!sbClient) {
    sbClient = createClient(SUPABASE_URL, SUPABASE_KEY);
  }
  return sbClient;
}

const DEMO_STORAGE_ENTRIES = 'vaultly_demo_entries_v1';
const DEMO_STORAGE_DOCS = 'vaultly_demo_docs_v1';
const DEMO_STORAGE_BLOBS = 'vaultly_demo_blobs_v1';
const DEMO_STORAGE_META = 'vaultly_demo_meta_v1';
export const DEMO_DEFAULT_EMAIL = 'demo@vaultly.app';
export const DEMO_DEFAULT_PASS = 'demo1234';

function getSeedEntries(): LedgerEntry[] {
  const now = new Date();
  const ym = now.toISOString().slice(0, 7);
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString().slice(0, 7);
  return [
    {
      id: 'demo-1',
      user_id: 'demo-user',
      description: 'Opening balance',
      amount: 125000,
      type: 'credit',
      method: 'bank transfer',
      person: null,
      expense_date: `${prev}-05`,
      created_at: `${prev}-05T09:00:00Z`,
    },
    {
      id: 'demo-2',
      user_id: 'demo-user',
      description: 'Client retainer — Studio North',
      amount: 42000,
      type: 'credit',
      method: 'bank transfer',
      person: 'Rohan Mehta',
      expense_date: `${prev}-18`,
      created_at: `${prev}-18T11:30:00Z`,
    },
    {
      id: 'demo-3',
      user_id: 'demo-user',
      description: 'Hardware advance',
      amount: 18500,
      type: 'debit',
      method: 'cash',
      person: 'Ananya Verma',
      expense_date: `${ym}-02`,
      created_at: `${ym}-02T10:15:00Z`,
    },
    {
      id: 'demo-4',
      user_id: 'demo-user',
      description: 'Wire settlement',
      amount: 14000,
      type: 'debit',
      method: 'bank transfer',
      person: 'Vikram Patel',
      expense_date: `${ym}-05`,
      created_at: `${ym}-05T14:00:00Z`,
    },
    {
      id: 'demo-5',
      user_id: 'demo-user',
      description: 'Partial repayment',
      amount: 6000,
      type: 'credit',
      method: 'cash',
      person: 'Ananya Verma',
      expense_date: `${ym}-07`,
      created_at: `${ym}-07T16:45:00Z`,
    },
    {
      id: 'demo-6',
      user_id: 'demo-user',
      description: 'Bank processing fee',
      amount: 240,
      type: 'charge',
      method: 'bank transfer',
      person: null,
      expense_date: `${ym}-08`,
      created_at: `${ym}-08T18:00:00Z`,
    },
  ];
}

async function ensureDemoSeeded(): Promise<{
  entries: LedgerEntry[];
  docs: VaultDocument[];
  blobs: Record<string, string>;
  meta: {
    vault_salt: string;
    vault_wrapped_key: string;
    vault_code: string;
    display_name?: string;
    avatar_url?: string | null;
  };
}> {
  const metaRaw = localStorage.getItem(DEMO_STORAGE_META);
  let meta: {
    vault_salt: string;
    vault_wrapped_key: string;
    vault_code: string;
    display_name?: string;
    avatar_url?: string | null;
  };
  let masterKey: CryptoKey;

  if (!metaRaw) {
    const salt = generateSaltBase64();
    const pwKey = await derivePasswordKey(DEMO_DEFAULT_PASS, salt);
    masterKey = await generateVaultMasterKey();
    const wrapped = await wrapVaultKey(masterKey, pwKey);
    meta = {
      vault_salt: salt,
      vault_wrapped_key: wrapped,
      vault_code: 'VLT-DEMO-1001',
      display_name: 'Demo Vault',
      avatar_url: null,
    };
    localStorage.setItem(DEMO_STORAGE_META, JSON.stringify(meta));
  } else {
    const parsed = JSON.parse(metaRaw);
    meta = {
      vault_salt: parsed.vault_salt,
      vault_wrapped_key: parsed.vault_wrapped_key,
      vault_code: parsed.vault_code || 'VLT-DEMO-1001',
      display_name: parsed.display_name || 'Demo Vault',
      avatar_url: parsed.avatar_url || null,
    };
    const pwKey = await derivePasswordKey(DEMO_DEFAULT_PASS, meta.vault_salt);
    masterKey = await unwrapVaultKey(meta.vault_wrapped_key, pwKey);
  }

  const entriesRaw = localStorage.getItem(DEMO_STORAGE_ENTRIES);
  const entries: LedgerEntry[] = entriesRaw ? JSON.parse(entriesRaw) : getSeedEntries();
  if (!entriesRaw) {
    localStorage.setItem(DEMO_STORAGE_ENTRIES, JSON.stringify(entries));
  }

  const docsRaw = localStorage.getItem(DEMO_STORAGE_DOCS);
  const blobsRaw = localStorage.getItem(DEMO_STORAGE_BLOBS);
  let docs: VaultDocument[];
  let blobs: Record<string, string>;

  if (!docsRaw || !blobsRaw) {
    const ym = new Date().toISOString().slice(0, 7);
    const sampleDocs = [
      {
        id: 'doc-1',
        name: 'Tax_Assessment_2026.txt',
        path: 'demo-user/tax-2026.vaultly',
        content:
          'VAULTLY ENCRYPTED RECORD\nDocument: Annual Tax Assessment 2026\nStatus: Filed & Verified\nBalance Carried Forward: ₹1,30,260.00\n',
        created_at: `${ym}-03T10:00:00Z`,
      },
      {
        id: 'doc-2',
        name: 'Office_Lease_Agreement_Summary.txt',
        path: 'demo-user/lease-summary.vaultly',
        content:
          'VAULTLY ENCRYPTED RECORD\nDocument: Studio North Lease Summary\nMonthly Rent: ₹18,500.00\nSecurity Deposit: ₹55,000.00\n',
        created_at: `${ym}-04T12:00:00Z`,
      },
      {
        id: 'doc-3',
        name: 'Vendor_Settlement_Receipt_Archive.csv',
        path: 'demo-user/settlement-log.vaultly',
        content:
          'Date,Party,Method,Amount\n2026-09-05,Vikram Patel,Bank transfer,14000.00\n2026-09-07,Ananya Verma,Cash,6000.00\n',
        created_at: `${ym}-06T15:30:00Z`,
      },
    ];
    blobs = {};
    docs = [];
    for (const item of sampleDocs) {
      const encBlob = await encryptBlob(
        new Blob([item.content], { type: 'text/plain' }),
        masterKey
      );
      const bytes = new Uint8Array(await encBlob.arrayBuffer());
      blobs[item.path] = bytesToBase64(bytes);
      docs.push({
        id: item.id,
        user_id: 'demo-user',
        name: item.name,
        path: item.path,
        created_at: item.created_at,
      });
    }
    localStorage.setItem(DEMO_STORAGE_DOCS, JSON.stringify(docs));
    localStorage.setItem(DEMO_STORAGE_BLOBS, JSON.stringify(blobs));
  } else {
    docs = JSON.parse(docsRaw);
    blobs = JSON.parse(blobsRaw);
  }

  return { entries, docs, blobs, meta };
}

export interface VaultKeys {
  masterKey: CryptoKey;
  legacyKey: CryptoKey | null;
}

export async function unlockKeysForUser(
  user: VaultUser,
  password: string,
  isDemo: boolean
): Promise<{ keys?: VaultKeys; updatedMeta?: Record<string, unknown>; error?: string }> {
  try {
    const meta = { ...(user.user_metadata || {}) };
    let salt = typeof meta.vault_salt === 'string' ? meta.vault_salt : '';
    let wrapped = typeof meta.vault_wrapped_key === 'string' ? meta.vault_wrapped_key : '';
    const vaultCode =
      typeof meta.vault_code === 'string' && meta.vault_code
        ? meta.vault_code
        : user.vault_code || generateRandomVaultCode();

    if (!salt) {
      salt = generateSaltBase64();
      const passwordKey = await derivePasswordKey(password, salt);
      const masterKey = await generateVaultMasterKey();
      wrapped = await wrapVaultKey(masterKey, passwordKey);
      const nextMeta = { ...meta, vault_salt: salt, vault_wrapped_key: wrapped, vault_code: vaultCode };

      if (!isDemo) {
        const sb = getSupabase();
        const res = await sb.auth.updateUser({ data: nextMeta });
        if (res.error) throw res.error;
      } else {
        localStorage.setItem(
          DEMO_STORAGE_META,
          JSON.stringify({ vault_salt: salt, vault_wrapped_key: wrapped, vault_code: vaultCode })
        );
      }

      return { keys: { masterKey, legacyKey: passwordKey }, updatedMeta: nextMeta };
    }

    const passwordKey = await derivePasswordKey(password, salt);

    if (wrapped) {
      const masterKey = await unwrapVaultKey(wrapped, passwordKey);
      return { keys: { masterKey, legacyKey: passwordKey }, updatedMeta: meta };
    }

    const masterKey = await generateVaultMasterKey();
    wrapped = await wrapVaultKey(masterKey, passwordKey);
    const nextMeta = { ...meta, vault_salt: salt, vault_wrapped_key: wrapped, vault_code: vaultCode };
    if (!isDemo) {
      const sb = getSupabase();
      const res = await sb.auth.updateUser({ data: nextMeta });
      if (res.error) throw res.error;
    }
    return { keys: { masterKey, legacyKey: passwordKey }, updatedMeta: nextMeta };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Could not unlock your document vault.',
    };
  }
}

export async function rewrapVaultPassword(
  user: VaultUser,
  keys: VaultKeys,
  newPassword: string,
  isDemo: boolean
): Promise<{ updatedMeta?: Record<string, unknown>; error?: string }> {
  try {
    const newSalt = generateSaltBase64();
    const newPasswordKey = await derivePasswordKey(newPassword, newSalt);
    const newWrapped = await wrapVaultKey(keys.masterKey, newPasswordKey);
    const nextMeta = {
      ...(user.user_metadata || {}),
      vault_salt: newSalt,
      vault_wrapped_key: newWrapped,
      vault_code: user.vault_code,
    };

    if (!isDemo) {
      const sb = getSupabase();
      const res = await sb.auth.updateUser({ password: newPassword, data: nextMeta });
      if (res.error) throw res.error;
    } else {
      localStorage.setItem(
        DEMO_STORAGE_META,
        JSON.stringify({
          vault_salt: newSalt,
          vault_wrapped_key: newWrapped,
          vault_code: user.vault_code,
        })
      );
    }

    return { updatedMeta: nextMeta };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Could not update vault password.',
    };
  }
}

export function getMigrationHint(message: string): string {
  if (/type|category|person|method|image|transfer|profiles|chat_messages/i.test(message || '')) {
    return `Database update needed: run supabase/migration-ledger.sql in your Supabase SQL Editor, then reload. (${message})`;
  }
  return message;
}

function buildVaultUser(
  id: string,
  email: string,
  meta: Record<string, unknown>
): VaultUser {
  const vaultCode =
    typeof meta.vault_code === 'string' && meta.vault_code
      ? meta.vault_code
      : deriveDeterministicVaultCode(id || email);
  const displayName =
    typeof meta.display_name === 'string' && meta.display_name.trim()
      ? meta.display_name.trim()
      : email.split('@')[0] || 'Vaultly User';
  const avatarUrl =
    typeof meta.avatar_url === 'string' && meta.avatar_url ? meta.avatar_url : null;
  return {
    id,
    email,
    display_name: displayName,
    avatar_url: avatarUrl,
    vault_code: vaultCode,
    user_metadata: {
      ...meta,
      vault_code: vaultCode,
    },
  };
}

export const vaultApi = {
  async getInitialSession(): Promise<{ user: VaultUser | null; isDemo: boolean }> {
    if (!isSupabaseConfigured) {
      return { user: null, isDemo: true };
    }
    const sb = getSupabase();
    const res = await sb.auth.getSession();
    const sessionUser = res.data.session?.user;
    if (!sessionUser) return { user: null, isDemo: false };
    const meta = (sessionUser.user_metadata as Record<string, unknown>) || {};
    return {
      user: buildVaultUser(sessionUser.id, sessionUser.email || '', meta),
      isDemo: false,
    };
  },

  onAuthChange(cb: (signedIn: boolean) => void): () => void {
    if (!isSupabaseConfigured) return () => {};
    const sb = getSupabase();
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      cb(Boolean(session));
    });
    return () => data.subscription.unsubscribe();
  },

  async startDemoSession(emailOverride?: string): Promise<VaultUser> {
    const clean = emailOverride?.trim().toLowerCase();
    if (clean && clean !== DEMO_DEFAULT_EMAIL) {
      const res = await this.startLocalUserSession(clean, DEMO_DEFAULT_PASS);
      return res.user;
    }
    const { meta } = await ensureDemoSeeded();
    return buildVaultUser('demo-user', DEMO_DEFAULT_EMAIL, meta);
  },

  saveDemoVaultCode(vaultCode: string): void {
    const raw = localStorage.getItem(DEMO_STORAGE_META);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      localStorage.setItem(
        DEMO_STORAGE_META,
        JSON.stringify({ ...parsed, vault_code: vaultCode })
      );
    } catch {
      // Ignore malformed local demo meta
    }
  },

  saveDemoProfile(displayName: string, avatarUrl: string | null): void {
    const raw = localStorage.getItem(DEMO_STORAGE_META);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      localStorage.setItem(
        DEMO_STORAGE_META,
        JSON.stringify({
          ...parsed,
          display_name: displayName,
          avatar_url: avatarUrl,
        })
      );
    } catch {
      // Ignore malformed local demo meta
    }
  },

  async startLocalUserSession(
    email: string,
    password: string,
    fullName?: string,
    avatarUrl?: string | null
  ): Promise<{
    user: VaultUser;
    keys: VaultKeys;
  }> {
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail === DEMO_DEFAULT_EMAIL) {
      const { meta } = await ensureDemoSeeded();
      const pwKey = await derivePasswordKey(password, meta.vault_salt);
      let masterKey: CryptoKey;
      try {
        masterKey = await unwrapVaultKey(meta.vault_wrapped_key, pwKey);
      } catch {
        masterKey = await generateVaultMasterKey();
      }
      return {
        user: buildVaultUser('demo-user', DEMO_DEFAULT_EMAIL, meta),
        keys: { masterKey, legacyKey: pwKey },
      };
    }

    const salt = generateSaltBase64();
    const pwKey = await derivePasswordKey(password, salt);
    const masterKey = await generateVaultMasterKey();
    const wrapped = await wrapVaultKey(masterKey, pwKey);
    const vaultCode = deriveDeterministicVaultCode(cleanEmail);
    const displayName =
      fullName?.trim() ||
      (cleanEmail === 'partner@vaultly.app'
        ? 'Partner Desk'
        : cleanEmail.split('@')[0] || 'Vaultly User');
    const meta = {
      vault_salt: salt,
      vault_wrapped_key: wrapped,
      vault_code: vaultCode,
      display_name: displayName,
      avatar_url: avatarUrl || null,
    };
    const localId =
      cleanEmail === 'partner@vaultly.app' ? 'partner-user' : `local-${vaultCode}`;
    return {
      user: buildVaultUser(localId, cleanEmail, meta),
      keys: { masterKey, legacyKey: pwKey },
    };
  },

  async signIn(
    email: string,
    password: string,
    signUp: boolean,
    fullName?: string,
    avatarUrl?: string | null
  ): Promise<{ user?: VaultUser; notice?: string; error?: string }> {
    if (!isSupabaseConfigured) {
      return {
        error: 'Supabase is not configured in environment variables.',
      };
    }
    const sb = getSupabase();
    const vaultCode = generateRandomVaultCode();
    const cleanName = fullName?.trim();
    const cleanEmail = email.trim().toLowerCase();
    const signUpData: Record<string, unknown> = { vault_code: vaultCode };
    if (cleanName) signUpData.display_name = cleanName;

    if (signUp && avatarUrl) {
      try {
        localStorage.setItem(`vaultly_pending_avatar_${cleanEmail}`, avatarUrl);
      } catch {
        // Ignore storage errors
      }
    }

    const res = signUp
      ? await sb.auth.signUp({
          email,
          password,
          options: { data: signUpData },
        })
      : await sb.auth.signInWithPassword({ email, password });

    if (res.error) return { error: res.error.message };
    if (!res.data.session?.user) {
      return { notice: 'Account created. Check your email to confirm, then sign in.' };
    }
    const u = res.data.session.user;
    const meta = (u.user_metadata as Record<string, unknown>) || {};
    const built = buildVaultUser(u.id, u.email || email, meta);
    if (signUp && avatarUrl) {
      built.avatar_url = avatarUrl;
    }
    if (!meta.vault_code) {
      await sb.auth.updateUser({ data: { ...meta, vault_code: built.vault_code } });
    }
    return { user: built };
  },

  async verifyPassword(email: string, password: string, isDemo: boolean): Promise<boolean> {
    if (isDemo) {
      return email === DEMO_DEFAULT_EMAIL ? password === DEMO_DEFAULT_PASS : password.length >= 6;
    }
    const sb = getSupabase();
    const res = await sb.auth.signInWithPassword({ email, password });
    return !res.error;
  },

  async signOut(isDemo: boolean): Promise<void> {
    if (!isDemo && isSupabaseConfigured) {
      await getSupabase().auth.signOut();
    }
  },

  async loadData(isDemo: boolean): Promise<{ entries: LedgerEntry[]; docs: VaultDocument[] }> {
    if (isDemo) {
      const { entries, docs } = await ensureDemoSeeded();
      return {
        entries: [...entries].sort((a, b) =>
          a.expense_date === b.expense_date
            ? b.created_at.localeCompare(a.created_at)
            : b.expense_date.localeCompare(a.expense_date)
        ),
        docs: [...docs].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      };
    }
    const sb = getSupabase();
    const eRes = await sb
      .from('expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (eRes.error) throw new Error(getMigrationHint(eRes.error.message));

    const dRes = await sb
      .from('documents')
      .select('*')
      .order('created_at', { ascending: false });
    if (dRes.error) throw new Error(dRes.error.message);

    return {
      entries: (eRes.data || []) as LedgerEntry[],
      docs: (dRes.data || []) as VaultDocument[],
    };
  },

  async uploadEncryptedBlob(path: string, file: Blob, key: CryptoKey, isDemo: boolean): Promise<void> {
    const encrypted = await encryptBlob(file, key);
    if (isDemo) {
      const { blobs } = await ensureDemoSeeded();
      const bytes = new Uint8Array(await encrypted.arrayBuffer());
      blobs[path] = bytesToBase64(bytes);
      localStorage.setItem(DEMO_STORAGE_BLOBS, JSON.stringify(blobs));
      return;
    }
    const sb = getSupabase();
    const up = await sb.storage.from('documents').upload(path, encrypted, {
      upsert: false,
      contentType: 'application/octet-stream',
    });
    if (up.error) throw new Error(up.error.message);
  },

  async removeStoragePaths(paths: string[], isDemo: boolean): Promise<void> {
    if (!paths.length) return;
    if (isDemo) {
      const { blobs } = await ensureDemoSeeded();
      for (const p of paths) {
        delete blobs[p];
      }
      localStorage.setItem(DEMO_STORAGE_BLOBS, JSON.stringify(blobs));
      return;
    }
    const sb = getSupabase();
    await sb.storage.from('documents').remove(paths);
  },

  async insertEntries(rows: NewEntryPayload[], isDemo: boolean): Promise<void> {
    if (isDemo) {
      const { entries } = await ensureDemoSeeded();
      const now = new Date().toISOString();
      const created: LedgerEntry[] = rows.map((row) => ({
        ...row,
        id: crypto.randomUUID(),
        created_at: now,
      }));
      localStorage.setItem(DEMO_STORAGE_ENTRIES, JSON.stringify([...created, ...entries]));
      return;
    }
    const sb = getSupabase();
    const res = await sb.from('expenses').insert(rows);
    if (res.error) throw new Error(getMigrationHint(res.error.message));
  },

  async deleteEntriesByIds(ids: string[], transferId: string | null | undefined, isDemo: boolean): Promise<void> {
    if (isDemo) {
      const { entries } = await ensureDemoSeeded();
      const next = transferId
        ? entries.filter((e) => e.transfer_id !== transferId)
        : entries.filter((e) => !ids.includes(e.id));
      localStorage.setItem(DEMO_STORAGE_ENTRIES, JSON.stringify(next));
      return;
    }
    const sb = getSupabase();
    const res = transferId
      ? await sb.from('expenses').delete().eq('transfer_id', transferId)
      : await sb.from('expenses').delete().in('id', ids);
    if (res.error) throw new Error(getMigrationHint(res.error.message));
  },

  async insertDocumentRecord(userId: string, name: string, path: string, isDemo: boolean): Promise<void> {
    if (isDemo) {
      const { docs } = await ensureDemoSeeded();
      const doc: VaultDocument = {
        id: crypto.randomUUID(),
        user_id: userId,
        name,
        path,
        created_at: new Date().toISOString(),
      };
      localStorage.setItem(DEMO_STORAGE_DOCS, JSON.stringify([doc, ...docs]));
      return;
    }
    const sb = getSupabase();
    const res = await sb.from('documents').insert({ user_id: userId, name, path });
    if (res.error) throw new Error(res.error.message);
  },

  async deleteDocumentRecord(path: string, isDemo: boolean): Promise<void> {
    if (isDemo) {
      const { docs } = await ensureDemoSeeded();
      localStorage.setItem(
        DEMO_STORAGE_DOCS,
        JSON.stringify(docs.filter((d) => d.path !== path))
      );
      return;
    }
    const sb = getSupabase();
    const res = await sb.from('documents').delete().eq('path', path);
    if (res.error) throw new Error(res.error.message);
  },

  async downloadAndDecrypt(path: string, keys: VaultKeys, isDemo: boolean): Promise<Blob> {
    let encryptedBlob: Blob;
    if (isDemo) {
      const { blobs } = await ensureDemoSeeded();
      const b64 = blobs[path];
      if (!b64) throw new Error('Encrypted file not found in demo storage.');
      encryptedBlob = new Blob([base64ToBytes(b64) as BlobPart], {
        type: 'application/octet-stream',
      });
    } else {
      const sb = getSupabase();
      const res = await sb.storage.from('documents').download(path);
      if (res.error || !res.data) {
        throw new Error(res.error?.message || 'Failed to download document.');
      }
      encryptedBlob = res.data;
    }
    return decryptBlob(encryptedBlob, keys.masterKey, keys.legacyKey);
  },
};
