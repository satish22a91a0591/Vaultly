import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Camera,
  FileLock2,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../services/vaultService';
import { processAvatarFile } from '../utils/avatar';
import { validateProfileName } from '../utils/vaultId';
import { Avatar } from './Avatar';

interface AuthViewProps {
  onSignIn: (
    email: string,
    password: string,
    isSignUp: boolean,
    fullName?: string,
    avatarUrl?: string | null
  ) => Promise<string | null>;
  onStartDemo: () => Promise<void>;
}

export const AuthView: React.FC<AuthViewProps> = ({ onSignIn, onStartDemo }) => {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [signUpMode, setSignUpMode] = useState(false);
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const openAuthModal = (createMode: boolean) => {
    setSignUpMode(createMode);
    setErrorMsg('');
    setAuthModalOpen(true);
  };

  useEffect(() => {
    if (!authModalOpen) return;
    const t = setTimeout(() => {
      if (signUpMode) {
        nameRef.current?.focus();
      } else {
        emailRef.current?.focus();
      }
    }, 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [authModalOpen, signUpMode]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const processed = await processAvatarFile(file);
      setAvatarUrl(processed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid profile image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (signUpMode) {
      const nameCheck = validateProfileName(fullName);
      if (!nameCheck.ok) {
        setErrorMsg(nameCheck.error || 'Please enter your name.');
        nameRef.current?.focus();
        return;
      }
    }
    if (!email.trim() || password.length < 6) {
      setErrorMsg('Enter an email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    const err = await onSignIn(
      email.trim(),
      password,
      signUpMode,
      signUpMode ? fullName.trim().replace(/\s+/g, ' ') : undefined,
      signUpMode ? avatarUrl : undefined
    );
    setBusy(false);
    if (err) setErrorMsg(err);
  };

  return (
    <div className="min-h-screen flex flex-col text-[#101828]">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#f6f8fc]/90 backdrop-blur-md border-b border-[#e7ebf3]">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#overview"
            className="text-[22px] font-extrabold tracking-tight text-[#101828] whitespace-nowrap shrink-0"
          >
            Vault<span className="text-[#4f46e5]">ly</span>
          </a>

          <nav
            aria-label="Landing sections"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-[#475467]"
          >
            <a
              href="#overview"
              className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#benefits"
              className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0"
            >
              Benefits
            </a>
            <a
              href="#security"
              className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0"
            >
              Encryption
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAuthModal(false)}
              className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#101828] bg-white border border-[#e5e9f2] hover:border-[#cfd7e6] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => openAuthModal(true)}
              className="px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] hover:shadow-[0_12px_26px_-8px_rgba(79,70,229,0.65)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section
          id="overview"
          className="mx-auto max-w-[1200px] px-4 sm:px-8 pt-12 pb-16 lg:pt-16 lg:pb-20"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-10 lg:gap-12 items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#4f46e5] mb-3">
                Private Ledger &amp; Encrypted Document Vault
              </p>
              <h1 className="text-[36px] sm:text-[46px] lg:text-[52px] font-extrabold leading-[1.08] tracking-tight text-[#101828] [text-wrap:balance]">
                Track every rupee and lock every document before it leaves your browser.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#475467] leading-relaxed max-w-xl">
                Vaultly combines a clear running-balance ledger, person-by-person settlement
                tracking, and an AES-256-GCM encrypted file vault in one calm workspace.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openAuthModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_10px_24px_-8px_rgba(79,70,229,0.55)] hover:shadow-[0_14px_30px_-8px_rgba(79,70,229,0.65)] transition cursor-pointer whitespace-nowrap"
                >
                  <span>Create your vault</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => void onStartDemo()}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e5e9f2] hover:border-[#cfd7e6] transition cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-4 h-4 text-[#4f46e5]" aria-hidden="true" />
                  <span>Explore demo vault</span>
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-[#e7ebf3] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-[#667085]">
                <span>AES-256-GCM client-side encryption</span>
                <span aria-hidden="true">·</span>
                <span>PBKDF2 600,000-round key derivation</span>
                <span aria-hidden="true">·</span>
                <span>Per-user Row Level Security</span>
              </div>
            </div>

            {/* Product Architecture Preview Panel */}
            <div className="bg-white border border-[#e7ebf3] rounded-3xl p-5 sm:p-6 shadow-[0_24px_70px_-34px_rgba(16,24,40,0.25)]">
              <div className="flex items-center justify-between pb-4 border-b border-[#edf0f7]">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                    Account balance
                  </div>
                  <div className="text-2xl font-extrabold text-[#079455] tabular-nums mt-0.5">
                    ₹1,40,260.00
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                    Encrypted vault
                  </div>
                  <div className="text-xs font-bold text-[#4149c8] mt-1">
                    VLY1 · Unlocked in memory
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#edf0f7] my-2">
                {[
                  {
                    title: 'Client retainer — Studio North',
                    meta: 'Credit · Rohan Mehta · Bank transfer',
                    amount: '+₹42,000.00',
                    tone: 'text-[#079455]',
                  },
                  {
                    title: 'Hardware advance',
                    meta: 'Debit · Ananya Verma · Cash',
                    amount: '-₹18,500.00',
                    tone: 'text-[#d92d20]',
                  },
                  {
                    title: 'Wire settlement',
                    meta: 'Debit · Vikram Patel · Bank transfer',
                    amount: '-₹14,000.00',
                    tone: 'text-[#d92d20]',
                  },
                ].map((row) => (
                  <div key={row.title} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#101828] truncate">{row.title}</div>
                      <div className="text-xs text-[#667085] mt-0.5 truncate">{row.meta}</div>
                    </div>
                    <div className={`text-sm font-extrabold tabular-nums shrink-0 ${row.tone}`}>
                      {row.amount}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3 pt-3.5 border-t border-[#edf0f7] flex items-center justify-between text-xs">
                <span className="text-[#667085] font-medium">
                  Receipts &amp; PDFs encrypted before upload
                </span>
                <span className="font-bold text-[#101828] tabular-nums">3 verified files</span>
              </div>
            </div>
          </div>
        </section>

        {/* Core Benefits / Capabilities (Asymmetric Bento Grid) */}
        <section id="benefits" className="mx-auto max-w-[1200px] px-4 sm:px-8 py-12 lg:py-16">
          <div className="max-w-2xl mb-8">
            <p className="text-xs font-bold uppercase tracking-wider text-[#4f46e5]">
              Why Vaultly
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#101828] tracking-tight mt-1.5 [text-wrap:balance]">
              Built for clear daily accounting without exposing private paperwork.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white border border-[#e7ebf3] rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[#4f46e5]">01 · Running Ledger</span>
                  <ArrowLeftRight className="w-4 h-4 text-[#4f46e5]" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-extrabold text-[#101828] mt-3">
                  Credits, debits, charges, and linked transfers in one chronological statement
                </h3>
                <p className="text-sm text-[#475467] mt-2 leading-relaxed max-w-2xl">
                  Record deposits, payments, bank fees, or two-account transfers with optional
                  transfer charges. Filter instantly by your personal cash account or any individual
                  person, and attach encrypted receipt photos directly to ledger rows.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#edf0f7] flex flex-wrap gap-x-6 gap-y-1 text-xs font-semibold text-[#667085]">
                <span>Cash, cheque &amp; bank transfer tracking</span>
                <span aria-hidden="true">·</span>
                <span>Atomic multi-leg transfer deletion</span>
              </div>
            </div>

            <div className="bg-white border border-[#e7ebf3] rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[#079455]">02 · People Accounts</span>
                  <Users className="w-4 h-4 text-[#079455]" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-extrabold text-[#101828] mt-3">
                  Know exactly who owes you and what you owe
                </h3>
                <p className="text-sm text-[#475467] mt-2 leading-relaxed">
                  Every named entry rolls up automatically into a net balance card per person. Click
                  any card to open their running statement with full transfer history.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#edf0f7] text-xs font-semibold text-[#667085]">
                Instant receivable &amp; payable totals
              </div>
            </div>

            <div className="bg-white border border-[#e7ebf3] rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[#b54708]">03 · Zero-Plaintext Vault</span>
                  <FileLock2 className="w-4 h-4 text-[#b54708]" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-extrabold text-[#101828] mt-3">
                  Encrypted documents, decrypted only in memory
                </h3>
                <p className="text-sm text-[#475467] mt-2 leading-relaxed">
                  PDFs, IDs, invoices, and spreadsheets are sealed with AES-256-GCM before upload.
                  Preview or download files locally without exposing raw files in cloud storage.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#edf0f7] text-xs font-semibold text-[#667085]">
                Supports PDF, PNG, JPG, TXT &amp; CSV previews
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-[#e7ebf3] rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[#4f46e5]">04 · Key Protection &amp; Reports</span>
                  <KeyRound className="w-4 h-4 text-[#4f46e5]" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-extrabold text-[#101828] mt-3">
                  Safe password rotation and monthly cash-flow visibility
                </h3>
                <p className="text-sm text-[#475467] mt-2 leading-relaxed max-w-2xl">
                  A wrapped master vault key lets you rotate your password without re-encrypting
                  stored documents, while monthly charts and top-party summaries show where cash
                  moves each month.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#edf0f7] flex flex-wrap gap-x-6 gap-y-1 text-xs font-semibold text-[#667085]">
                <span>6-month inflow vs outflow breakdown</span>
                <span aria-hidden="true">·</span>
                <span>Top counterparties &amp; fee totals</span>
              </div>
            </div>
          </div>
        </section>

        {/* Encryption & Privacy Architecture Section */}
        <section id="security" className="mx-auto max-w-[1200px] px-4 sm:px-8 pt-6 pb-16">
          <div className="bg-[#0b1222] text-white rounded-3xl p-6 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-6 pb-8 border-b border-white/10">
              <div className="max-w-xl">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#a5b4fc]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Security architecture</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-2 [text-wrap:balance]">
                  Your storage bucket holds ciphertext only.
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openAuthModal(true)}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-[#101828] bg-white hover:bg-[#eef2ff] transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Create free account
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8">
              <div>
                <div className="text-xs font-bold text-[#a5b4fc]">Step 1 · Key wrapping</div>
                <h3 className="text-base font-bold mt-1.5">PBKDF2-SHA-256 protection</h3>
                <p className="text-sm text-[#cbd5e1] mt-1.5 leading-relaxed">
                  Your password derives a 256-bit wrapping key over 600,000 iterations to unlock your
                  random vault master key solely in browser memory.
                </p>
              </div>
              <div>
                <div className="text-xs font-bold text-[#a5b4fc]">Step 2 · Local sealing</div>
                <h3 className="text-base font-bold mt-1.5">AES-256-GCM per file</h3>
                <p className="text-sm text-[#cbd5e1] mt-1.5 leading-relaxed">
                  Every document and receipt attachment gets a fresh 12-byte random IV before
                  leaving your device as a binary <code className="font-mono-num">.vaultly</code>{' '}
                  payload.
                </p>
              </div>
              <div>
                <div className="text-xs font-bold text-[#a5b4fc]">Step 3 · Row isolation</div>
                <h3 className="text-base font-bold mt-1.5">Strict per-user access rules</h3>
                <p className="text-sm text-[#cbd5e1] mt-1.5 leading-relaxed">
                  Postgres Row Level Security and private Storage folder policies restrict every
                  query and file object strictly to your authenticated user ID.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#e7ebf3] bg-white/70">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#667085]">
          <div className="font-extrabold text-sm text-[#101828]">
            Vault<span className="text-[#4f46e5]">ly</span>
          </div>
          <div className="flex items-center gap-5 font-semibold">
            <a href="#overview" className="hover:text-[#101828]">
              Overview
            </a>
            <a href="#benefits" className="hover:text-[#101828]">
              Benefits
            </a>
            <a href="#security" className="hover:text-[#101828]">
              Encryption
            </a>
            <button
              type="button"
              onClick={() => openAuthModal(false)}
              className="hover:text-[#101828] cursor-pointer"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => openAuthModal(true)}
              className="text-[#4f46e5] hover:underline cursor-pointer"
            >
              Create account
            </button>
          </div>
        </div>
      </footer>

      {/* Auth Modal (triggered from top-right Log in / Create account or Hero CTAs) */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={() => setAuthModalOpen(false)}
          className="fixed inset-0 z-50 bg-[#0b0f1a]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] bg-white border border-[#edf0f7] rounded-3xl p-7 shadow-[0_32px_90px_-40px_rgba(79,70,229,0.55)] relative"
          >
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close authentication modal"
              className="absolute top-5 right-5 p-2 rounded-xl text-[#667085] hover:text-[#101828] hover:bg-[#f2f4f8] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="text-[22px] font-extrabold tracking-tight mb-1">
              Vault<span className="text-[#4f46e5]">ly</span>
            </div>
            <h2 id="auth-modal-title" className="text-xl font-bold text-[#101828] tracking-tight">
              {signUpMode ? 'Create your account' : 'Welcome back'}
            </h2>
            <p className="text-sm text-[#667085] mt-1">
              {signUpMode
                ? 'Create a private ledger & encrypted document vault.'
                : 'Sign in to your private ledger vault.'}
            </p>

            {!isSupabaseConfigured && (
              <div className="mt-4 p-3 rounded-xl bg-[#eef2ff] text-[#4149c8] text-xs leading-relaxed">
                Local workspace mode: sign in with any email to receive your unique Vault ID and
                chat in real time, or use the pre-seeded Demo Vault below.
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {signUpMode && (
                <>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-[#f8f9fc] border border-[#e7ebf3]">
                    <Avatar name={fullName || email || 'V'} src={avatarUrl} size="lg" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#101828]">Profile photo</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#d5dcec] bg-white hover:border-[#a5b4fc] text-[11px] font-bold text-[#101828] cursor-pointer"
                        >
                          <Camera className="w-3 h-3 text-[#4f46e5]" aria-hidden="true" />
                          <span>{avatarUrl ? 'Change' : 'Upload photo'}</span>
                        </button>
                        {avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setAvatarUrl(null)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#e7ebf3] bg-white text-[11px] font-bold text-[#d92d20] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      ref={avatarInputRef}
                      id="auth-avatar-input"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      aria-label="Upload profile photo"
                      className="hidden"
                      onChange={(e) => void handleAvatarUpload(e)}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="block text-xs font-semibold text-[#475467] mb-1.5"
                    >
                      Your name <span className="text-[#d92d20]">*</span>
                    </label>
                    <input
                      ref={nameRef}
                      id="auth-full-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      maxLength={60}
                      placeholder="e.g. Satish Kumar"
                      autoComplete="name"
                      className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#475467] mb-1.5"
                >
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-[#475467] mb-1.5"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={signUpMode ? 'new-password' : 'current-password'}
                  className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-[13px] font-medium text-[#d92d20]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] hover:shadow-[0_12px_26px_-8px_rgba(79,70,229,0.6)] transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {busy ? 'Please wait…' : signUpMode ? 'Create account' : 'Log in'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setSignUpMode(!signUpMode);
                  setErrorMsg('');
                }}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-bold text-[#101828] bg-white border border-[#e7ebf3] hover:border-[#d5dcec] transition cursor-pointer whitespace-nowrap"
              >
                {signUpMode ? 'I already have an account' : 'Create an account'}
              </button>
            </form>

            <div className="mt-4 pt-4 border-t border-[#edf0f7]">
              <button
                type="button"
                onClick={() => {
                  setAuthModalOpen(false);
                  void onStartDemo();
                }}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-bold text-[#4149c8] bg-[#eef2ff] border border-[#e0e5ff] hover:bg-[#e5eaff] transition cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Explore Interactive Demo Vault</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
