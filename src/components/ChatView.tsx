import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  MailCheck,
  MessageSquare,
  Paperclip,
  Pencil,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ChatAttachment,
  ChatMessage,
  ChatProfile,
  VaultDocument,
  VaultUser,
} from '../types/vaultly';
import {
  formatBytes,
  groupConversations,
  isValidVaultCode,
  normalizeVaultCode,
  parseChatMessageBody,
} from '../utils/vaultId';
import { Avatar } from './Avatar';
import { ShareDocumentModal } from './ShareDocumentModal';

interface ChatViewProps {
  user: VaultUser;
  docs: VaultDocument[];
  messages: ChatMessage[];
  profiles: Record<string, ChatProfile>;
  onlineCodes: string[];
  lastReadByPartner: Record<string, string>;
  initialSelectedPartnerId?: string | null;
  isDemo: boolean;
  chatError?: string | null;
  onLookupPartner: (code: string) => Promise<{ profile?: ChatProfile; error?: string }>;
  onSendMessage: (recipientCode: string, recipientId: string, body: string) => Promise<boolean>;
  onShareExistingDoc: (
    doc: VaultDocument,
    recipientCode: string,
    recipientId: string,
    caption: string
  ) => Promise<boolean>;
  onShareDeviceFile: (
    file: File,
    recipientCode: string,
    recipientId: string,
    caption: string
  ) => Promise<boolean>;
  onViewAttachment: (attachment: ChatAttachment) => Promise<void>;
  onDownloadAttachment: (attachment: ChatAttachment) => Promise<void>;
  onUpdateVaultCode: (newCode: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenProfile: () => void;
  onMarkPartnerRead: (partnerId: string, upToIso: string) => void;
  onMarkPartnerUnread: (partnerId: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  user,
  docs,
  messages,
  profiles,
  onlineCodes,
  lastReadByPartner,
  initialSelectedPartnerId = null,
  isDemo,
  chatError,
  onLookupPartner,
  onSendMessage,
  onShareExistingDoc,
  onShareDeviceFile,
  onViewAttachment,
  onDownloadAttachment,
  onUpdateVaultCode,
  onOpenProfile,
  onMarkPartnerRead,
  onMarkPartnerUnread,
}) => {
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(
    initialSelectedPartnerId
  );
  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  const [editingId, setEditingId] = useState(false);
  const [editIdInput, setEditIdInput] = useState(user.vault_code);
  const [editIdError, setEditIdError] = useState('');
  const [editIdBusy, setEditIdBusy] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pendingPartner, setPendingPartner] = useState<ChatProfile | null>(null);
  const initializedSelectionRef = useRef(false);
  const threadEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialSelectedPartnerId) {
      initializedSelectionRef.current = true;
      setSelectedPartnerId(initialSelectedPartnerId);
    }
  }, [initialSelectedPartnerId]);

  const conversations = useMemo(
    () => groupConversations(messages, user.id, profiles, lastReadByPartner),
    [messages, user.id, profiles, lastReadByPartner]
  );

  // Only auto-open the first conversation on initial render if there are no unread threads waiting.
  useEffect(() => {
    if (initializedSelectionRef.current) return;
    if (conversations.length === 0) return;
    initializedSelectionRef.current = true;
    const hasUnread = conversations.some((c) => c.unreadCount > 0);
    if (!hasUnread && !selectedPartnerId) {
      setSelectedPartnerId(conversations[0].partnerId);
    }
  }, [conversations, selectedPartnerId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.partnerId === selectedPartnerId) || null,
    [conversations, selectedPartnerId]
  );

  // When actively viewing a conversation, mark newly arriving messages in that thread read.
  useEffect(() => {
    if (!activeConversation) return;
    if (activeConversation.unreadCount > 0 && activeConversation.lastMessageAt) {
      onMarkPartnerRead(activeConversation.partnerId, activeConversation.lastMessageAt);
    }
  }, [activeConversation, onMarkPartnerRead]);

  const activePartner: ChatProfile | null = useMemo(() => {
    if (activeConversation) {
      return {
        id: activeConversation.partnerId,
        vault_code: activeConversation.partnerCode,
        display_name: activeConversation.partnerName,
        avatar_url: activeConversation.partnerAvatar ?? null,
      };
    }
    if (pendingPartner && pendingPartner.id === selectedPartnerId) {
      return pendingPartner;
    }
    if (selectedPartnerId && profiles[selectedPartnerId]) {
      return profiles[selectedPartnerId];
    }
    return null;
  }, [activeConversation, pendingPartner, selectedPartnerId, profiles]);

  const activeMessages = activeConversation?.messages || [];

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeMessages.length, selectedPartnerId]);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(user.vault_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleOpenEditId = () => {
    setEditIdInput(user.vault_code);
    setEditIdError('');
    setEditingId(true);
  };

  const handleSaveEditId = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditIdError('');
    const normalized = normalizeVaultCode(editIdInput);
    if (!isValidVaultCode(normalized)) {
      setEditIdError('Use 3–20 letters, numbers, or dashes after VLT- (e.g. VLT-SATISH-91).');
      return;
    }
    if (normalized === user.vault_code) {
      setEditingId(false);
      return;
    }
    setEditIdBusy(true);
    const res = await onUpdateVaultCode(normalized);
    setEditIdBusy(false);
    if (!res.ok) {
      setEditIdError(res.error || 'Could not update Vault ID.');
      return;
    }
    setEditingId(false);
  };

  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    const normalized = normalizeVaultCode(lookupInput);
    if (!normalized || !isValidVaultCode(normalized)) {
      setLookupError('Enter a valid Vault ID (e.g. VLT-PART-2002).');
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
    setSelectedPartnerId(result.profile.id);
    const existing = conversations.find((c) => c.partnerId === result.profile!.id);
    if (existing && existing.unreadCount > 0) {
      onMarkPartnerRead(existing.partnerId, existing.lastMessageAt);
    }
    setLookupInput('');
  };

  const handleSelectConversation = (partnerId: string, lastMessageAt: string) => {
    initializedSelectionRef.current = true;
    setSelectedPartnerId(partnerId);
    onMarkPartnerRead(partnerId, lastMessageAt);
  };

  const handleMarkUnread = (partnerId: string) => {
    initializedSelectionRef.current = true;
    onMarkPartnerUnread(partnerId);
    setSelectedPartnerId(null);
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
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <Avatar name={user.display_name || user.email} src={user.avatar_url} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-[#101828] truncate">
                {user.display_name}
              </span>
              <button
                type="button"
                onClick={onOpenProfile}
                className="text-xs font-bold text-[#4149c8] hover:underline cursor-pointer whitespace-nowrap"
              >
                Edit profile
              </button>
            </div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#667085] mt-0.5">
              Your unique Vault ID
            </div>

            {!editingId ? (
              <div className="flex flex-wrap items-center gap-2 mt-1">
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
              <button
                type="button"
                onClick={handleOpenEditId}
                aria-label="Edit your Vault ID"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e5e9f2] text-xs font-bold text-[#4149c8] bg-[#f8f9ff] hover:border-[#c7d2fe] transition cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit ID</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSaveEditId}
              className="mt-1.5 flex flex-wrap items-center gap-2"
            >
              <label htmlFor="chat-edit-vault-id" className="sr-only">
                Custom Vault ID
              </label>
              <input
                id="chat-edit-vault-id"
                value={editIdInput}
                onChange={(e) => {
                  setEditIdInput(e.target.value);
                  setEditIdError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingId(false);
                }}
                maxLength={24}
                placeholder="e.g. VLT-SATISH-91"
                className="px-3 py-1.5 bg-[#f9fafc] border border-[#a5b4fc] rounded-lg text-sm text-[#101828] font-mono-num uppercase focus:outline-none focus:bg-white w-52"
                autoFocus
              />
              <button
                type="submit"
                disabled={editIdBusy}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-[#4f46e5] hover:bg-[#4338ca] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{editIdBusy ? 'Saving…' : 'Save'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(false);
                  setEditIdError('');
                }}
                aria-label="Cancel editing Vault ID"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e5e9f2] text-xs font-bold text-[#475467] hover:text-[#101828] cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </button>
            </form>
          )}

          {editIdError && (
            <p role="alert" className="text-xs font-semibold text-[#d92d20] mt-1.5">
              {editIdError}
            </p>
          )}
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
            placeholder={
              isDemo ? 'Enter Vault ID (e.g. VLT-PART-2002)' : 'Enter Vault ID (VLT-XXXX-XXXX)'
            }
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
      <div className="bg-white border border-[#edf0f7] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] grid grid-cols-1 md:grid-cols-[290px_1fr] min-h-[480px] overflow-hidden">
        {/* Conversation List */}
        <div className="border-b md:border-b-0 md:border-r border-[#edf0f7] flex flex-col">
          <div className="px-4 py-3.5 border-b border-[#edf0f7] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#101828]">Conversations</h2>
            <span className="text-xs font-semibold text-[#667085] tabular-nums">
              {conversations.length}
            </span>
          </div>

          <div className="divide-y divide-[#edf0f7] flex-1 overflow-y-auto">
            {pendingPartner &&
              !conversations.some((c) => c.partnerId === pendingPartner.id) && (
                <button
                  type="button"
                  onClick={() => setSelectedPartnerId(pendingPartner.id)}
                  className={`w-full text-left px-4 py-3.5 transition cursor-pointer flex items-start gap-3 ${
                    selectedPartnerId === pendingPartner.id
                      ? 'bg-[#eef2ff]'
                      : 'hover:bg-[#fafbff]'
                  }`}
                >
                  <Avatar
                    name={pendingPartner.display_name}
                    src={pendingPartner.avatar_url}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#101828] truncate">
                        {pendingPartner.display_name}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#4149c8] font-semibold shrink-0">
                        {pendingPartner.vault_code}
                      </span>
                    </div>
                    <div className="text-xs text-[#667085] mt-0.5 truncate">New conversation</div>
                  </div>
                </button>
              )}

            {conversations.length === 0 && !pendingPartner ? (
              <div className="p-6 text-center text-xs text-[#667085] leading-relaxed">
                No messages yet. Share your Vault ID above or enter another user’s Vault ID to
                start chatting.
              </div>
            ) : (
              conversations.map((convo) => {
                const isActive = selectedPartnerId === convo.partnerId;
                const isOnline = onlineCodes.includes(convo.partnerCode);
                const isUnread = convo.unreadCount > 0;
                return (
                  <button
                    key={convo.partnerId}
                    type="button"
                    onClick={() => handleSelectConversation(convo.partnerId, convo.lastMessageAt)}
                    data-unread={isUnread ? 'true' : 'false'}
                    className={`w-full text-left px-4 py-3.5 transition cursor-pointer flex items-start gap-3 ${
                      isActive
                        ? 'bg-[#eef2ff]'
                        : isUnread
                          ? 'bg-[#f5f7ff] hover:bg-[#eef2ff]/80'
                          : 'hover:bg-[#fafbff]'
                    }`}
                  >
                    <Avatar name={convo.partnerName} src={convo.partnerAvatar} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm truncate ${
                            isUnread
                              ? 'font-extrabold text-[#101828]'
                              : 'font-semibold text-[#101828]'
                          }`}
                        >
                          {convo.partnerName}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isUnread && (
                            <span
                              aria-label={`${convo.unreadCount} unread messages`}
                              className="px-1.5 min-w-[20px] h-5 rounded-md bg-[#4f46e5] text-white text-[11px] font-bold grid place-items-center tabular-nums"
                            >
                              {convo.unreadCount}
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-semibold ${
                              isOnline ? 'text-[#079455]' : 'text-[#667085]'
                            }`}
                          >
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                        </div>
                      </div>
                      <div className="font-mono-num text-[11px] text-[#4149c8] mt-0.5 truncate">
                        {convo.partnerCode}
                      </div>
                      <div
                        className={`text-xs mt-1 truncate ${
                          isUnread ? 'font-bold text-[#101828]' : 'font-normal text-[#667085]'
                        }`}
                      >
                        {convo.lastMessage}
                      </div>
                    </div>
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
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={activePartner.display_name}
                    src={activePartner.avatar_url}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#101828] truncate">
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

                {activeConversation && activeConversation.messages.some((m) => m.sender_id !== user.id) && (
                  <button
                    type="button"
                    onClick={() => handleMarkUnread(activePartner.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#e5e9f2] text-xs font-semibold text-[#475467] hover:text-[#101828] hover:border-[#cfd7e6] transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <MailCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mark unread</span>
                  </button>
                )}
              </div>

              <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[420px] bg-[#fafbfe]">
                {activeMessages.length === 0 ? (
                  <div className="h-full min-h-[220px] grid place-items-center text-xs text-[#667085]">
                    Send a message to start your conversation with {activePartner.display_name}.
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isMine = msg.sender_id === user.id;
                    const parsed = parseChatMessageBody(msg.body);
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words ${
                            isMine
                              ? 'bg-[#4f46e5] text-white rounded-br-sm'
                              : 'bg-white border border-[#e7ebf3] text-[#101828] rounded-bl-sm'
                          }`}
                        >
                          {parsed.attachment && (
                            <div
                              className={`rounded-xl p-2.5 border ${
                                isMine
                                  ? 'bg-white/15 border-white/25 text-white'
                                  : 'bg-[#f8f9ff] border-[#e0e5ff] text-[#101828]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText
                                  className={`w-4 h-4 shrink-0 ${
                                    isMine ? 'text-white' : 'text-[#4f46e5]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold truncate">
                                    {parsed.attachment.name}
                                  </div>
                                  <div
                                    className={`text-[11px] tabular-nums ${
                                      isMine ? 'text-white/80' : 'text-[#667085]'
                                    }`}
                                  >
                                    {formatBytes(parsed.attachment.size)}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 mt-2">
                                <button
                                  type="button"
                                  onClick={() => void onViewAttachment(parsed.attachment!)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                    isMine
                                      ? 'bg-white text-[#4149c8] hover:bg-[#eef2ff]'
                                      : 'bg-white border border-[#e0e5ff] text-[#101828] hover:border-[#c7d2fe]'
                                  }`}
                                >
                                  <Eye className="w-3 h-3" aria-hidden="true" />
                                  <span>View</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDownloadAttachment(parsed.attachment!)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                    isMine
                                      ? 'bg-white/20 text-white hover:bg-white/30'
                                      : 'bg-white border border-[#e0e5ff] text-[#4149c8] hover:border-[#c7d2fe]'
                                  }`}
                                >
                                  <Download className="w-3 h-3" aria-hidden="true" />
                                  <span>Download</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {parsed.text && (
                            <div className={parsed.attachment ? 'mt-2' : ''}>{parsed.text}</div>
                          )}
                        </div>
                        <span className="text-[11px] text-[#667085] mt-1 px-1 tabular-nums">
                          {isMine ? 'You' : activePartner.display_name} ·{' '}
                          {formatTime(msg.created_at)}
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
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  aria-label="Share document"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#e5e9f2] bg-[#f9fafc] hover:bg-[#eef2ff] hover:border-[#c7d2fe] text-xs font-bold text-[#4149c8] transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Paperclip className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Share doc</span>
                </button>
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
                  className="flex-1 min-w-0 px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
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
                  Click any conversation on the left or enter another user’s Vault ID above to
                  send real-time messages.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <ShareDocumentModal
        open={shareOpen && Boolean(activePartner)}
        docs={docs}
        fixedPartner={activePartner}
        myVaultCode={user.vault_code}
        initialCaption={draft}
        onShareExistingDoc={async (doc, partner, caption) => {
          const ok = await onShareExistingDoc(doc, partner.vault_code, partner.id, caption);
          if (ok) setDraft('');
          return ok;
        }}
        onShareDeviceFile={async (file, partner, caption) => {
          const ok = await onShareDeviceFile(file, partner.vault_code, partner.id, caption);
          if (ok) setDraft('');
          return ok;
        }}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
};
