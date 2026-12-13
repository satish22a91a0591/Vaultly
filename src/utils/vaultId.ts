import type { ChatAttachment, ChatConversation, ChatMessage, ChatProfile } from '../types/vaultly';

const DOC_MESSAGE_PREFIX = '__VLT_DOC__:';

const CROCKFORD_SAFE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function normalizeVaultCode(input: string): string {
  const cleaned = String(input || '')
    .toUpperCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleaned) return '';

  let body = cleaned;
  if (cleaned.startsWith('VLT-')) {
    body = cleaned.slice(4);
  } else if (cleaned === 'VLT') {
    return '';
  } else if (cleaned.startsWith('VLT') && /^[A-Z0-9]{4,}$/.test(cleaned.slice(3))) {
    body = cleaned.slice(3);
  }

  body = body.replace(/^-+|-+$/g, '');
  if (!body) return '';

  if (/^[A-Z0-9]{8}$/.test(body)) {
    return `VLT-${body.slice(0, 4)}-${body.slice(4, 8)}`;
  }

  return `VLT-${body}`;
}

export function isValidVaultCode(code: string): boolean {
  return /^VLT-[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$/.test(code);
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

export function isMessageUnread(
  msg: ChatMessage,
  myId: string,
  lastReadIso?: string
): boolean {
  if (msg.sender_id === myId) return false;
  if (!lastReadIso) return true;
  return msg.created_at > lastReadIso;
}

export function countUnreadForPartner(
  messages: ChatMessage[],
  myId: string,
  partnerId: string,
  lastReadIso?: string
): number {
  let count = 0;
  for (const msg of messages) {
    const msgPartnerId = msg.sender_id === myId ? msg.recipient_id : msg.sender_id;
    if (msgPartnerId === partnerId && isMessageUnread(msg, myId, lastReadIso)) {
      count++;
    }
  }
  return count;
}

export function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function validateProfileName(input: string): {
  ok: boolean;
  value: string;
  error?: string;
} {
  const cleaned = String(input || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (cleaned.length < 2) {
    return {
      ok: false,
      value: cleaned,
      error: 'Please enter your name (at least 2 characters).',
    };
  }
  if (cleaned.length > 60) {
    return {
      ok: false,
      value: cleaned.slice(0, 60),
      error: 'Name must be 60 characters or fewer.',
    };
  }
  return { ok: true, value: cleaned };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function encodeChatDocumentMessage(
  attachment: ChatAttachment,
  caption = ''
): string {
  const cleanName = String(attachment.name || 'document').trim().slice(0, 120) || 'document';
  const cleanMime = String(attachment.mime || 'application/octet-stream').trim().slice(0, 100);
  const payload: Record<string, unknown> = {
    v: 1,
    name: cleanName,
    mime: cleanMime,
    size: Math.max(0, Math.round(Number(attachment.size) || 0)),
  };
  if (attachment.id) payload.id = attachment.id;
  if (attachment.path) payload.path = attachment.path;
  if (attachment.url) payload.url = attachment.url;

  const cleanCaption = String(caption || '').trim();
  if (cleanCaption) {
    payload.text = cleanCaption;
  }

  let serialized = DOC_MESSAGE_PREFIX + JSON.stringify(payload);
  if (serialized.length > 1990 && cleanCaption) {
    delete payload.text;
    const baseLen = (DOC_MESSAGE_PREFIX + JSON.stringify(payload)).length + 12;
    const allowedTextLen = Math.max(0, 1980 - baseLen);
    if (allowedTextLen > 0) {
      payload.text = cleanCaption.slice(0, allowedTextLen);
    }
    serialized = DOC_MESSAGE_PREFIX + JSON.stringify(payload);
  }
  return serialized;
}

export function parseChatMessageBody(body: string): {
  text: string;
  attachment: ChatAttachment | null;
} {
  const raw = String(body || '');
  if (!raw.startsWith(DOC_MESSAGE_PREFIX)) {
    return { text: raw, attachment: null };
  }
  try {
    const parsed = JSON.parse(raw.slice(DOC_MESSAGE_PREFIX.length)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string') {
      return { text: raw, attachment: null };
    }
    return {
      text: typeof parsed.text === 'string' ? parsed.text : '',
      attachment: {
        name: parsed.name,
        mime: typeof parsed.mime === 'string' ? parsed.mime : 'application/octet-stream',
        size: typeof parsed.size === 'number' ? parsed.size : 0,
        id: typeof parsed.id === 'string' ? parsed.id : undefined,
        path: typeof parsed.path === 'string' ? parsed.path : undefined,
        url: typeof parsed.url === 'string' ? parsed.url : undefined,
      },
    };
  } catch {
    return { text: raw, attachment: null };
  }
}

export function formatMessagePreview(body: string): string {
  const { text, attachment } = parseChatMessageBody(body);
  if (!attachment) return text;
  return text ? `📎 ${attachment.name} — ${text}` : `📎 ${attachment.name}`;
}

export function groupConversations(
  messages: ChatMessage[],
  myId: string,
  profiles: Record<string, ChatProfile>,
  lastReadByPartner: Record<string, string> = {}
): ChatConversation[] {
  const byPartnerId = new Map<string, ChatProfile>();
  for (const profile of Object.values(profiles)) {
    if (profile?.id) {
      byPartnerId.set(profile.id, profile);
    }
  }

  const map = new Map<string, ChatConversation>();

  for (const msg of messages) {
    const partnerId = msg.sender_id === myId ? msg.recipient_id : msg.sender_id;
    if (!partnerId || partnerId === myId) continue;

    const fallbackCode = msg.sender_id === partnerId ? msg.sender_code : msg.recipient_code;
    const partnerProfile =
      byPartnerId.get(partnerId) || profiles[partnerId] || profiles[fallbackCode];

    const partnerCode = partnerProfile?.vault_code || fallbackCode;
    const displayName =
      partnerProfile?.display_name ||
      partnerProfile?.email?.split('@')[0] ||
      partnerCode;

    const existing = map.get(partnerId);
    if (!existing) {
      map.set(partnerId, {
        partnerId,
        partnerCode,
        partnerName: displayName,
        partnerAvatar: partnerProfile?.avatar_url || null,
        lastMessage: formatMessagePreview(msg.body),
        lastMessageAt: msg.created_at,
        unreadCount: 0,
        messages: [msg],
      });
    } else {
      existing.messages = mergeUniqueMessages(existing.messages, msg);
      if (partnerProfile?.avatar_url !== undefined) {
        existing.partnerAvatar = partnerProfile.avatar_url || null;
      }
      const latest = existing.messages[existing.messages.length - 1];
      existing.lastMessage = formatMessagePreview(latest.body);
      existing.lastMessageAt = latest.created_at;
    }
  }

  for (const convo of map.values()) {
    const lastReadIso = lastReadByPartner[convo.partnerId];
    convo.unreadCount = convo.messages.filter((m) =>
      isMessageUnread(m, myId, lastReadIso)
    ).length;
  }

  return Array.from(map.values()).sort((a, b) =>
    a.lastMessageAt > b.lastMessageAt ? -1 : a.lastMessageAt < b.lastMessageAt ? 1 : 0
  );
}
