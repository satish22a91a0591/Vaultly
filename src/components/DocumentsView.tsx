import React, { useRef } from 'react';
import { Download, Eye, KeyRound, Lock, Share2, Trash2, Upload } from 'lucide-react';
import type { VaultDocument } from '../types/vaultly';
import { cleanDocumentName } from '../utils/ledger';

interface DocumentsViewProps {
  docs: VaultDocument[];
  vaultUnlocked: boolean;
  uploading: boolean;
  onUploadFiles: (files: File[]) => void;
  onViewDoc: (doc: VaultDocument) => void;
  onDownloadDoc: (doc: VaultDocument) => void;
  onShareDoc: (doc: VaultDocument) => void;
  onDeleteDoc: (doc: VaultDocument) => void;
  onOpenChangePassword: () => void;
  onLockVault: () => void;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  docs,
  vaultUnlocked,
  uploading,
  onUploadFiles,
  onViewDoc,
  onDownloadDoc,
  onShareDoc,
  onDeleteDoc,
  onOpenChangePassword,
  onLockVault,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
          <h2 className="text-base font-bold text-[#101828]">Document vault</h2>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] transition cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rotate vault password</span>
            </button>

            {vaultUnlocked && (
              <button
                type="button"
                onClick={onLockVault}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[#4149c8] bg-[#eef2ff] border border-[#e0e5ff] hover:bg-[#e5eaff] transition cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock vault</span>
              </button>
            )}

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{uploading ? 'Encrypting…' : 'Upload documents'}</span>
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#eef2ff] text-[#4149c8] text-xs leading-relaxed">
          Documents are encrypted in your browser with AES-256-GCM before upload. Your master vault
          key stays strictly in memory and is protected by your password.
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          aria-label="Upload documents"
          className="hidden"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            e.target.value = '';
            if (list.length > 0) onUploadFiles(list);
          }}
        />
      </div>

      <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        {docs.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#667085]">
            No documents yet — upload a file above. Files are encrypted before upload and can only
            be opened with your vault password.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {docs.map((doc) => {
              const displayName = cleanDocumentName(doc.name);
              return (
                <div
                  key={doc.id || doc.path}
                  className="min-w-0 bg-white border border-[#edf0f7] rounded-2xl p-4 hover:border-[#d9dff0] hover:shadow-[0_12px_30px_-18px_rgba(16,24,40,0.28)] transition flex flex-col justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Lock className="w-3.5 h-3.5 text-[#b54708] shrink-0" aria-hidden="true" />
                      <h3
                        title={doc.name}
                        className="text-sm font-bold text-[#101828] truncate"
                      >
                        {displayName}
                      </h3>
                    </div>
                    <div className="text-[11px] text-[#667085] mt-1 tabular-nums">
                      Added {String(doc.created_at || '').slice(0, 10)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onViewDoc(doc)}
                      aria-label={`View ${displayName}`}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e7ebf3] text-xs font-bold text-[#101828] hover:border-[#d5dcec] hover:bg-[#fafbff] transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>View</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDownloadDoc(doc)}
                      aria-label={`Download ${displayName}`}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e7ebf3] text-xs font-bold text-[#101828] hover:border-[#d5dcec] hover:bg-[#fafbff] transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onShareDoc(doc)}
                      aria-label={`Share ${displayName}`}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e0e5ff] bg-[#f8f9ff] text-xs font-bold text-[#4149c8] hover:border-[#c7d2fe] transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Share</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteDoc(doc)}
                      aria-label={`Delete ${displayName}`}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e7ebf3] text-xs font-bold text-[#d92d20] hover:bg-[#fdebea] hover:border-[#fecdca] transition cursor-pointer whitespace-nowrap shrink-0 ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
