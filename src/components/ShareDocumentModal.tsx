import React, { useEffect, useRef, useState } from 'react';
import { FileLock2, FileUp, Lock, Send, UserPlus, X } from 'lucide-react';
import type { ChatProfile, VaultDocument } from '../types/vaultly';
import { cleanDocumentName } from '../utils/ledger';
import { formatBytes, isValidVaultCode, normalizeVaultCode } from '../utils/vaultId';

interface ShareDocumentModalProps {
  open: boolean;
  docs: VaultDocument[];
  initialDoc?: VaultDocument | null;
  fixedPartner?: ChatProfile | null;
  knownPartners?: ChatProfile[];
  myVaultCode: string;
  initialCaption?: string;
  onLookupPartner?: (code: string) => Promise<{ profile?: ChatProfile; error?: string }>;
  onShareExistingDoc: (
    doc: VaultDocument,
    partner: ChatProfile,
    caption: string
  ) => Promise<boolean>;
  onShareDeviceFile: (
    file: File,
    partner: ChatProfile,
    caption: string
  ) => Promise<boolean>;
  onClose: () => void;
}

export const ShareDocumentModal: React.FC<ShareDocumentModalProps> = ({
  open,
  docs,
  initialDoc = null,
  fixedPartner = null,
  knownPartners = [],
  myVaultCode,
  initialCaption = '',
  onLookupPartner,
  onShareExistingDoc,
  onShareDeviceFile,
  onClose,
}) => {
  const [sourceTab, setSourceTab] = useState<'vault' | 'device'>('vault');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [deviceFile, setDeviceFile] = useState<File | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<ChatProfile | null>(null);
  const [partnerCodeInput, setPartnerCodeInput] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setErrorMsg('');
    setBusy(false);
    setDeviceFile(null);
    setCaption(initialCaption);
    if (initialDoc) {
      setSourceTab('vault');
      setSelectedDocId(initialDoc.id || initialDoc.path);
    } else {
      setSourceTab(docs.length > 0 ? 'vault' : 'device');
      setSelectedDocId(docs[0] ? docs[0].id || docs[0].path : '');
    }
    if (fixedPartner) {
      setSelectedPartner(fixedPartner);
      setPartnerCodeInput(fixedPartner.vault_code);
    } else if (knownPartners.length > 0) {
      setSelectedPartner(knownPartners[0]);
      setPartnerCodeInput(knownPartners[0].vault_code);
    } else {
      setSelectedPartner(null);
      setPartnerCodeInput('');
    }
  }, [open, initialDoc, fixedPartner, knownPartners, docs, initialCaption]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const selectedDoc =
    docs.find((d) => (d.id || d.path) === selectedDocId) || initialDoc || null;

  const resolveRecipient = async (): Promise<ChatProfile | null> => {
    if (fixedPartner) return fixedPartner;
    const normalized = normalizeVaultCode(partnerCodeInput);
    if (!normalized || !isValidVaultCode(normalized)) {
      setErrorMsg('Enter a valid recipient Vault ID (e.g. VLT-PART-2002).');
      return null;
    }
    if (normalized === myVaultCode) {
      setErrorMsg('Choose another user’s Vault ID — that one is yours.');
      return null;
    }
    if (selectedPartner && selectedPartner.vault_code === normalized) {
      return selectedPartner;
    }
    const knownMatch = knownPartners.find((p) => p.vault_code === normalized);
    if (knownMatch) return knownMatch;
    if (!onLookupPartner) {
      setErrorMsg('Recipient lookup is unavailable.');
      return null;
    }
    const found = await onLookupPartner(normalized);
    if (!found.profile) {
      setErrorMsg(found.error || `No user found with Vault ID ${normalized}.`);
      return null;
    }
    return found.profile;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (sourceTab === 'vault' && !selectedDoc) {
      setErrorMsg('Select an existing document from your vault or choose one from your device.');
      return;
    }
    if (sourceTab === 'device' && !deviceFile) {
      setErrorMsg('Choose a file from your device first.');
      return;
    }
    if (sourceTab === 'device' && deviceFile && deviceFile.size > 10 * 1024 * 1024) {
      setErrorMsg('Please choose a file that is 10 MB or smaller.');
      return;
    }

    setBusy(true);
    const partner = await resolveRecipient();
    if (!partner) {
      setBusy(false);
      return;
    }

    const ok =
      sourceTab === 'vault' && selectedDoc
        ? await onShareExistingDoc(selectedDoc, partner, caption)
        : deviceFile
          ? await onShareDeviceFile(deviceFile, partner, caption)
          : false;

    setBusy(false);
    if (ok) {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-doc-modal-title"
      className="fixed inset-0 bg-[#0b0f1a]/80 flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[480px] bg-white border border-[#edf0f7] rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="share-doc-modal-title" className="text-lg font-extrabold text-[#101828]">
              {initialDoc
                ? `Share "${cleanDocumentName(initialDoc.name)}"`
                : 'Share a document'}
            </h2>
            {fixedPartner ? (
              <p className="text-xs text-[#667085] mt-1">
                Sending to <span className="font-bold text-[#101828]">{fixedPartner.display_name}</span>{' '}
                (<code className="font-mono-num text-[#4149c8]">{fixedPartner.vault_code}</code>)
              </p>
            ) : (
              <p className="text-xs text-[#667085] mt-1">
                Send this encrypted vault document directly to another user by Vault ID.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close share document dialog"
            className="p-1.5 rounded-lg text-[#667085] hover:text-[#101828] hover:bg-[#f4f6fb] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Source switcher when opened from Chat */}
        {!initialDoc && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#f4f6fb] border border-[#e7ebf3]">
            <button
              type="button"
              onClick={() => {
                setSourceTab('vault');
                setErrorMsg('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                sourceTab === 'vault'
                  ? 'bg-white text-[#101828] shadow-xs'
                  : 'text-[#667085] hover:text-[#101828]'
              }`}
            >
              <FileLock2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Existing vault ({docs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceTab('device');
                setErrorMsg('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                sourceTab === 'device'
                  ? 'bg-white text-[#101828] shadow-xs'
                  : 'text-[#667085] hover:text-[#101828]'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Choose from device</span>
            </button>
          </div>
        )}

        {/* Existing Vault Document Picker */}
        {!initialDoc && sourceTab === 'vault' && (
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#667085] mb-2">
              Select from your encrypted vault
            </div>
            {docs.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#f9fafc] border border-dashed border-[#d5dcec] text-center space-y-2">
                <p className="text-xs text-[#667085]">
                  No existing documents in your vault yet.
                </p>
                <button
                  type="button"
                  onClick={() => setSourceTab('device')}
                  className="text-xs font-bold text-[#4149c8] hover:underline cursor-pointer"
                >
                  Choose a file from your device instead
                </button>
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {docs.map((doc) => {
                  const key = doc.id || doc.path;
                  const cleanName = cleanDocumentName(doc.name);
                  const active = (selectedDoc?.id || selectedDoc?.path) === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSelectedDocId(key);
                        setErrorMsg('');
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                        active
                          ? 'bg-[#eef2ff] border-[#a5b4fc] text-[#101828]'
                          : 'bg-[#fafbfe] border-[#e7ebf3] hover:border-[#cfd7e6] text-[#101828]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Lock
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-[#4f46e5]' : 'text-[#b54708]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold truncate">{cleanName}</span>
                      </span>
                      <span className="text-[11px] text-[#667085] tabular-nums shrink-0">
                        {String(doc.created_at || '').slice(0, 10)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Choose from Device Picker */}
        {!initialDoc && sourceTab === 'device' && (
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#667085] mb-2">
              Choose file from device
            </div>
            <input
              ref={fileInputRef}
              id="share-device-file-input"
              type="file"
              aria-label="Choose document from device"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0] || null;
                e.target.value = '';
                setDeviceFile(picked);
                setErrorMsg('');
              }}
            />
            {deviceFile ? (
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#eef2ff] border border-[#c7d2fe]">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#101828] truncate">
                    {deviceFile.name}
                  </div>
                  <div className="text-[11px] text-[#4149c8] mt-0.5 tabular-nums">
                    {formatBytes(deviceFile.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#c7d2fe] text-xs font-bold text-[#4149c8] hover:bg-[#f8f9ff] cursor-pointer shrink-0"
                >
                  Change file
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-[#cfd7e6] bg-[#f9fafc] hover:bg-[#f4f6fb] hover:border-[#a5b4fc] transition flex flex-col items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileUp className="w-5 h-5 text-[#4f46e5]" aria-hidden="true" />
                <span className="text-xs font-bold text-[#101828]">
                  Choose a document or image from your device
                </span>
                <span className="text-[11px] text-[#667085]">Max 10 MB</span>
              </button>
            )}
          </div>
        )}

        {/* Recipient selection when opened from Documents */}
        {!fixedPartner && (
          <div className="space-y-2">
            <label
              htmlFor="share-recipient-code"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#667085]"
            >
              Recipient Vault ID
            </label>
            {knownPartners.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {knownPartners.map((p) => {
                  const active = selectedPartner?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedPartner(p);
                        setPartnerCodeInput(p.vault_code);
                        setErrorMsg('');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-[#eef2ff] border-[#a5b4fc] text-[#4149c8]'
                          : 'bg-[#f9fafc] border-[#e7ebf3] text-[#475467] hover:border-[#cfd7e6]'
                      }`}
                    >
                      <span>{p.display_name}</span>
                      <span className="font-mono-num text-[11px] opacity-80">{p.vault_code}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="relative">
              <UserPlus
                className="w-4 h-4 text-[#94a3b8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="share-recipient-code"
                value={partnerCodeInput}
                onChange={(e) => {
                  setPartnerCodeInput(e.target.value);
                  setSelectedPartner(null);
                  setErrorMsg('');
                }}
                placeholder="Enter Vault ID (e.g. VLT-PART-2002)"
                className="w-full pl-9 pr-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] font-mono-num placeholder:font-sans focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
              />
            </div>
          </div>
        )}

        {/* Optional Note */}
        <div>
          <label
            htmlFor="share-doc-caption"
            className="block text-[11px] font-bold uppercase tracking-wider text-[#667085] mb-1.5"
          >
            Message (optional)
          </label>
          <input
            id="share-doc-caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={500}
            placeholder="Add a note with this document…"
            className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
          />
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs font-semibold text-[#d92d20]">
            {errorMsg}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busy ? 'Sharing…' : 'Send document'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
