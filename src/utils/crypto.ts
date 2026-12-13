const MAGIC = [0x56, 0x4c, 0x59, 0x31]; // "VLY1"
const VERSION = 1;
const HEADER_LEN = 4 + 1 + 12; // magic + version + 12-byte GCM IV
const PBKDF2_ITERATIONS = 600000;

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto is unavailable in this environment.');
  }
  return subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (!/^[-_A-Za-z0-9+/=]+$/.test(b64)) {
    throw new Error('Invalid base64 payload.');
  }
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(normalized);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function generateSaltBase64(): string {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return bytesToBase64(salt);
}

export async function derivePasswordKey(
  password: string,
  saltBase64: string,
  usages: KeyUsage[] = ['encrypt', 'decrypt']
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const salt = base64ToBytes(saltBase64);
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function generateVaultMasterKey(): Promise<CryptoKey> {
  const subtle = getSubtle();
  return subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function wrapVaultKey(
  masterKey: CryptoKey,
  passwordKey: CryptoKey
): Promise<string> {
  const subtle = getSubtle();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const rawMaster = await subtle.exportKey('raw', masterKey);
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, passwordKey, rawMaster);
  const packed = new Uint8Array(12 + cipher.byteLength);
  packed.set(iv, 0);
  packed.set(new Uint8Array(cipher), 12);
  return bytesToBase64(packed);
}

export async function unwrapVaultKey(
  wrappedBase64: string,
  passwordKey: CryptoKey
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const packed = base64ToBytes(wrappedBase64);
  if (packed.length < 28) {
    throw new Error('Invalid wrapped vault key.');
  }
  const iv = packed.slice(0, 12);
  const cipher = packed.slice(12);
  const rawMaster = await subtle.decrypt({ name: 'AES-GCM', iv }, passwordKey, cipher);
  return subtle.importKey('raw', rawMaster, { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptBytes(data: ArrayBuffer, key: CryptoKey): Promise<Uint8Array> {
  const subtle = getSubtle();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  const out = new Uint8Array(HEADER_LEN + cipher.byteLength);
  out.set(MAGIC, 0);
  out[4] = VERSION;
  out.set(iv, 5);
  out.set(new Uint8Array(cipher), HEADER_LEN);
  return out;
}

export async function decryptBytes(encryptedData: ArrayBuffer, key: CryptoKey): Promise<Uint8Array> {
  const subtle = getSubtle();
  const bytes = new Uint8Array(encryptedData);
  if (
    bytes.length < HEADER_LEN + 16 ||
    bytes[0] !== MAGIC[0] ||
    bytes[1] !== MAGIC[1] ||
    bytes[2] !== MAGIC[2] ||
    bytes[3] !== MAGIC[3]
  ) {
    throw new Error('This document is not a Vaultly-encrypted file.');
  }
  const iv = bytes.slice(5, HEADER_LEN);
  const cipher = bytes.slice(HEADER_LEN);
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return new Uint8Array(plain);
}

export async function encryptBlob(blob: Blob, key: CryptoKey): Promise<Blob> {
  const data = await blob.arrayBuffer();
  const encrypted = await encryptBytes(data, key);
  return new Blob([encrypted as BlobPart], { type: 'application/octet-stream' });
}

export async function decryptBlob(blob: Blob, key: CryptoKey, fallbackKey?: CryptoKey | null): Promise<Blob> {
  const buffer = await blob.arrayBuffer();
  try {
    const plain = await decryptBytes(buffer, key);
    return new Blob([plain as BlobPart]);
  } catch (err) {
    if (fallbackKey && fallbackKey !== key) {
      const plain = await decryptBytes(buffer, fallbackKey);
      return new Blob([plain as BlobPart]);
    }
    throw err;
  }
}

export function getPreviewMimeType(fileNameOrPath: string): string | null {
  const match = fileNameOrPath.match(/\.([a-z0-9]+)(?:\.vaultly)?$/i);
  const ext = match ? match[1].toLowerCase() : '';
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    heic: 'image/heic',
    txt: 'text/plain',
    csv: 'text/csv',
  };
  return map[ext] || null;
}

export function getDownloadMimeType(fileName: string): string {
  const ext = (fileName || 'document').split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    txt: 'text/plain',
    csv: 'text/csv',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return map[ext] || 'application/octet-stream';
}
