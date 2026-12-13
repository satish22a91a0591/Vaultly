import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { AuthView } from './components/AuthView';
import { Avatar } from './components/Avatar';
import { ChatView } from './components/ChatView';
import { DashboardView } from './components/DashboardView';
import { DocumentsView } from './components/DocumentsView';
import { LedgerView } from './components/LedgerView';
import {
  ChangePasswordModal,
  ConfirmModal,
  PreviewModal,
  UnlockModal,
  type ConfirmDialogState,
} from './components/Modals';
import { PeopleView } from './components/PeopleView';
import { ProfileModal } from './components/ProfileModal';
import { ReportsView } from './components/ReportsView';
import { Sidebar } from './components/Sidebar';
import { ShareDocumentModal } from './components/ShareDocumentModal';
import { chatApi } from './services/chatService';
import {
  isSupabaseConfigured,
  rewrapVaultPassword,
  unlockKeysForUser,
  vaultApi,
  type VaultKeys,
} from './services/vaultService';
import type {
  ChatAttachment,
  ChatMessage,
  ChatProfile,
  LedgerEntry,
  PageId,
  VaultDocument,
  VaultUser,
} from './types/vaultly';
import { getDownloadMimeType, getPreviewMimeType } from './utils/crypto';
import {
  cleanDocumentName,
  computePeopleData,
  computeStats,
  formatMoney,
  type NewEntryPayload,
} from './utils/ledger';
import {
  encodeChatDocumentMessage,
  groupConversations,
  mergeUniqueMessages,
} from './utils/vaultId';

const PAGE_TITLES: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Your financial snapshot' },
  ledger: { title: 'Ledger', subtitle: 'Credits, debits and running balance' },
  people: { title: 'People', subtitle: 'Who owes you and what you owe' },
  documents: { title: 'Documents', subtitle: 'Your private document vault' },
  reports: { title: 'Reports', subtitle: 'Understand your money flow' },
  chat: { title: 'Chat', subtitle: 'Communicate directly using unique Vault IDs' },
};

export default function App() {
  const [user, setUser] = useState<VaultUser | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [booting, setBooting] = useState(true);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);

  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [personFilter, setPersonFilter] = useState<string | null>(null);
  const [acctFilter, setAcctFilter] = useState(false);
  const [focusPersonTrigger, setFocusPersonTrigger] = useState(0);
  const [uploading, setUploading] = useState(false);

  const [vaultKeys, setVaultKeys] = useState<VaultKeys | null>(null);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const unlockResolverRef = useRef<((keys: VaultKeys | null) => void) | null>(null);

  const [preview, setPreview] = useState<{
    url: string;
    kind: 'image' | 'frame';
    title: string;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const [chatToken, setChatToken] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatProfiles, setChatProfiles] = useState<Record<string, ChatProfile>>({});
  const [onlineCodes, setOnlineCodes] = useState<string[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastReadByPartner, setLastReadByPartner] = useState<Record<string, string>>({});
  const [shareModalDoc, setShareModalDoc] = useState<VaultDocument | null>(null);
  const [chatTargetPartnerId, setChatTargetPartnerId] = useState<string | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [requireProfileName, setRequireProfileName] = useState(false);

  useEffect(() => {
    if (activePage !== 'chat' && chatTargetPartnerId) {
      setChatTargetPartnerId(null);
    }
  }, [activePage, chatTargetPartnerId]);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const closePreview = useCallback(() => {
    setPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const refreshData = useCallback(
    async (demoMode: boolean) => {
      try {
        const data = await vaultApi.loadData(demoMode);
        setEntries(data.entries);
        setDocs(data.docs);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load vault data.', 'error');
      }
    },
    [showToast]
  );

  const startDemoSession = useCallback(
    async (emailOverride?: string) => {
      const demoUser = await vaultApi.startDemoSession(emailOverride);
      setIsDemo(true);
      setUser(demoUser);
      await refreshData(true);
    },
    [refreshData]
  );

  const isDemoRef = useRef(isDemo);
  useEffect(() => {
    isDemoRef.current = isDemo;
  }, [isDemo]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const workspaceEmail = params.get('workspace') || undefined;

    (async () => {
      if (autostart) {
        await startDemoSession(workspaceEmail);
        if (active) setBooting(false);
        return;
      }
      const { user: initialUser, isDemo: demo } = await vaultApi.getInitialSession();
      if (!active) return;
      if (initialUser) {
        setUser(initialUser);
        setIsDemo(demo);
        if (!demo && !initialUser.user_metadata?.display_name) {
          setRequireProfileName(true);
          setProfileModalOpen(true);
        }
        await refreshData(demo);
      }
      setBooting(false);
    })();

    const unsubscribe = vaultApi.onAuthChange((signedIn) => {
      if (!signedIn && !isDemoRef.current) {
        setVaultKeys(null);
        setUser(null);
        setEntries([]);
        setDocs([]);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshData, startDemoSession]);

  const ensureVaultKeys = useCallback((): Promise<VaultKeys | null> => {
    if (vaultKeys) return Promise.resolve(vaultKeys);
    return new Promise((resolve) => {
      unlockResolverRef.current = resolve;
      setUnlockModalOpen(true);
    });
  }, [vaultKeys]);

  const handleUnlockAttempt = async (password: string): Promise<string | null> => {
    if (!user) return 'No active user session.';
    const valid = await vaultApi.verifyPassword(user.email, password, isDemo);
    if (!valid) return 'Wrong password. Please try again.';

    const unlocked = await unlockKeysForUser(user, password, isDemo);
    if (unlocked.error || !unlocked.keys) {
      return unlocked.error || 'Could not unlock your document vault.';
    }

    if (unlocked.updatedMeta) {
      setUser({ ...user, user_metadata: unlocked.updatedMeta });
    }
    setVaultKeys(unlocked.keys);
    setUnlockModalOpen(false);
    const resolver = unlockResolverRef.current;
    unlockResolverRef.current = null;
    resolver?.(unlocked.keys);
    return null;
  };

  const handleUnlockCancel = () => {
    setUnlockModalOpen(false);
    const resolver = unlockResolverRef.current;
    unlockResolverRef.current = null;
    resolver?.(null);
  };

  useEffect(() => {
    if (!user) {
      setChatToken(null);
      setChatMessages([]);
      setChatProfiles({});
      setOnlineCodes([]);
      setChatError(null);
      setLastReadByPartner({});
      return;
    }

    try {
      const savedRead = localStorage.getItem(`vaultly_chat_read_v1_${user.id}`);
      setLastReadByPartner(savedRead ? (JSON.parse(savedRead) as Record<string, string>) : {});
    } catch {
      setLastReadByPartner({});
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    const useSupabase = isSupabaseConfigured && !isDemo;

    (async () => {
      try {
        setChatError(null);
        const session = await chatApi.initSession(user, useSupabase);
        if (cancelled) return;

        const nextId = !useSupabase && session.profile.id ? session.profile.id : user.id;
        const nextCode =
          session.profile.vault_code && session.profile.vault_code !== user.vault_code
            ? session.profile.vault_code
            : user.vault_code;
        const nextDisplayName = session.profile.display_name || user.display_name;
        const nextAvatar =
          session.profile.avatar_url !== undefined
            ? session.profile.avatar_url
            : user.avatar_url ?? null;

        const effectiveUser: VaultUser =
          nextId !== user.id ||
          nextCode !== user.vault_code ||
          nextDisplayName !== user.display_name ||
          nextAvatar !== (user.avatar_url ?? null)
            ? {
                ...user,
                id: nextId,
                vault_code: nextCode,
                display_name: nextDisplayName,
                avatar_url: nextAvatar,
                user_metadata: {
                  ...user.user_metadata,
                  vault_code: nextCode,
                  display_name: nextDisplayName,
                  avatar_url: nextAvatar,
                },
              }
            : user;

        if (effectiveUser !== user) {
          setUser(effectiveUser);
        }

        setChatToken(session.token);

        const initial = await chatApi.fetchMessages(effectiveUser, session.token, useSupabase);
        if (cancelled) return;
        setChatMessages(initial.messages);
        setChatProfiles((prev) => ({
          ...prev,
          ...initial.profiles,
          [effectiveUser.id]: session.profile,
        }));
        setOnlineCodes(initial.onlineCodes);

        unsubscribe = chatApi.subscribeRealtime({
          user: effectiveUser,
          token: session.token,
          useSupabase,
          onMessage: (msg, incomingProfiles) => {
            setChatMessages((prev) => mergeUniqueMessages(prev, msg));
            if (incomingProfiles) {
              setChatProfiles((prev) => ({ ...prev, ...incomingProfiles }));
            }
          },
          onProfileUpdate: (updatedProfile) => {
            setChatProfiles((prev) => ({
              ...prev,
              [updatedProfile.id]: updatedProfile,
            }));
            setUser((prev) =>
              prev && prev.id === updatedProfile.id
                ? {
                    ...prev,
                    vault_code: updatedProfile.vault_code,
                    display_name: updatedProfile.display_name,
                    avatar_url: updatedProfile.avatar_url ?? null,
                    user_metadata: {
                      ...prev.user_metadata,
                      vault_code: updatedProfile.vault_code,
                      display_name: updatedProfile.display_name,
                      avatar_url: updatedProfile.avatar_url ?? null,
                    },
                  }
                : prev
            );
          },
          onPresence: (codes) => {
            setOnlineCodes(codes);
          },
          onReconnect: () => {
            void chatApi
              .fetchMessages(effectiveUser, session.token, useSupabase)
              .then((res) => {
                if (cancelled) return;
                setChatMessages(res.messages);
                setChatProfiles((prev) => ({ ...prev, ...res.profiles }));
                setOnlineCodes(res.onlineCodes);
              })
              .catch(() => {});
          },
        });
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Chat connection unavailable.';
          setChatError(msg);
          showToast(msg, 'error');
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [user?.id, user?.email, isDemo, showToast]);

  const handleSignIn = async (
    email: string,
    password: string,
    isSignUp: boolean,
    fullName?: string,
    avatarUrl?: string | null
  ): Promise<string | null> => {
    if (!isSupabaseConfigured) {
      const localRes = await vaultApi.startLocalUserSession(email, password, fullName, avatarUrl);
      setIsDemo(true);
      setVaultKeys(localRes.keys);
      setUser(localRes.user);
      setRequireProfileName(false);
      setProfileModalOpen(false);
      await refreshData(true);
      return null;
    }

    const res = await vaultApi.signIn(email, password, isSignUp, fullName, avatarUrl);
    if (res.error) return res.error;
    if (res.notice) return res.notice;
    if (!res.user) return 'Unable to sign in.';

    const unlocked = await unlockKeysForUser(res.user, password, false);
    if (unlocked.error || !unlocked.keys) {
      await vaultApi.signOut(false);
      return unlocked.error || 'Could not unlock your document vault.';
    }

    const nextUser = unlocked.updatedMeta
      ? { ...res.user, user_metadata: unlocked.updatedMeta }
      : res.user;
    setIsDemo(false);
    setVaultKeys(unlocked.keys);
    setUser(nextUser);
    if (!nextUser.user_metadata?.display_name) {
      setRequireProfileName(true);
      setProfileModalOpen(true);
    } else {
      setRequireProfileName(false);
      setProfileModalOpen(false);
    }
    await refreshData(false);
    return null;
  };

  const handleSignOut = async () => {
    closePreview();
    setVaultKeys(null);
    await vaultApi.signOut(isDemo);
    setUser(null);
    setIsDemo(false);
    setEntries([]);
    setDocs([]);
    setChatToken(null);
    setChatMessages([]);
    setChatProfiles({});
    setOnlineCodes([]);
    setChatError(null);
    setLastReadByPartner({});
    setProfileModalOpen(false);
    setRequireProfileName(false);
    setPersonFilter(null);
    setAcctFilter(false);
    setActivePage('dashboard');
  };

  const handleLookupPartner = async (
    code: string
  ): Promise<{ profile?: ChatProfile; error?: string }> => {
    if (!user) return { error: 'Please sign in first.' };
    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const profile = await chatApi.lookupByCode(code, chatToken, useSupabase);
      setChatProfiles((prev) => ({ ...prev, [profile.id]: profile }));
      return { profile };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : `No user found with Vault ID ${code}.`,
      };
    }
  };

  const handleUpdateVaultCode = async (
    newCode: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!user) return { ok: false, error: 'Please sign in first.' };
    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const updated = await chatApi.updateVaultCode(user, newCode, chatToken, useSupabase);
      if (isDemo) {
        vaultApi.saveDemoVaultCode(updated.vault_code);
      }
      setUser((prev) =>
        prev
          ? {
              ...prev,
              vault_code: updated.vault_code,
              user_metadata: {
                ...prev.user_metadata,
                vault_code: updated.vault_code,
              },
            }
          : prev
      );
      setChatProfiles((prev) => ({ ...prev, [updated.id]: updated }));
      showToast(`Vault ID updated to ${updated.vault_code}.`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not update Vault ID.',
      };
    }
  };

  const handleSaveProfile = async (
    displayName: string,
    avatarUrl: string | null
  ): Promise<string | null> => {
    if (!user) return 'Please sign in first.';
    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const updated = await chatApi.updateProfile(
        user,
        { displayName, avatarUrl },
        chatToken,
        useSupabase
      );
      if (isDemo) {
        vaultApi.saveDemoProfile(updated.display_name, updated.avatar_url ?? null);
      }
      setUser((prev) =>
        prev
          ? {
              ...prev,
              display_name: updated.display_name,
              avatar_url: updated.avatar_url ?? null,
              user_metadata: {
                ...prev.user_metadata,
                display_name: updated.display_name,
                avatar_url: updated.avatar_url ?? null,
              },
            }
          : prev
      );
      setChatProfiles((prev) => ({ ...prev, [updated.id]: updated }));
      setRequireProfileName(false);
      showToast('Profile updated.');
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not update profile.';
    }
  };

  const handleMarkPartnerRead = useCallback(
    (partnerId: string, upToIso: string) => {
      if (!user) return;
      setLastReadByPartner((prev) => {
        if (prev[partnerId] && prev[partnerId] >= upToIso) {
          return prev;
        }
        const next = { ...prev, [partnerId]: upToIso };
        try {
          localStorage.setItem(`vaultly_chat_read_v1_${user.id}`, JSON.stringify(next));
        } catch {
          // Ignore storage quota issues
        }
        return next;
      });
    },
    [user]
  );

  const handleMarkPartnerUnread = useCallback(
    (partnerId: string) => {
      if (!user) return;
      const incoming = chatMessages.filter(
        (m) => m.sender_id === partnerId && m.recipient_id === user.id
      );
      if (incoming.length === 0) return;
      const latestIncoming = incoming[incoming.length - 1];
      const beforeLatest = new Date(Date.parse(latestIncoming.created_at) - 1).toISOString();
      setLastReadByPartner((prev) => {
        const next = { ...prev, [partnerId]: beforeLatest };
        try {
          localStorage.setItem(`vaultly_chat_read_v1_${user.id}`, JSON.stringify(next));
        } catch {
          // Ignore storage quota issues
        }
        return next;
      });
    },
    [user, chatMessages]
  );

  const handleSendMessage = async (
    recipientCode: string,
    recipientId: string,
    body: string
  ): Promise<boolean> => {
    if (!user) return false;
    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const saved = await chatApi.sendMessage(
        {
          sender: user,
          recipientCode,
          recipientId,
          body,
        },
        chatToken,
        useSupabase
      );
      setChatMessages((prev) => mergeUniqueMessages(prev, saved));
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message.', 'error');
      return false;
    }
  };

  const handleShareExistingDocToChat = async (
    doc: VaultDocument,
    recipientCode: string,
    recipientId: string,
    caption: string
  ): Promise<boolean> => {
    if (!user) return false;
    const keys = await ensureVaultKeys();
    if (!keys) return false;
    const useSupabase = isSupabaseConfigured && !isDemo;

    try {
      const plain = await vaultApi.downloadAndDecrypt(doc.path, keys, isDemo);
      const cleanName = cleanDocumentName(doc.name) || 'document';
      const mimeType = getDownloadMimeType(doc.name);
      const typedBlob = new Blob([await plain.arrayBuffer()], { type: mimeType });

      const attachment = await chatApi.uploadSharedFile(
        {
          sender: user,
          recipientId,
          fileName: cleanName,
          mimeType,
          blob: typedBlob,
        },
        chatToken,
        useSupabase
      );

      const encoded = encodeChatDocumentMessage(attachment, caption);
      const saved = await chatApi.sendMessage(
        {
          sender: user,
          recipientCode,
          recipientId,
          body: encoded,
        },
        chatToken,
        useSupabase
      );
      setChatMessages((prev) => mergeUniqueMessages(prev, saved));
      showToast(`Shared ${cleanName}.`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share document.', 'error');
      return false;
    }
  };

  const handleShareDeviceFileToChat = async (
    file: File,
    recipientCode: string,
    recipientId: string,
    caption: string
  ): Promise<boolean> => {
    if (!user) return false;
    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const mimeType = file.type || getDownloadMimeType(file.name);
      const attachment = await chatApi.uploadSharedFile(
        {
          sender: user,
          recipientId,
          fileName: file.name,
          mimeType,
          blob: file,
        },
        chatToken,
        useSupabase
      );
      const encoded = encodeChatDocumentMessage(attachment, caption);
      const saved = await chatApi.sendMessage(
        {
          sender: user,
          recipientCode,
          recipientId,
          body: encoded,
        },
        chatToken,
        useSupabase
      );
      setChatMessages((prev) => mergeUniqueMessages(prev, saved));
      showToast(`Shared ${file.name}.`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share file.', 'error');
      return false;
    }
  };

  const handleViewChatAttachment = async (attachment: ChatAttachment) => {
    const safeMime =
      getPreviewMimeType(attachment.name) ||
      (attachment.mime &&
      attachment.mime !== 'image/svg+xml' &&
      attachment.mime !== 'text/html' &&
      (attachment.mime.startsWith('image/') ||
        attachment.mime === 'application/pdf' ||
        attachment.mime.startsWith('text/'))
        ? attachment.mime
        : null);

    if (!safeMime) {
      showToast('This file type cannot be previewed — use Download instead.');
      return;
    }

    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const blob = await chatApi.downloadSharedFile(attachment, chatToken, useSupabase);
      const typed = new Blob([await blob.arrayBuffer()], { type: safeMime });
      closePreview();
      const url = URL.createObjectURL(typed);
      const isFrame = safeMime === 'application/pdf' || safeMime.startsWith('text/');
      setPreview({
        url,
        kind: isFrame ? 'frame' : 'image',
        title: attachment.name,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open shared document.', 'error');
    }
  };

  const handleDownloadChatAttachment = async (attachment: ChatAttachment) => {
    const useSupabase = isSupabaseConfigured && !isDemo;
    try {
      const blob = await chatApi.downloadSharedFile(attachment, chatToken, useSupabase);
      const typed = new Blob([await blob.arrayBuffer()], {
        type: attachment.mime || getDownloadMimeType(attachment.name),
      });
      const url = URL.createObjectURL(typed);
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.name || 'document';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not download shared document.',
        'error'
      );
    }
  };

  const handleSaveEntries = async (
    rows: NewEntryPayload[],
    attachment: File | null,
    nextPersonFilter: string | null
  ): Promise<boolean> => {
    if (!user) return false;
    let uploadedImagePath: string | null = null;

    if (attachment) {
      const keys = await ensureVaultKeys();
      if (!keys) return false;
      try {
        const ext =
          (attachment.name.split('.').pop() || 'png')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '') || 'png';
        uploadedImagePath = `${user.id}/entries/${crypto.randomUUID()}.${ext}.vaultly`;
        await vaultApi.uploadEncryptedBlob(uploadedImagePath, attachment, keys.masterKey, isDemo);
      } catch (err) {
        if (uploadedImagePath) {
          await vaultApi.removeStoragePaths([uploadedImagePath], isDemo).catch(() => {});
        }
        showToast(
          `Could not attach image: ${err instanceof Error ? err.message : 'Upload failed'}`,
          'error'
        );
        return false;
      }
    }

    const finalRows = rows.map((row, idx) =>
      idx === 0 && uploadedImagePath ? { ...row, image_path: uploadedImagePath } : row
    );

    try {
      await vaultApi.insertEntries(finalRows, isDemo);
      if (nextPersonFilter) {
        setPersonFilter(nextPersonFilter);
        setAcctFilter(false);
      }
      await refreshData(isDemo);
      showToast('Ledger entry saved.');
      return true;
    } catch (err) {
      if (uploadedImagePath) {
        await vaultApi.removeStoragePaths([uploadedImagePath], isDemo).catch(() => {});
      }
      showToast(err instanceof Error ? err.message : 'Failed to save entry.', 'error');
      return false;
    }
  };

  const handleDeleteEntry = (entry: LedgerEntry) => {
    const executeDelete = async () => {
      try {
        const affected = entry.transfer_id
          ? entries.filter((x) => x.transfer_id === entry.transfer_id)
          : [entry];
        const imagePaths = affected
          .map((x) => x.image_path)
          .filter((p): p is string => Boolean(p));

        await vaultApi.deleteEntriesByIds([entry.id], entry.transfer_id, isDemo);
        await vaultApi.removeStoragePaths(imagePaths, isDemo).catch(() => {});
        await refreshData(isDemo);
        showToast('Entry deleted.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to delete entry.', 'error');
      }
    };

    if (entry.transfer_id) {
      setConfirmState({
        title: 'Delete linked transfer?',
        message:
          'This is a transfer between two accounts. Deleting it removes the linked entries from both accounts.',
        confirmLabel: 'Delete transfer',
        destructive: true,
        onConfirm: executeDelete,
      });
    } else {
      void executeDelete();
    }
  };

  const handleClearAllPeople = () => {
    const personEntries = entries.filter((e) => e.person && String(e.person).trim());
    if (personEntries.length === 0) {
      showToast('No people to clear — there are no ledger entries with a person name.');
      return;
    }
    const distinctPeople = new Set(personEntries.map((e) => String(e.person).trim()));

    setConfirmState({
      title: `Delete ${distinctPeople.size} people & ${personEntries.length} entries?`,
      message:
        'This permanently deletes all people accounts, their ledger entries, linked transfers, and attached encrypted receipts. This cannot be undone.',
      confirmLabel: 'Delete all people',
      requireTypedText: 'CLEAR',
      destructive: true,
      onConfirm: async () => {
        try {
          const transferIds = new Set(
            personEntries.map((e) => e.transfer_id).filter(Boolean) as string[]
          );
          const allAffected = [...personEntries];
          for (const e of entries) {
            if (e.transfer_id && transferIds.has(e.transfer_id) && !(e.person && e.person.trim())) {
              allAffected.push(e);
            }
          }
          const ids = allAffected.map((e) => e.id);
          const images = allAffected
            .map((e) => e.image_path)
            .filter((p): p is string => Boolean(p));

          await vaultApi.deleteEntriesByIds(ids, null, isDemo);
          await vaultApi.removeStoragePaths(images, isDemo).catch(() => {});
          setPersonFilter(null);
          setAcctFilter(false);
          await refreshData(isDemo);
          showToast('All people entries cleared.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to clear entries.', 'error');
        }
      },
    });
  };

  const handleUploadDocuments = async (files: File[]) => {
    if (!user) return;
    const keys = await ensureVaultKeys();
    if (!keys) return;

    setUploading(true);
    try {
      for (const file of files) {
        const path = `${user.id}/${crypto.randomUUID()}.vaultly`;
        await vaultApi.uploadEncryptedBlob(path, file, keys.masterKey, isDemo);
        try {
          await vaultApi.insertDocumentRecord(user.id, file.name, path, isDemo);
        } catch (err) {
          await vaultApi.removeStoragePaths([path], isDemo).catch(() => {});
          throw err;
        }
      }
      await refreshData(isDemo);
      showToast(`Encrypted & uploaded ${files.length} document${files.length > 1 ? 's' : ''}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleViewDoc = async (doc: VaultDocument) => {
    const mime = getPreviewMimeType(doc.name);
    if (!mime) {
      showToast('This file type cannot be previewed — use Download instead.');
      return;
    }
    const keys = await ensureVaultKeys();
    if (!keys) return;
    try {
      const plain = await vaultApi.downloadAndDecrypt(doc.path, keys, isDemo);
      const typed = new Blob([await plain.arrayBuffer()], { type: mime });
      closePreview();
      const url = URL.createObjectURL(typed);
      const isFrame = mime === 'application/pdf' || mime.startsWith('text/');
      setPreview({
        url,
        kind: isFrame ? 'frame' : 'image',
        title: cleanDocumentName(doc.name),
      });
    } catch {
      showToast(
        'Could not decrypt this document. Check that your vault password matches the one used to encrypt it.',
        'error'
      );
    }
  };

  const handleViewEntryImage = async (path: string) => {
    const keys = await ensureVaultKeys();
    if (!keys) return;
    try {
      const plain = await vaultApi.downloadAndDecrypt(path, keys, isDemo);
      const mime = getPreviewMimeType(path) || 'image/png';
      const typed = new Blob([await plain.arrayBuffer()], { type: mime });
      closePreview();
      setPreview({
        url: URL.createObjectURL(typed),
        kind: 'image',
        title: 'Attached receipt',
      });
    } catch {
      showToast('Could not decrypt the attached receipt image.', 'error');
    }
  };

  const handleDownloadDoc = async (doc: VaultDocument) => {
    const keys = await ensureVaultKeys();
    if (!keys) return;
    try {
      const plain = await vaultApi.downloadAndDecrypt(doc.path, keys, isDemo);
      const typed = new Blob([await plain.arrayBuffer()], {
        type: getDownloadMimeType(doc.name),
      });
      const url = URL.createObjectURL(typed);
      const a = document.createElement('a');
      a.href = url;
      a.download = cleanDocumentName(doc.name) || 'document';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      showToast('Could not decrypt this document for download.', 'error');
    }
  };

  const handleDeleteDoc = (doc: VaultDocument) => {
    const name = cleanDocumentName(doc.name) || 'this document';
    setConfirmState({
      title: `Delete "${name}"?`,
      message: 'This permanently deletes the encrypted document from your vault.',
      confirmLabel: 'Delete document',
      destructive: true,
      onConfirm: async () => {
        try {
          await vaultApi.deleteDocumentRecord(doc.path, isDemo);
          await vaultApi.removeStoragePaths([doc.path], isDemo).catch(() => {});
          await refreshData(isDemo);
          showToast('Document deleted.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not delete document.', 'error');
        }
      },
    });
  };

  const handleRotatePassword = async (newPassword: string): Promise<string | null> => {
    if (!user) return 'No active session.';
    const keys = await ensureVaultKeys();
    if (!keys) return 'Unlock your vault first.';

    const res = await rewrapVaultPassword(user, keys, newPassword, isDemo);
    if (res.error) return res.error;
    if (res.updatedMeta) {
      setUser({ ...user, user_metadata: res.updatedMeta });
    }
    showToast('Vault password updated without re-encrypting your files.');
    return null;
  };

  const stats = useMemo(() => computeStats(entries), [entries]);
  const peopleData = useMemo(() => computePeopleData(entries), [entries]);
  const chatConversations = useMemo(
    () =>
      user
        ? groupConversations(chatMessages, user.id, chatProfiles, lastReadByPartner)
        : [],
    [user, chatMessages, chatProfiles, lastReadByPartner]
  );
  const totalUnreadChat = useMemo(
    () => chatConversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [chatConversations]
  );
  const knownPartners = useMemo(() => {
    if (!user) return [];
    const seen = new Map<string, ChatProfile>();
    for (const c of chatConversations) {
      seen.set(c.partnerId, {
        id: c.partnerId,
        vault_code: c.partnerCode,
        display_name: c.partnerName,
        avatar_url: c.partnerAvatar ?? null,
      });
    }
    for (const p of Object.values(chatProfiles)) {
      if (p?.id && p.id !== user.id && !seen.has(p.id)) {
        seen.set(p.id, p);
      }
    }
    return Array.from(seen.values());
  }, [user, chatConversations, chatProfiles]);

  if (booting) {
    return (
      <div className="min-h-screen grid place-items-center text-sm font-medium text-[#667085]">
        Loading Vaultly…
      </div>
    );
  }

  if (!user) {
    return <AuthView onSignIn={handleSignIn} onStartDemo={startDemoSession} />;
  }

  const pageMeta = PAGE_TITLES[activePage];

  return (
    <div className="min-h-screen">
      <Sidebar
        open={menuOpen}
        activePage={activePage}
        displayName={user.display_name}
        avatarUrl={user.avatar_url}
        userEmail={user.email}
        vaultCode={user.vault_code}
        isDemo={isDemo}
        unreadChatCount={totalUnreadChat}
        onClose={() => setMenuOpen(false)}
        onNavigate={(page) => setActivePage(page)}
        onOpenProfile={() => {
          setRequireProfileName(false);
          setProfileModalOpen(true);
        }}
        onSignOut={() => void handleSignOut()}
      />

      <main className="mx-auto max-w-[1240px] px-4 sm:px-8 pt-6 pb-20">
        <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              className="relative w-11 h-11 min-w-[44px] grid place-items-center rounded-xl bg-white border border-[#e7ebf3] text-[#101828] hover:border-[#d5dcec] shadow-xs cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
              {totalUnreadChat > 0 && (
                <span
                  aria-label={`${totalUnreadChat} unread chat messages`}
                  className="absolute -top-1.5 -right-1.5 px-1.5 min-w-[18px] h-[18px] rounded-md bg-[#4f46e5] text-white text-[10px] font-bold grid place-items-center tabular-nums shadow-xs"
                >
                  {totalUnreadChat}
                </span>
              )}
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#101828] tracking-tight">
                {pageMeta.title}
              </h1>
              <p className="text-xs sm:text-sm text-[#667085]">{pageMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3.5 py-2 rounded-xl bg-gradient-to-br from-[#eef2ff] to-[#e8ecff] border border-[#e0e5ff] text-[#4149c8] text-xs sm:text-sm font-extrabold tabular-nums whitespace-nowrap">
              Balance: {formatMoney(stats.balance)}
            </div>
            {activePage !== 'documents' && (
              <button
                type="button"
                onClick={() => setActivePage('documents')}
                className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] transition cursor-pointer whitespace-nowrap"
              >
                Documents
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActivePage('ledger');
                setFocusPersonTrigger((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] hover:shadow-[0_12px_26px_-8px_rgba(79,70,229,0.6)] transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add entry</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRequireProfileName(false);
                setProfileModalOpen(true);
              }}
              aria-label="Edit profile"
              title={`${user.display_name} — Edit profile`}
              className="inline-flex items-center gap-2 p-1 md:pr-2.5 rounded-full bg-white border border-[#e7ebf3] hover:border-[#cfd7e6] transition cursor-pointer shrink-0"
            >
              <Avatar name={user.display_name || user.email} src={user.avatar_url} size="sm" />
              <span className="hidden md:inline text-xs font-bold text-[#101828] max-w-[110px] truncate">
                {user.display_name}
              </span>
            </button>
          </div>
        </header>

        {activePage === 'dashboard' && (
          <DashboardView
            entries={entries}
            docs={docs}
            stats={stats}
            peopleData={peopleData}
            onAddEntry={() => {
              setActivePage('ledger');
              setFocusPersonTrigger((n) => n + 1);
            }}
          />
        )}

        {activePage === 'ledger' && (
          <LedgerView
            userId={user.id}
            entries={entries}
            peopleData={peopleData}
            personFilter={personFilter}
            acctFilter={acctFilter}
            focusPersonTrigger={focusPersonTrigger}
            onSetPersonFilter={setPersonFilter}
            onSetAcctFilter={setAcctFilter}
            onSaveEntries={handleSaveEntries}
            onDeleteEntry={handleDeleteEntry}
            onViewImage={(path) => void handleViewEntryImage(path)}
          />
        )}

        {activePage === 'people' && (
          <PeopleView
            peopleData={peopleData}
            onSelectPerson={(person) => {
              setPersonFilter(person);
              setAcctFilter(false);
              setActivePage('ledger');
            }}
            onAddPersonEntry={() => {
              setActivePage('ledger');
              setFocusPersonTrigger((n) => n + 1);
            }}
            onClearAllPeople={handleClearAllPeople}
          />
        )}

        {activePage === 'documents' && (
          <DocumentsView
            docs={docs}
            vaultUnlocked={Boolean(vaultKeys)}
            uploading={uploading}
            onUploadFiles={(files) => void handleUploadDocuments(files)}
            onViewDoc={(doc) => void handleViewDoc(doc)}
            onDownloadDoc={(doc) => void handleDownloadDoc(doc)}
            onShareDoc={(doc) => setShareModalDoc(doc)}
            onDeleteDoc={handleDeleteDoc}
            onOpenChangePassword={async () => {
              const keys = await ensureVaultKeys();
              if (keys) setChangePwOpen(true);
            }}
            onLockVault={() => {
              closePreview();
              setVaultKeys(null);
              showToast('Document vault locked.');
            }}
          />
        )}

        {activePage === 'reports' && <ReportsView entries={entries} />}

        {activePage === 'chat' && (
          <ChatView
            user={user}
            docs={docs}
            messages={chatMessages}
            profiles={chatProfiles}
            onlineCodes={onlineCodes}
            lastReadByPartner={lastReadByPartner}
            initialSelectedPartnerId={chatTargetPartnerId}
            isDemo={isDemo}
            chatError={chatError}
            onLookupPartner={handleLookupPartner}
            onSendMessage={handleSendMessage}
            onShareExistingDoc={handleShareExistingDocToChat}
            onShareDeviceFile={handleShareDeviceFileToChat}
            onViewAttachment={handleViewChatAttachment}
            onDownloadAttachment={handleDownloadChatAttachment}
            onUpdateVaultCode={handleUpdateVaultCode}
            onOpenProfile={() => {
              setRequireProfileName(false);
              setProfileModalOpen(true);
            }}
            onMarkPartnerRead={handleMarkPartnerRead}
            onMarkPartnerUnread={handleMarkPartnerUnread}
          />
        )}
      </main>

      <ShareDocumentModal
        open={Boolean(shareModalDoc)}
        docs={docs}
        initialDoc={shareModalDoc}
        knownPartners={knownPartners}
        myVaultCode={user.vault_code}
        onLookupPartner={handleLookupPartner}
        onShareExistingDoc={async (doc, partner, caption) => {
          const ok = await handleShareExistingDocToChat(
            doc,
            partner.vault_code,
            partner.id,
            caption
          );
          if (ok) {
            setChatProfiles((prev) => ({ ...prev, [partner.id]: partner }));
            setChatTargetPartnerId(partner.id);
            setActivePage('chat');
          }
          return ok;
        }}
        onShareDeviceFile={async (file, partner, caption) => {
          const ok = await handleShareDeviceFileToChat(
            file,
            partner.vault_code,
            partner.id,
            caption
          );
          if (ok) {
            setChatProfiles((prev) => ({ ...prev, [partner.id]: partner }));
            setChatTargetPartnerId(partner.id);
            setActivePage('chat');
          }
          return ok;
        }}
        onClose={() => setShareModalDoc(null)}
      />

      <UnlockModal
        open={unlockModalOpen}
        isDemo={isDemo}
        onUnlock={handleUnlockAttempt}
        onCancel={handleUnlockCancel}
      />

      <PreviewModal preview={preview} onClose={closePreview} />

      <ConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />

      <ChangePasswordModal
        open={changePwOpen}
        onSave={handleRotatePassword}
        onClose={() => setChangePwOpen(false)}
      />

      <ProfileModal
        open={profileModalOpen}
        initialName={user.display_name}
        initialAvatar={user.avatar_url ?? null}
        userEmail={user.email}
        requireName={requireProfileName}
        onSave={handleSaveProfile}
        onClose={() => setProfileModalOpen(false)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-xs font-bold shadow-lg border ${
            toast.tone === 'error'
              ? 'bg-[#fdebea] border-[#fecdca] text-[#b42318]'
              : 'bg-[#101828] border-[#1f2937] text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
