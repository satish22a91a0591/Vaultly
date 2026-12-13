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
  const raw = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!raw) return '';
  const body = raw.startsWith('VLT') ? raw.slice(3) : raw;
  if (body.length !== 8) return String(input || '').trim().toUpperCase();
  return `VLT-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

const profilesByEmail = new Map<string, ServerProfile>();
const profilesByCode = new Map<string, ServerProfile>();
const sessionsByToken = new Map<string, ServerProfile>();
const messages: ServerChatMessage[] = [];
const socketsByCode = new Map<string, Set<WebSocket>>();

function seedServerProfiles() {
  const demo: ServerProfile = {
    id: 'demo-user',
    email: 'demo@vaultly.app',
    display_name: 'Demo Vault',
    vault_code: 'VLT-DEMO-1001',
  };
  const partner: ServerProfile = {
    id: 'partner-user',
    email: 'partner@vaultly.app',
    display_name: 'Partner Desk',
    vault_code: 'VLT-PART-2002',
  };
  profilesByEmail.set(demo.email, demo);
  profilesByCode.set(demo.vault_code, demo);
  profilesByEmail.set(partner.email, partner);
  profilesByCode.set(partner.vault_code, partner);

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

function getOrCreateProfile(email: string, displayName?: string): ServerProfile {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const existing = profilesByEmail.get(cleanEmail);
  if (existing) return existing;

  let code = deriveVaultCode(cleanEmail);
  while (profilesByCode.has(code)) {
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    code = `VLT-${suffix.slice(0, 4)}-${suffix.slice(4, 8)}`;
  }

  const profile: ServerProfile = {
    id: crypto.randomUUID(),
    email: cleanEmail,
    display_name:
      String(displayName || '').trim() || cleanEmail.split('@')[0] || 'Vaultly User',
    vault_code: code,
  };
  profilesByEmail.set(cleanEmail, profile);
  profilesByCode.set(code, profile);
  return profile;
}

function getOnlineCodes(): string[] {
  return Array.from(socketsByCode.entries())
    .filter(([, set]) => set.size > 0)
    .map(([code]) => code);
}

function broadcastPresence() {
  const payload = JSON.stringify({
    type: 'presence:update',
    onlineCodes: getOnlineCodes(),
  });
  for (const set of socketsByCode.values()) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

function sendToUser(vaultCode: string, payloadObj: unknown) {
  const set = socketsByCode.get(vaultCode);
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
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/chat/session', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const displayName = String(req.body?.displayName || '').trim();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    const profile = getOrCreateProfile(email, displayName);
    const token = crypto.randomBytes(32).toString('hex');
    sessionsByToken.set(token, profile);
    res.json({ token, profile });
  });

  app.get('/api/chat/lookup', requireBearerAuth, (req: AuthedRequest, res) => {
    const code = normalizeVaultCode(String(req.query.code || ''));
    if (!/^VLT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
      res.status(400).json({ error: 'Enter a valid Vault ID (e.g. VLT-XXXX-XXXX).' });
      return;
    }
    const found = profilesByCode.get(code);
    if (!found) {
      res.status(404).json({ error: `No user found with Vault ID ${code}.` });
      return;
    }
    res.json({
      profile: {
        id: found.id,
        vault_code: found.vault_code,
        display_name: found.display_name,
      },
    });
  });

  app.get('/api/chat/messages', requireBearerAuth, (req: AuthedRequest, res) => {
    const me = req.vaultUser!;
    const mine = messages.filter(
      (m) => m.sender_code === me.vault_code || m.recipient_code === me.vault_code
    );

    const participantProfiles: Record<
      string,
      { id: string; vault_code: string; display_name: string }
    > = {};

    for (const msg of mine) {
      for (const code of [msg.sender_code, msg.recipient_code]) {
        const p = profilesByCode.get(code);
        if (p) {
          participantProfiles[code] = {
            id: p.id,
            vault_code: p.vault_code,
            display_name: p.display_name,
          };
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

    if (!/^VLT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(recipientCode)) {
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
        [sender.vault_code]: {
          id: sender.id,
          vault_code: sender.vault_code,
          display_name: sender.display_name,
        },
        [recipient.vault_code]: {
          id: recipient.id,
          vault_code: recipient.vault_code,
          display_name: recipient.display_name,
        },
      },
    };

    sendToUser(sender.vault_code, eventPayload);
    sendToUser(recipient.vault_code, eventPayload);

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
    let authedCode: string | null = null;

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw || '{}'));
        if (parsed.type === 'auth' && typeof parsed.token === 'string') {
          const profile = sessionsByToken.get(parsed.token);
          if (!profile) {
            ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid session token.' }));
            return;
          }
          authedCode = profile.vault_code;
          if (!socketsByCode.has(authedCode)) {
            socketsByCode.set(authedCode, new Set());
          }
          socketsByCode.get(authedCode)!.add(ws);
          ws.send(JSON.stringify({ type: 'auth:ok', vaultCode: authedCode }));
          broadcastPresence();
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on('close', () => {
      if (authedCode && socketsByCode.has(authedCode)) {
        const set = socketsByCode.get(authedCode)!;
        set.delete(ws);
        if (set.size === 0) {
          socketsByCode.delete(authedCode);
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
