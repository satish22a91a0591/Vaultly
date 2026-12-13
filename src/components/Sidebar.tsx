import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  FileLock2,
  Home,
  ListOrdered,
  LogOut,
  MessageSquare,
  Pencil,
  Users,
  X,
} from 'lucide-react';
import type { PageId } from '../types/vaultly';
import { Avatar } from './Avatar';

interface SidebarProps {
  open: boolean;
  activePage: PageId;
  displayName: string;
  avatarUrl?: string | null;
  userEmail: string;
  vaultCode: string;
  isDemo: boolean;
  unreadChatCount?: number;
  onClose: () => void;
  onNavigate: (page: PageId) => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', Icon: Home },
  { id: 'ledger', label: 'Ledger', Icon: ListOrdered },
  { id: 'people', label: 'People', Icon: Users },
  { id: 'documents', label: 'Documents', Icon: FileLock2 },
  { id: 'reports', label: 'Reports', Icon: BarChart3 },
  { id: 'chat', label: 'Chat', Icon: MessageSquare },
];

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  activePage,
  displayName,
  avatarUrl,
  userEmail,
  vaultCode,
  isDemo,
  unreadChatCount = 0,
  onClose,
  onNavigate,
  onOpenProfile,
  onSignOut,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(vaultCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-[#0d1424]/50 backdrop-blur-[3px] z-40"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 w-[256px] bg-gradient-to-b from-[#0b1222] to-[#111c33] text-[#cbd5e1] px-4 py-5 z-50 flex flex-col justify-between shadow-[24px_0_70px_-40px_rgba(11,18,34,0.7)] transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between px-2.5 pb-6">
            <div className="text-[22px] font-extrabold text-white tracking-tight">
              Vault<span className="text-[#8b8df2]">ly</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="p-2 rounded-lg text-[#94a3b8] hover:text-white hover:bg-[#1b2740] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="grid gap-1.5">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activePage === id;
              const badgeCount = id === 'chat' ? unreadChatCount : 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onNavigate(id);
                    onClose();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center justify-between gap-3 w-full text-left px-3.5 py-3 rounded-xl text-sm transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'font-bold bg-gradient-to-br from-[#2c3a5e] to-[#22304f] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07),0_10px_24px_-14px_rgba(0,0,0,0.7)]'
                      : badgeCount > 0
                        ? 'font-bold text-white hover:bg-[#1b2740]'
                        : 'font-semibold text-[#aab4c8] hover:bg-[#1b2740] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      aria-label={`${badgeCount} unread`}
                      className="px-1.5 min-w-[20px] h-5 rounded-md bg-[#4f46e5] text-white text-[11px] font-bold grid place-items-center tabular-nums"
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-white/10 text-xs text-[#8b96ad] space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Avatar name={displayName || userEmail} src={avatarUrl} size="md" darkSurface />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-white truncate">
                {displayName || 'Vaultly User'}
              </div>
              <div className="truncate text-[11px] text-[#94a3b8]">{userEmail}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile();
              }}
              aria-label="Edit profile"
              title="Edit profile"
              className="p-1.5 rounded-lg text-[#cbd5e1] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[#94a3b8]">Vault ID</div>
              <div className="font-mono-num text-[11px] font-bold text-white truncate">
                {vaultCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copy Vault ID"
              className="p-1.5 rounded-md text-[#cbd5e1] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#12b76a]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          {isDemo && <div className="text-[11px] text-[#94a3b8]">Local workspace</div>}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold transition cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
    </>
  );
};
