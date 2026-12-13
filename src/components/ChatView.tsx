import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, MessageSquare, Send, UserPlus } from 'lucide-react';
import type { ChatMessage, ChatProfile, VaultUser } from '../types/vaultly';
import { groupConversations, normalizeVaultCode } from '../utils/vaultId';

interface ChatViewProps {
  user: VaultUser;
  messages: ChatMessage[];
  profiles: Record<string, ChatProfile>;
  onlineCodes: string[];
  isDemo: boolean;
  chatError?: string | null;
  onLookupPartner: (code: string) => Promise<{ profile?: ChatProfile; error?: string }>;
  onSendMessage: (recipientCode: string, recipientId: string, body: string) => Promise<boolean>;
}

export const ChatView: React.FC<ChatViewProps> = ({
  user,
  messages,
  profiles,
  onlineCodes,
  isDemo,
  chatError,
  onLookupPartner,
  onSendMessage,
}) => {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [copied, setCopied] = useState(false);
  const [pendingPartner, setPendingPartner] = useState<ChatProfile | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const conversations = useMemo(
    () => groupConversations(messages, user.vault_code, profiles),
    [messages, user.vault_code, profiles]
  );

  useEffect(() => {
    if (!selectedCode && conversations.length > 0) {
      setSelectedCode(conversations[0].partnerCode);
    }
  }, [selectedCode, conversations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.partnerCode === selectedCode) || null,
    [conversations, selectedCode]
  );

  const activePartner: ChatProfile | null = useMemo(() => {
    if (activeConversation) {
      return {
        id: activeConversation.partnerId,
        vault_code: activeConversation.partnerCode,
        display_name: activeConversation.partnerName,
      };
    }
    if (pendingPartner && pendingPartner.vault_code === selectedCode) {
      return pendingPartner;
    }
    if (selectedCode && profiles[selectedCode]) {
      return profiles[selectedCode];
    }
    return null;
  }, [activeConversation, pendingPartner, selectedCode, profiles]);

  const activeMessages = activeConversation?.messages || [];

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeMessages.length, selectedCode]);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(user.vault_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    const normalized = normalizeVaultCode(lookupInput);
    if (!normalized) {
      setLookupError('Enter a Vault ID (e.g. VLT-PART-2002).');
      return;
    }
    if (normalized === user.vault_code) {
      setLookupError('Enter another user’s Vault ID — that one is yours.');
      return;
    }
    setLookupBusy(true);
    const result = await onLookupPartner(normalized);
    setLookupBusy(false);
    if (!result.profile) {
      setLookupError(
        result.error ||
          `No user found with Vault ID ${normalized}. Make sure they have signed in to Vaultly at least once.`
      );
      return;
    }
    setPendingPartner(result.profile);
    setSelectedCode(result.profile.vault_code);
    setLookupInput('');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePartner) return;
    setSendError('');
    const clean = draft.trim();
    if (!clean) return;
    setSending(true);
    const ok = await onSendMessage(activePartner.vault_code, activePartner.id, clean);
    setSending(false);
    if (ok) {
      setDraft('');
    } else {
      setSendError('Could not deliver message. Please try again.');
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <div className="space-y-4">
      {/* Identity & New Conversation Bar */}
      <div className="bg-white border border-[#edf0f7] rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">
              Your unique Vault ID
            </div>
            <div className="flex items-center gap-2 mt-1">
              <code className="font-mono-num text-sm sm:text-base font-bold text-[#101828] bg-[#f4f6fb] border border-[#e5e9f2] px-3 py-1 rounded-lg">
                {user.vault_code}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyId()}
                aria-label="Copy your Vault ID"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e5e9f2] text-xs font-bold text-[#101828] hover:border-[#cfd7e6] transition cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#079455]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleStartChat} className="flex flex-col sm:flex-row sm:items-center gap-2">
          <label htmlFor="chat-lookup-code" className="sr-only">
            Recipient Vault ID
          </label>
          <input
            id="chat-lookup-code"
            value={lookupInput}
            onChange={(e) => {
              setLookupInput(e.target.value);
              setLookupError('');
            }}
            placeholder={isDemo ? 'Enter Vault ID (e.g. VLT-PART-2002)' : 'Enter Vault ID (VLT-XXXX-XXXX)'}
            className="px-3.5 py-2 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] font-mono-num placeholder:font-sans focus:outline-none focus:bg-white focus:border-[#a5b4fc] w-full sm:w-[295px]"
          />
          <button
            type="submit"
            disabled={lookupBusy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_6px_16px_-6px_rgba(79,70,229,0.5)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lookupBusy ? 'Finding…' : 'Start chat'}</span>
          </button>
        </form>
      </div>

      {chatError && (
        <div
          role="alert"
          className="rounded-xl border border-[#fecdca] bg-[#fef3f2] px-4 py-3 text-xs font-semibold text-[#b42318]"
        >
          {chatError}
        </div>
      )}

      {lookupError && (
        <p role="alert" className="text-xs font-semibold text-[#d92d20] px-1">
          {lookupError}
        </p>
      )}

      {/* Two-Pane Messaging Workspace */}
      <div className="bg-white border border-[#edf0f7] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] grid grid-cols-1 md:grid-cols-[280px_1fr] min-h-[480px] overflow-hidden">
        {/* Conversation List */}
        <div className="border-b md:border-b-0 md:border-r border-[#edf0f7] flex flex-col">
          <div className="px-4 py-3.5 border-b border-[#edf0f7] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#101828]">Conversations</h2>
            <span className="text-xs font-semibold text-[#667085] tabular-nums">
              {conversations.length}
            </span>
          </div>

          <div className="divide-y divide-[#edf0f7] flex-1 overflow-y-auto">
            {pendingPartner && !conversations.some((c) => c.partnerCode === pendingPartner.vault_code) && (
              <button
                type="button"
                onClick={() => setSelectedCode(pendingPartner.vault_code)}
                className={`w-full text-left px-4 py-3.5 transition cursor-pointer ${
                  selectedCode === pendingPartner.vault_code
                    ? 'bg-[#eef2ff]'
                    : 'hover:bg-[#fafbff]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#101828] truncate">
                    {pendingPartner.display_name}
                  </span>
                  <span className="font-mono-num text-[11px] text-[#4149c8] font-semibold">
                    {pendingPartner.vault_code}
                  </span>
                </div>
                <div className="text-xs text-[#667085] mt-0.5 truncate">New conversation</div>
              </button>
            )}

            {conversations.length === 0 && !pendingPartner ? (
              <div className="p-6 text-center text-xs text-[#667085] leading-relaxed">
                No messages yet. Share your Vault ID above or enter another user’s Vault ID to start
                chatting.
              </div>
            ) : (
              conversations.map((convo) => {
                const isActive = selectedCode === convo.partnerCode;
                const isOnline = onlineCodes.includes(convo.partnerCode);
                return (
                  <button
                    key={convo.partnerCode}
                    type="button"
                    onClick={() => setSelectedCode(convo.partnerCode)}
                    className={`w-full text-left px-4 py-3.5 transition cursor-pointer ${
                      isActive ? 'bg-[#eef2ff]' : 'hover:bg-[#fafbff]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#101828] truncate">
                        {convo.partnerName}
                      </span>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          isOnline ? 'text-[#079455]' : 'text-[#667085]'
                        }`}
                      >
                        {isOnline ? 'Online' : 'Offline'}
                      </span>
                    </div>
                    <div className="font-mono-num text-[11px] text-[#4149c8] mt-0.5">
                      {convo.partnerCode}
                    </div>
                    <div className="text-xs text-[#667085] mt-1 truncate">{convo.lastMessage}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Message Thread */}
        <div className="flex flex-col min-h-[420px]">
          {activePartner ? (
            <>
              <div className="px-5 py-3.5 border-b border-[#edf0f7] flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#101828]">
                    {activePartner.display_name}
                  </div>
                  <div className="text-xs text-[#667085] flex items-center gap-2 mt-0.5">
                    <code className="font-mono-num text-[#4149c8] font-semibold">
                      {activePartner.vault_code}
                    </code>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        onlineCodes.includes(activePartner.vault_code)
                          ? 'text-[#079455] font-semibold'
                          : 'text-[#667085]'
                      }
                    >
                      {onlineCodes.includes(activePartner.vault_code)
                        ? 'Online now'
                        : 'Offline (delivered when connected)'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[420px] bg-[#fafbfe]">
                {activeMessages.length === 0 ? (
                  <div className="h-full min-h-[220px] grid place-items-center text-xs text-[#667085]">
                    Send a message to start your conversation with {activePartner.display_name}.
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isMine = msg.sender_code === user.vault_code;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words ${
                            isMine
                              ? 'bg-[#4f46e5] text-white rounded-br-sm'
                              : 'bg-white border border-[#e7ebf3] text-[#101828] rounded-bl-sm'
                          }`}
                        >
                          {msg.body}
                        </div>
                        <span className="text-[11px] text-[#667085] mt-1 px-1 tabular-nums">
                          {isMine ? 'You' : activePartner.display_name} · {formatTime(msg.created_at)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3.5 border-t border-[#edf0f7] bg-white flex items-center gap-2"
              >
                <label htmlFor="chat-message-input" className="sr-only">
                  Write a message
                </label>
                <input
                  id="chat-message-input"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setSendError('');
                  }}
                  maxLength={2000}
                  placeholder={`Message ${activePartner.display_name}…`}
                  className="flex-1 px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_6px_16px_-6px_rgba(79,70,229,0.5)] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{sending ? 'Sending…' : 'Send'}</span>
                </button>
              </form>
              {sendError && (
                <p role="alert" className="px-4 pb-2 text-xs font-semibold text-[#d92d20]">
                  {sendError}
                </p>
              )}
            </>
          ) : (
            <div className="flex-1 grid place-items-center p-8 text-center">
              <div className="max-w-xs">
                <MessageSquare
                  className="w-8 h-8 text-[#94a3b8] mx-auto mb-2.5"
                  aria-hidden="true"
                />
                <div className="text-sm font-bold text-[#101828]">Select or start a chat</div>
                <p className="text-xs text-[#667085] mt-1 leading-relaxed">
                  Enter another user’s Vault ID above to send real-time messages.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
