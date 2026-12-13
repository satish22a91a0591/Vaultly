import type { RealtimeChannel } from '@supabase/supabase-js';
import type { ChatMessage, ChatProfile, VaultUser } from '../types/vaultly';
import { normalizeVaultCode } from '../utils/vaultId';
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
      const codes = Array.from(
        new Set(msgs.flatMap((m) => [m.sender_code, m.recipient_code]).filter(Boolean))
      );

      const profiles: Record<string, ChatProfile> = {};
      if (codes.length > 0) {
        const profRes = await sb
          .from('profiles')
          .select('id, vault_code, display_name')
          .in('vault_code', codes);
        if (!profRes.error && profRes.data) {
          for (const p of profRes.data as ChatProfile[]) {
            profiles[p.vault_code] = p;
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

  subscribeRealtime(opts: {
    user: VaultUser;
    token: string | null;
    useSupabase: boolean;
    onMessage: (msg: ChatMessage, profiles?: Record<string, ChatProfile>) => void;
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
