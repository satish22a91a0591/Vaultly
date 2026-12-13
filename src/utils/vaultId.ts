import type { ChatConversation, ChatMessage, ChatProfile } from '../types/vaultly';

const CROCKFORD_SAFE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function normalizeVaultCode(input: string): string {
  const raw = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!raw) return '';
  const body = raw.startsWith('VLT') ? raw.slice(3) : raw;
  if (body.length !== 8) {
    return String(input || '').trim().toUpperCase();
  }
  return `VLT-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

export function isValidVaultCode(code: string): boolean {
  return /^VLT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code);
}

export function generateRandomVaultCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += CROCKFORD_SAFE[bytes[i] % CROCKFORD_SAFE.length];
  }
  return `VLT-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function deriveDeterministicVaultCode(seed: string): string {
  const normalized = String(seed || '').trim().toLowerCase();
  if (normalized === 'demo@vaultly.app') return 'VLT-DEMO-1001';
  if (normalized === 'partner@vaultly.app') return 'VLT-PART-2002';

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  let out = '';
  let state = (h1 >>> 0) ^ (h2 >>> 0);
  for (let i = 0; i < 8; i++) {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
    out += CROCKFORD_SAFE[state % CROCKFORD_SAFE.length];
  }
  return `VLT-${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

export function mergeUniqueMessages(
  existing: ChatMessage[],
  incoming: ChatMessage
): ChatMessage[] {
  if (existing.some((m) => m.id === incoming.id)) {
    return existing;
  }
  return [...existing, incoming].sort((a, b) =>
    a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0
  );
}

export function groupConversations(
  messages: ChatMessage[],
  myCode: string,
  profiles: Record<string, ChatProfile>
): ChatConversation[] {
  const map = new Map<string, ChatConversation>();

  for (const msg of messages) {
    const partnerCode =
      msg.sender_code === myCode ? msg.recipient_code : msg.sender_code;
    if (!partnerCode || partnerCode === myCode) continue;

    const existing = map.get(partnerCode);
    const partnerProfile = profiles[partnerCode];
    const displayName =
      partnerProfile?.display_name ||
      partnerProfile?.email?.split('@')[0] ||
      partnerCode;

    if (!existing) {
      map.set(partnerCode, {
        partnerCode,
        partnerName: displayName,
        partnerId: partnerProfile?.id || (msg.sender_code === partnerCode ? msg.sender_id : msg.recipient_id),
        lastMessage: msg.body,
        lastMessageAt: msg.created_at,
        messages: [msg],
      });
    } else {
      existing.messages = mergeUniqueMessages(existing.messages, msg);
      const latest = existing.messages[existing.messages.length - 1];
      existing.lastMessage = latest.body;
      existing.lastMessageAt = latest.created_at;
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.lastMessageAt > b.lastMessageAt ? -1 : a.lastMessageAt < b.lastMessageAt ? 1 : 0
  );
}
