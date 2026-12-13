import React, { useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { DEMO_DEFAULT_PASS } from '../services/vaultService';

interface UnlockModalProps {
  open: boolean;
  isDemo: boolean;
  onUnlock: (password: string) => Promise<string | null>;
  onCancel: () => void;
}

export const UnlockModal: React.FC<UnlockModalProps> = ({
  open,
  isDemo,
  onUnlock,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setErrorMsg('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setErrorMsg('Enter your password.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const err = await onUnlock(password);
    setBusy(false);
    if (err) {
      setErrorMsg(err);
      setPassword('');
      inputRef.current?.focus();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unlock-modal-title"
      className="fixed inset-0 bg-[#0b0f1a]/90 flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[400px] bg-white border border-[#edf0f7] rounded-2xl p-6 shadow-[0_32px_90px_-40px_rgba(79,70,229,0.5)]"
      >
        <div className="flex items-center gap-2 text-lg font-extrabold text-[#101828]">
          <Lock className="w-4 h-4 text-[#b54708]" aria-hidden="true" />
          <h2 id="unlock-modal-title">Unlock your vault</h2>
        </div>

        <p className="text-[13px] text-[#667085] mt-2 leading-relaxed">
          Enter your password to decrypt your documents. It is used only in memory to unwrap your
          vault key and is never stored.
        </p>

        {isDemo && (
          <p className="text-xs text-[#4149c8] bg-[#eef2ff] px-3 py-2 rounded-lg mt-3">
            Demo vault password: <code className="font-mono-num font-bold">{DEMO_DEFAULT_PASS}</code>
          </p>
        )}

        <div className="mt-4">
          <label
            htmlFor="unlock-pass"
            className="block text-[11px] font-semibold text-[#667085] uppercase tracking-wider mb-1.5"
          >
            Password
          </label>
          <input
            ref={inputRef}
            id="unlock-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
          />
        </div>

        {errorMsg && (
          <p role="alert" className="text-[13px] font-medium text-[#d92d20] mt-2.5">
            {errorMsg}
          </p>
        )}

        <div className="flex gap-2 mt-5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Unlocking…' : 'Unlock'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface PreviewModalProps {
  preview: { url: string; kind: 'image' | 'frame'; title: string } | null;
  onClose: () => void;
}

export const PreviewModal: React.FC<PreviewModalProps> = ({ preview, onClose }) => {
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onClose]);

  if (!preview) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${preview.title}`}
      onClick={onClose}
      className="fixed inset-0 bg-[#0b0f1a]/90 flex items-center justify-center z-50 p-4"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-[#101828] text-xs font-bold shadow-lg cursor-pointer"
      >
        <span>Close</span>
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {preview.kind === 'image' ? (
        <img
          src={preview.url}
          alt={preview.title}
          onClick={(e) => e.stopPropagation()}
          className="max-w-full max-h-[88vh] rounded-xl shadow-2xl"
        />
      ) : (
        <iframe
          src={preview.url}
          title={preview.title}
          onClick={(e) => e.stopPropagation()}
          className="w-[min(94vw,1100px)] h-[86vh] border-0 rounded-xl bg-white"
        />
      )}
    </div>
  );
};

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  requireTypedText?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

export const ConfirmModal: React.FC<{
  state: ConfirmDialogState | null;
  onClose: () => void;
}> = ({ state, onClose }) => {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTyped('');
    setBusy(false);
  }, [state]);

  if (!state) return null;

  const matchesTyped =
    !state.requireTypedText ||
    typed.trim().toUpperCase() === state.requireTypedText.toUpperCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 bg-[#0b0f1a]/80 flex items-center justify-center z-50 p-4"
    >
      <div className="w-full max-w-[420px] bg-white border border-[#edf0f7] rounded-2xl p-6 shadow-2xl">
        <h2 id="confirm-dialog-title" className="text-lg font-extrabold text-[#101828]">
          {state.title}
        </h2>
        <p className="text-sm text-[#667085] mt-2 leading-relaxed">{state.message}</p>

        {state.requireTypedText && (
          <div className="mt-4">
            <label
              htmlFor="confirm-typed-input"
              className="block text-[11px] font-semibold text-[#667085] uppercase tracking-wider mb-1.5"
            >
              Type {state.requireTypedText} to confirm
            </label>
            <input
              id="confirm-typed-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={state.requireTypedText}
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
            />
          </div>
        )}

        <div className="flex gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!matchesTyped || busy}
            onClick={async () => {
              setBusy(true);
              await state.onConfirm();
              setBusy(false);
              onClose();
            }}
            className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-50 ${
              state.destructive
                ? 'bg-[#d92d20] hover:bg-[#b42318]'
                : 'bg-[#4f46e5] hover:bg-[#4338ca]'
            }`}
          >
            {busy ? 'Working…' : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ChangePasswordModal: React.FC<{
  open: boolean;
  onSave: (newPassword: string) => Promise<string | null>;
  onClose: () => void;
}> = ({ open, onSave, onClose }) => {
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setNextPw('');
      setConfirmPw('');
      setErrorMsg('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (nextPw.length < 6) {
      setErrorMsg('Use at least 6 characters.');
      return;
    }
    if (nextPw !== confirmPw) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    const err = await onSave(nextPw);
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
      aria-labelledby="rotate-pw-title"
      className="fixed inset-0 bg-[#0b0f1a]/80 flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[420px] bg-white border border-[#edf0f7] rounded-2xl p-6 shadow-2xl"
      >
        <h2 id="rotate-pw-title" className="text-lg font-extrabold text-[#101828]">
          Rotate vault password
        </h2>
        <p className="text-xs text-[#667085] mt-1.5 leading-relaxed">
          Re-wraps your active master vault key with a new password so all existing documents
          remain readable.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="new-vault-pw"
              className="block text-[11px] font-semibold text-[#667085] uppercase tracking-wider mb-1.5"
            >
              New password
            </label>
            <input
              id="new-vault-pw"
              type="password"
              value={nextPw}
              onChange={(e) => setNextPw(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-vault-pw"
              className="block text-[11px] font-semibold text-[#667085] uppercase tracking-wider mb-1.5"
            >
              Confirm new password
            </label>
            <input
              id="confirm-vault-pw"
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="Repeat password"
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
            />
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="text-[13px] font-medium text-[#d92d20] mt-2.5">
            {errorMsg}
          </p>
        )}

        <div className="flex gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-[#4f46e5] hover:bg-[#4338ca] cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Updating…' : 'Update password'}
          </button>
        </div>
      </form>
    </div>
  );
};
