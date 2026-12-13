import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

interface ServerProfile {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  vault_code: string;
}

interface ServerChatMessage {
  id: string;
  sender_id: string;
  sender_code: string;
  recipient_id: string;
  recipient_code: string;
  body: string;
  created_at: string;
}

const PORT = Number(process.env.PORT || 3000);
const CROCKFORD_SAFE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function deriveVaultCode(seed: string): string {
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

function normalizeVaultCode(input: string): string {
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

function isValidVaultCode(code: string): boolean {
  return /^VLT-[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$/.test(code);
}

interface ServerAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  senderId: string;
  recipientId: string;
  data: Buffer;
}

const profilesByEmail = new Map<string, ServerProfile>();
const profilesByCode = new Map<string, ServerProfile>();
const profilesById = new Map<string, ServerProfile>();
const sessionsByToken = new Map<string, ServerProfile>();
const messages: ServerChatMessage[] = [];
const attachmentsById = new Map<string, ServerAttachment>();
const socketsByUserId = new Map<string, Set<WebSocket>>();

function toPublicProfile(p: ServerProfile) {
  return {
    id: p.id,
    vault_code: p.vault_code,
    display_name: p.display_name,
    avatar_url: p.avatar_url,
  };
}

function seedServerProfiles() {
  const demo: ServerProfile = {
    id: 'demo-user',
    email: 'demo@vaultly.app',
    display_name: 'Demo Vault',
    avatar_url: null,
    vault_code: 'VLT-DEMO-1001',
  };
  const partner: ServerProfile = {
    id: 'partner-user',
    email: 'partner@vaultly.app',
    display_name: 'Partner Desk',
    avatar_url: null,
    vault_code: 'VLT-PART-2002',
  };
  profilesByEmail.set(demo.email, demo);
  profilesByCode.set(demo.vault_code, demo);
  profilesById.set(demo.id, demo);
  profilesByEmail.set(partner.email, partner);
  profilesByCode.set(partner.vault_code, partner);
  profilesById.set(partner.id, partner);

  messages.push({
    id: 'seed-msg-1',
    sender_id: partner.id,
    sender_code: partner.vault_code,
    recipient_id: demo.id,
    recipient_code: demo.vault_code,
    body: 'Welcome to Vaultly Chat. Share your Vault ID (VLT-DEMO-1001) or enter another user ID above to communicate in real time.',
    created_at: new Date(Date.now() - 120000).toISOString(),
  });
}

seedServerProfiles();

function getOrCreateProfile(
  email: string,
  displayName?: string,
  avatarUrl?: string | null
): ServerProfile {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const existing = profilesByEmail.get(cleanEmail);
  if (existing) {
    const isSeedDefaultDemo =
      existing.id === 'demo-user' && existing.display_name === 'Demo Vault' && !existing.avatar_url;
    if (
      displayName &&
      displayName.trim().length >= 2 &&
      ((existing.id !== 'demo-user' && existing.id !== 'partner-user') ||
        (isSeedDefaultDemo && displayName.trim() !== 'Demo Vault'))
    ) {
      existing.display_name = displayName.trim().slice(0, 60);
    }
    if (
      avatarUrl !== undefined &&
      ((existing.id !== 'demo-user' && existing.id !== 'partner-user') || isSeedDefaultDemo)
    ) {
      existing.avatar_url = avatarUrl;
    }
    return existing;
  }

  let code = deriveVaultCode(cleanEmail);
  while (profilesByCode.has(code)) {
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    code = `VLT-${suffix.slice(0, 4)}-${suffix.slice(4, 8)}`;
  }

  const profile: ServerProfile = {
    id: crypto.randomUUID(),
    email: cleanEmail,
    display_name:
      String(displayName || '').trim().slice(0, 60) ||
      cleanEmail.split('@')[0] ||
      'Vaultly User',
    avatar_url: avatarUrl || null,
    vault_code: code,
  };
  profilesByEmail.set(cleanEmail, profile);
  profilesByCode.set(code, profile);
  profilesById.set(profile.id, profile);
  return profile;
}

function getOnlineCodes(): string[] {
  const codes: string[] = [];
  for (const [userId, set] of socketsByUserId.entries()) {
    if (set.size > 0) {
      const profile = profilesById.get(userId);
      if (profile?.vault_code) codes.push(profile.vault_code);
    }
  }
  return Array.from(new Set(codes));
}

function broadcastPresence() {
  const payload = JSON.stringify({
    type: 'presence:update',
    onlineCodes: getOnlineCodes(),
  });
  for (const set of socketsByUserId.values()) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

function sendToUserId(userId: string, payloadObj: unknown) {
  const set = socketsByUserId.get(userId);
  if (!set) return;
  const payload = JSON.stringify(payloadObj);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

interface AuthedRequest extends Request {
  vaultUser?: ServerProfile;
}

function requireBearerAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const profile = token ? sessionsByToken.get(token) : undefined;
  if (!profile) {
    res.status(401).json({ error: 'Unauthorized chat session.' });
    return;
  }
  req.vaultUser = profile;
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/chat/session', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const displayName = String(req.body?.displayName || '').trim();
    const avatarUrl =
      typeof req.body?.avatarUrl === 'string' &&
      /^data:image\/(jpeg|png|webp|gif);base64,/i.test(req.body.avatarUrl) &&
      req.body.avatarUrl.length <= 450000
        ? req.body.avatarUrl
        : undefined;
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    const profile = getOrCreateProfile(email, displayName, avatarUrl);
    const token = crypto.randomBytes(32).toString('hex');
    sessionsByToken.set(token, profile);
    res.json({ token, profile: toPublicProfile(profile) });
  });

  app.get('/api/chat/lookup', requireBearerAuth, (req: AuthedRequest, res) => {
    const code = normalizeVaultCode(String(req.query.code || ''));
    if (!isValidVaultCode(code)) {
      res.status(400).json({ error: 'Enter a valid Vault ID (3–20 letters/numbers after VLT-).' });
      return;
    }
    const found = profilesByCode.get(code);
    if (!found) {
      res.status(404).json({ error: `No user found with Vault ID ${code}.` });
      return;
    }
    res.json({
      profile: toPublicProfile(found),
    });
  });

  app.patch('/api/chat/profile', requireBearerAuth, (req: AuthedRequest, res) => {
    const me = req.vaultUser!;
    const rawName = String(req.body?.displayName || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (rawName.length < 2 || rawName.length > 60) {
      res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
      return;
    }

    let nextAvatar = me.avatar_url;
    if (req.body?.avatarUrl === null) {
      nextAvatar = null;
    } else if (typeof req.body?.avatarUrl === 'string') {
      if (
        !/^data:image\/(jpeg|png|webp|gif);base64,/i.test(req.body.avatarUrl) ||
        req.body.avatarUrl.length > 450000
      ) {
        res.status(400).json({ error: 'Invalid profile photo format or size.' });
        return;
      }
      nextAvatar = req.body.avatarUrl;
    }

    me.display_name = rawName;
    me.avatar_url = nextAvatar;

    const publicProfile = toPublicProfile(me);
    const updateEvent = JSON.stringify({
      type: 'profile:update',
      profile: publicProfile,
    });
    for (const set of socketsByUserId.values()) {
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(updateEvent);
        }
      }
    }

    res.json({ profile: publicProfile });
  });

  app.patch('/api/chat/profile/vault-code', requireBearerAuth, (req: AuthedRequest, res) => {
    const me = req.vaultUser!;
    const nextCode = normalizeVaultCode(String(req.body?.vaultCode || ''));
    if (!isValidVaultCode(nextCode)) {
      res.status(400).json({
        error: 'Vault ID must be 3–20 letters, numbers, or dashes after VLT- (e.g. VLT-SATISH-91).',
      });
      return;
    }

    const existingOwner = profilesByCode.get(nextCode);
    if (existingOwner && existingOwner.id !== me.id) {
      res.status(409).json({ error: `Vault ID ${nextCode} is already taken. Choose another.` });
      return;
    }

    const oldCode = me.vault_code;
    if (oldCode !== nextCode) {
      profilesByCode.delete(oldCode);
      me.vault_code = nextCode;
      profilesByCode.set(nextCode, me);

      for (const m of messages) {
        if (m.sender_id === me.id) m.sender_code = nextCode;
        if (m.recipient_id === me.id) m.recipient_code = nextCode;
      }

      const publicProfile = toPublicProfile(me);
      const updateEvent = JSON.stringify({
        type: 'profile:update',
        profile: publicProfile,
      });
      for (const set of socketsByUserId.values()) {
        for (const ws of set) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(updateEvent);
          }
        }
      }
      broadcastPresence();
    }

    res.json({
      profile: toPublicProfile(me),
    });
  });

  app.post('/api/chat/attachments', requireBearerAuth, (req: AuthedRequest, res) => {
    const sender = req.vaultUser!;
    const recipientId = String(req.body?.recipientId || '').trim();
    const name = String(req.body?.name || 'document').trim().slice(0, 120) || 'document';
    const mime = String(req.body?.mime || 'application/octet-stream').trim().slice(0, 100);
    const dataBase64 = String(req.body?.dataBase64 || '');

    if (!recipientId || !profilesById.has(recipientId)) {
      res.status(400).json({ error: 'Valid recipient is required for document sharing.' });
      return;
    }
    if (!dataBase64) {
      res.status(400).json({ error: 'File content is required.' });
      return;
    }

    const buffer = Buffer.from(dataBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be between 1 byte and 10 MB.' });
      return;
    }

    const id = crypto.randomUUID();
    attachmentsById.set(id, {
      id,
      name,
      mime,
      size: buffer.length,
      senderId: sender.id,
      recipientId,
      data: buffer,
    });

    res.status(201).json({
      attachment: { id, name, mime, size: buffer.length },
    });
  });

  app.get('/api/chat/attachments/:id', requireBearerAuth, (req: AuthedRequest, res) => {
    const me = req.vaultUser!;
    const item = attachmentsById.get(String(req.params.id || ''));
    if (!item) {
      res.status(404).json({ error: 'Shared document not found.' });
      return;
    }
    if (item.senderId !== me.id && item.recipientId !== me.id) {
      res.status(403).json({ error: 'Access denied to this shared document.' });
      return;
    }
    res.setHeader('Content-Type', item.mime || 'application/octet-stream');
    res.setHeader('Content-Length', String(item.data.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(item.data);
  });

  app.get('/api/chat/messages', requireBearerAuth, (req: AuthedRequest, res) => {
    const me = req.vaultUser!;
    const mine = messages.filter((m) => m.sender_id === me.id || m.recipient_id === me.id);

    const participantProfiles: Record<string, ReturnType<typeof toPublicProfile>> = {};

    for (const msg of mine) {
      for (const pid of [msg.sender_id, msg.recipient_id]) {
        const p = profilesById.get(pid);
        if (p) {
          participantProfiles[p.id] = toPublicProfile(p);
        }
      }
    }

    res.json({
      messages: mine,
      profiles: participantProfiles,
      onlineCodes: getOnlineCodes(),
    });
  });

  app.post('/api/chat/messages', requireBearerAuth, (req: AuthedRequest, res) => {
    const sender = req.vaultUser!;
    const recipientCode = normalizeVaultCode(String(req.body?.recipientCode || ''));
    const body = String(req.body?.body || '').trim();

    if (!isValidVaultCode(recipientCode)) {
      res.status(400).json({ error: 'Invalid recipient Vault ID.' });
      return;
    }
    if (recipientCode === sender.vault_code) {
      res.status(400).json({ error: 'Choose another user Vault ID to message.' });
      return;
    }
    const recipient = profilesByCode.get(recipientCode);
    if (!recipient) {
      res.status(404).json({ error: `Recipient ${recipientCode} not found.` });
      return;
    }
    if (!body || body.length > 2000) {
      res.status(400).json({ error: 'Message must be between 1 and 2000 characters.' });
      return;
    }

    const msg: ServerChatMessage = {
      id: crypto.randomUUID(),
      sender_id: sender.id,
      sender_code: sender.vault_code,
      recipient_id: recipient.id,
      recipient_code: recipient.vault_code,
      body,
      created_at: new Date().toISOString(),
    };
    messages.push(msg);

    const eventPayload = {
      type: 'chat:message',
      message: msg,
      profiles: {
        [sender.id]: toPublicProfile(sender),
        [recipient.id]: toPublicProfile(recipient),
      },
    };

    sendToUserId(sender.id, eventPayload);
    sendToUserId(recipient.id, eventPayload);

    res.status(201).json({ message: msg });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/chat' });

  wss.on('connection', (ws) => {
    let authedUserId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw || '{}'));
        if (parsed.type === 'auth' && typeof parsed.token === 'string') {
          const profile = sessionsByToken.get(parsed.token);
          if (!profile) {
            ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid session token.' }));
            return;
          }
          authedUserId = profile.id;
          if (!socketsByUserId.has(authedUserId)) {
            socketsByUserId.set(authedUserId, new Set());
          }
          socketsByUserId.get(authedUserId)!.add(ws);
          ws.send(JSON.stringify({ type: 'auth:ok', vaultCode: profile.vault_code }));
          broadcastPresence();
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on('close', () => {
      if (authedUserId && socketsByUserId.has(authedUserId)) {
        const set = socketsByUserId.get(authedUserId)!;
        set.delete(ws);
        if (set.size === 0) {
          socketsByUserId.delete(authedUserId);
        }
        broadcastPresence();
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vaultly server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
