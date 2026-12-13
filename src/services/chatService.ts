import type { RealtimeChannel } from '@supabase/supabase-js';
import type { ChatAttachment, ChatMessage, ChatProfile, VaultUser } from '../types/vaultly';
import { bytesToBase64 } from '../utils/crypto';
import { isValidVaultCode, normalizeVaultCode } from '../utils/vaultId';
import { getMigrationHint, getSupabase } from './vaultService';

export interface ChatSessionInfo {
  token: string | null;
  profile: ChatProfile;
}

export const chatApi = {
  async initSession(user: VaultUser, useSupabase: boolean): Promise<ChatSessionInfo> {
    if (useSupabase) {
      const sb = getSupabase();
      const displayName = user.email.split('@')[0] || 'Vaultly User';
      const existing = await sb
        .from('profiles')
        .select('id, vault_code, display_name')
        .eq('id', user.id)
        .maybeSingle();

      if (existing.error) {
        throw new Error(getMigrationHint(existing.error.message));
      }

      if (existing.data) {
        return {
          token: null,
          profile: existing.data as ChatProfile,
        };
      }

      const payload: ChatProfile = {
        id: user.id,
        vault_code: user.vault_code,
        display_name: displayName,
      };
      const up = await sb.from('profiles').upsert(payload, { onConflict: 'id' });
      if (up.error) {
        throw new Error(getMigrationHint(up.error.message));
      }
      return { token: null, profile: payload };
    }

    const res = await fetch('/api/chat/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: user.email,
        displayName: user.email.split('@')[0] || 'Vaultly User',
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not initialize chat session.');
    return {
      token: data.token as string,
      profile: data.profile as ChatProfile,
    };
  },

  async lookupByCode(
    rawCode: string,
    token: string | null,
    useSupabase: boolean
  ): Promise<ChatProfile> {
    const code = normalizeVaultCode(rawCode);
    if (useSupabase) {
      const sb = getSupabase();
      const res = await sb
        .from('profiles')
        .select('id, vault_code, display_name')
        .eq('vault_code', code)
        .maybeSingle();
      if (res.error) throw new Error(getMigrationHint(res.error.message));
      if (!res.data) throw new Error(`No user found with Vault ID ${code}.`);
      return res.data as ChatProfile;
    }

    const res = await fetch(`/api/chat/lookup?code=${encodeURIComponent(code)}`, {
      headers: { Authorization: `Bearer ${token || ''}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `No user found with Vault ID ${code}.`);
    return data.profile as ChatProfile;
  },

  async fetchMessages(
    user: VaultUser,
    token: string | null,
    useSupabase: boolean
  ): Promise<{
    messages: ChatMessage[];
    profiles: Record<string, ChatProfile>;
    onlineCodes: string[];
  }> {
    if (useSupabase) {
      const sb = getSupabase();
      const msgRes = await sb
        .from('chat_messages')
        .select('*')
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order('created_at', { ascending: true });
      if (msgRes.error) throw new Error(getMigrationHint(msgRes.error.message));

      const msgs = (msgRes.data || []) as ChatMessage[];
      const userIds = Array.from(
        new Set(msgs.flatMap((m) => [m.sender_id, m.recipient_id]).filter(Boolean))
      );

      const profiles: Record<string, ChatProfile> = {};
      if (userIds.length > 0) {
        const profRes = await sb
          .from('profiles')
          .select('id, vault_code, display_name')
          .in('id', userIds);
        if (!profRes.error && profRes.data) {
          for (const p of profRes.data as ChatProfile[]) {
            profiles[p.id] = p;
          }
        }
      }

      return { messages: msgs, profiles, onlineCodes: [] };
    }

    const res = await fetch('/api/chat/messages', {
      headers: { Authorization: `Bearer ${token || ''}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load messages.');
    return {
      messages: (data.messages || []) as ChatMessage[],
      profiles: (data.profiles || {}) as Record<string, ChatProfile>,
      onlineCodes: (data.onlineCodes || []) as string[],
    };
  },

  async sendMessage(
    params: {
      sender: VaultUser;
      recipientCode: string;
      recipientId: string;
      body: string;
    },
    token: string | null,
    useSupabase: boolean
  ): Promise<ChatMessage> {
    const cleanBody = params.body.trim();
    if (!cleanBody) throw new Error('Enter a message.');

    if (useSupabase) {
      const sb = getSupabase();
      const res = await sb
        .from('chat_messages')
        .insert({
          sender_id: params.sender.id,
          sender_code: params.sender.vault_code,
          recipient_id: params.recipientId,
          recipient_code: params.recipientCode,
          body: cleanBody,
        })
        .select('*')
        .single();
      if (res.error) throw new Error(getMigrationHint(res.error.message));
      return res.data as ChatMessage;
    }

    const res = await fetch('/api/chat/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token || ''}`,
      },
      body: JSON.stringify({
        recipientCode: params.recipientCode,
        body: cleanBody,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not send message.');
    return data.message as ChatMessage;
  },

  async uploadSharedFile(
    params: {
      sender: VaultUser;
      recipientId: string;
      fileName: string;
      mimeType: string;
      blob: Blob;
    },
    token: string | null,
    useSupabase: boolean
  ): Promise<ChatAttachment> {
    const cleanName = params.fileName.trim().slice(0, 120) || 'document';
    const mime = params.mimeType || params.blob.type || 'application/octet-stream';
    if (params.blob.size > 10 * 1024 * 1024) {
      throw new Error('Shared document must be 10 MB or smaller.');
    }

    if (useSupabase) {
      const sb = getSupabase();
      const safeName = cleanName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${params.sender.id}/shared/${params.recipientId}/${crypto.randomUUID()}-${safeName}`;
      const up = await sb.storage.from('documents').upload(path, params.blob, {
        upsert: false,
        contentType: mime,
      });
      if (up.error) throw new Error(up.error.message);

      const signed = await sb.storage
        .from('documents')
        .createSignedUrl(path, 60 * 60 * 24 * 30);

      return {
        name: cleanName,
        mime,
        size: params.blob.size,
        path,
        url: signed.data?.signedUrl || undefined,
      };
    }

    const bytes = new Uint8Array(await params.blob.arrayBuffer());
    const dataBase64 = bytesToBase64(bytes);
    const res = await fetch('/api/chat/attachments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token || ''}`,
      },
      body: JSON.stringify({
        recipientId: params.recipientId,
        name: cleanName,
        mime,
        dataBase64,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not share document.');
    return data.attachment as ChatAttachment;
  },

  async downloadSharedFile(
    attachment: ChatAttachment,
    token: string | null,
    useSupabase: boolean
  ): Promise<Blob> {
    if (useSupabase) {
      if (attachment.url) {
        try {
          const resp = await fetch(attachment.url);
          if (resp.ok) {
            return await resp.blob();
          }
        } catch {
          // Fall back to direct bucket download
        }
      }
      if (attachment.path) {
        const sb = getSupabase();
        const dl = await sb.storage.from('documents').download(attachment.path);
        if (!dl.error && dl.data) return dl.data;
        throw new Error(dl.error?.message || 'Could not download shared document.');
      }
      throw new Error('Shared document link is unavailable.');
    }

    if (!attachment.id) {
      throw new Error('Shared document attachment ID is missing.');
    }
    const res = await fetch(`/api/chat/attachments/${encodeURIComponent(attachment.id)}`, {
      headers: { Authorization: `Bearer ${token || ''}` },
    });
    if (!res.ok) {
      throw new Error('Could not download shared document.');
    }
    return await res.blob();
  },

  async updateVaultCode(
    user: VaultUser,
    rawCode: string,
    token: string | null,
    useSupabase: boolean
  ): Promise<ChatProfile> {
    const nextCode = normalizeVaultCode(rawCode);
    if (!isValidVaultCode(nextCode)) {
      throw new Error(
        'Vault ID must be 3–20 letters, numbers, or dashes after VLT- (e.g. VLT-SATISH-91).'
      );
    }

    if (useSupabase) {
      const sb = getSupabase();
      const conflict = await sb
        .from('profiles')
        .select('id')
        .eq('vault_code', nextCode)
        .neq('id', user.id)
        .maybeSingle();
      if (conflict.error) throw new Error(getMigrationHint(conflict.error.message));
      if (conflict.data) {
        throw new Error(`Vault ID ${nextCode} is already taken. Choose another.`);
      }

      const displayName = user.email.split('@')[0] || 'Vaultly User';
      const up = await sb
        .from('profiles')
        .upsert(
          {
            id: user.id,
            vault_code: nextCode,
            display_name: displayName,
          },
          { onConflict: 'id' }
        )
        .select('id, vault_code, display_name')
        .single();

      if (up.error) {
        if (/duplicate|unique|23505/i.test(up.error.message)) {
          throw new Error(`Vault ID ${nextCode} is already taken. Choose another.`);
        }
        throw new Error(getMigrationHint(up.error.message));
      }

      await sb.auth.updateUser({
        data: { ...(user.user_metadata || {}), vault_code: nextCode },
      });

      return up.data as ChatProfile;
    }

    const res = await fetch('/api/chat/profile/vault-code', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token || ''}`,
      },
      body: JSON.stringify({ vaultCode: nextCode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not update Vault ID.');
    return data.profile as ChatProfile;
  },

  subscribeRealtime(opts: {
    user: VaultUser;
    token: string | null;
    useSupabase: boolean;
    onMessage: (msg: ChatMessage, profiles?: Record<string, ChatProfile>) => void;
    onProfileUpdate?: (profile: ChatProfile) => void;
    onPresence: (onlineCodes: string[]) => void;
    onReconnect: () => void;
  }): () => void {
    if (opts.useSupabase) {
      const sb = getSupabase();
      let channel: RealtimeChannel | null = sb
        .channel(`vaultly-chat-${opts.user.id}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_messages' },
          (payload) => {
            const msg = payload.new as ChatMessage;
            if (msg.sender_id === opts.user.id || msg.recipient_id === opts.user.id) {
              opts.onMessage(msg);
            }
          }
        )
        .on('presence', { event: 'sync' }, () => {
          const state = channel?.presenceState() || {};
          const codes = Object.values(state)
            .flat()
            .map((item) => (item as { vault_code?: string }).vault_code)
            .filter((c): c is string => Boolean(c));
          opts.onPresence(Array.from(new Set(codes)));
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel?.track({ vault_code: opts.user.vault_code });
          }
        });

      return () => {
        if (channel) {
          void sb.removeChannel(channel);
          channel = null;
        }
      };
    }

    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed || !opts.token) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/chat`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        const isReconnect = attempt > 0;
        attempt = 0;
        ws?.send(JSON.stringify({ type: 'auth', token: opts.token }));
        if (isReconnect) {
          opts.onReconnect();
        }
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data || '{}'));
          if (parsed.type === 'chat:message' && parsed.message) {
            opts.onMessage(
              parsed.message as ChatMessage,
              parsed.profiles as Record<string, ChatProfile> | undefined
            );
          } else if (parsed.type === 'profile:update' && parsed.profile) {
            opts.onProfileUpdate?.(parsed.profile as ChatProfile);
          } else if (parsed.type === 'presence:update' && Array.isArray(parsed.onlineCodes)) {
            opts.onPresence(parsed.onlineCodes as string[]);
          }
        } catch {
          // Ignore invalid socket frame
        }
      };

      ws.onclose = () => {
        if (closed) return;
        attempt++;
        const delay = Math.min(5000, 1000 * attempt);
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  },
};
