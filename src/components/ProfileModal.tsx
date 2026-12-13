import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Trash2, X } from 'lucide-react';
import { processAvatarFile } from '../utils/avatar';
import { validateProfileName } from '../utils/vaultId';
import { Avatar } from './Avatar';

interface ProfileModalProps {
  open: boolean;
  initialName: string;
  initialAvatar: string | null;
  userEmail: string;
  requireName?: boolean;
  onSave: (displayName: string, avatarUrl: string | null) => Promise<string | null>;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  initialName,
  initialAvatar,
  userEmail,
  requireName = false,
  onSave,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(initialName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatar);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setDisplayName(initialName);
    setAvatarUrl(initialAvatar);
    setErrorMsg('');
    setBusy(false);
    setProcessingPhoto(false);
    setTimeout(() => nameInputRef.current?.focus(), 40);
  }, [open, initialName, initialAvatar]);

  useEffect(() => {
    if (!open || requireName) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, requireName, busy, onClose]);

  if (!open) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setProcessingPhoto(true);
    try {
      const dataUrl = await processAvatarFile(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load that profile photo.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const check = validateProfileName(displayName);
    if (!check.ok) {
      setErrorMsg(check.error || 'Please enter your name.');
      nameInputRef.current?.focus();
      return;
    }
    setBusy(true);
    const err = await onSave(check.value, avatarUrl);
    setBusy(false);
    if (err) {
      setErrorMsg(err);
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 bg-[#0b0f1a]/80 backdrop-blur-[2px] flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[440px] bg-white border border-[#edf0f7] rounded-2xl p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="profile-modal-title" className="text-lg font-extrabold text-[#101828]">
              {requireName ? 'Complete your profile' : 'Edit profile'}
            </h2>
            <p className="text-xs text-[#667085] mt-1">
              {requireName
                ? 'Enter your name (and optional profile photo) so contacts recognize you.'
                : 'Update your display name and profile picture shown across Vaultly.'}
            </p>
          </div>
          {!requireName && (
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close profile dialog"
              className="p-1.5 rounded-lg text-[#667085] hover:text-[#101828] hover:bg-[#f4f6fb] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Profile Photo Upload */}
        <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#f8f9fc] border border-[#e7ebf3]">
          <Avatar name={displayName || userEmail} src={avatarUrl} size="xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="text-xs font-bold text-[#101828]">Profile picture</div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={processingPhoto || busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d5dcec] bg-white hover:border-[#a5b4fc] text-xs font-bold text-[#101828] transition cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5 text-[#4f46e5]" aria-hidden="true" />
                <span>
                  {processingPhoto ? 'Processing…' : avatarUrl ? 'Change photo' : 'Upload photo'}
                </span>
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAvatarUrl(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e7ebf3] bg-white hover:bg-[#fef3f2] hover:border-[#fecdca] text-xs font-bold text-[#d92d20] transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#667085]">PNG, JPG, WebP, or GIF · auto-cropped square</p>
          </div>
          <input
            ref={fileInputRef}
            id="profile-avatar-input"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            aria-label="Upload profile picture"
            className="hidden"
            onChange={(e) => void handlePhotoChange(e)}
          />
        </div>

        {/* Required Full Name */}
        <div>
          <label
            htmlFor="profile-display-name"
            className="block text-[11px] font-bold uppercase tracking-wider text-[#667085] mb-1.5"
          >
            Your name <span className="text-[#d92d20]">*</span>
          </label>
          <input
            ref={nameInputRef}
            id="profile-display-name"
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              setErrorMsg('');
            }}
            maxLength={60}
            required
            placeholder="e.g. Satish Kumar"
            className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
          />
        </div>

        <div className="text-xs text-[#667085]">
          Signed in as <span className="font-semibold text-[#101828]">{userEmail}</span>
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs font-semibold text-[#d92d20]">
            {errorMsg}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          {!requireName && (
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={busy || processingPhoto}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] cursor-pointer disabled:opacity-60"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? 'Saving…' : 'Save profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
