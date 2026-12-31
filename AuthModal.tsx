'use client';

import React, { useState } from 'react';
import { Cloud, CloudOff, KeyRound, Mail, ShieldCheck, X } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';

interface AuthModalProps {
  isOpen: boolean;
  userEmail: string | null;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}

type AuthMode = 'signin' | 'signup' | 'magic';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  userEmail,
  onClose,
  onSignOut,
  onToast,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const configured = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Supabase environment variables are not configured yet.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Enter a valid email address.');
      return;
    }

    if (mode !== 'magic' && password.length < 8) {
      setErrorMessage('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            emailRedirectTo:
              typeof window !== 'undefined' ? window.location.origin : undefined,
          },
        });
        if (error) throw error;
        setStatusMessage(
          `Magic link sent to ${cleanEmail}. Check your inbox to complete sign-in.`
        );
        onToast('Magic sign-in link sent.');
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo:
              typeof window !== 'undefined' ? window.location.origin : undefined,
          },
        });
        if (error) throw error;
        if (data.session) {
          onToast('Account created and signed in.');
          onClose();
        } else {
          setStatusMessage(
            `Confirmation email sent to ${cleanEmail}. Confirm your email to start cloud sync.`
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
        onToast(`Signed in as ${cleanEmail}.`);
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cloud Account & Supabase Authentication"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-[#334155] bg-[#111827] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1f2937] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/40 bg-blue-500/15 text-blue-400">
              {configured ? (
                <Cloud className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CloudOff className="h-4 w-4 text-amber-400" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Supabase Cloud Account</h2>
              <p className="text-[11px] text-slate-400">
                {configured
                  ? 'Row-Level-Secured Postgres & private screenshot storage'
                  : 'Running in Local Mode until Supabase env vars are added'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#162032] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!configured ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200">
                <p className="font-semibold text-amber-100">
                  Local-First Mode Active (Supabase Not Connected Yet)
                </p>
                <p className="mt-1 text-amber-200/90">
                  All journal trades, study progress, checklists, and imports save safely
                  in your browser right now. To enable cloud sign-in, Postgres sync, and
                  private screenshot uploads on Vercel:
                </p>
              </div>
              <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300">
                <li>Create a free project on Supabase.</li>
                <li>
                  Run the SQL script{' '}
                  <code className="rounded bg-[#0a0e17] px-1 py-0.5 font-mono text-[11px] text-blue-300">
                    supabase/migrations/001_apex_ict_schema.sql
                  </code>{' '}
                  in the Supabase SQL Editor (creates all RLS tables and the private{' '}
                  <code className="font-mono text-slate-200">trade-screenshots</code>{' '}
                  bucket).
                </li>
                <li>
                  Add{' '}
                  <code className="rounded bg-[#0a0e17] px-1 py-0.5 font-mono text-[11px] text-emerald-300">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{' '}
                  and{' '}
                  <code className="rounded bg-[#0a0e17] px-1 py-0.5 font-mono text-[11px] text-emerald-300">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{' '}
                  to your environment variables and redeploy.
                </li>
              </ol>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-lg border border-[#334155] bg-[#162032] py-2 text-xs font-semibold text-white transition hover:bg-[#1f2937]"
              >
                Continue in Local Mode
              </button>
            </div>
          ) : userEmail ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-emerald-300">Cloud Sync Active</p>
                  <p className="mt-0.5 truncate font-mono text-slate-200">{userEmail}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Trades, study roadmap, checklists, notes, and private chart screenshots
                    are isolated to your account with PostgreSQL Row Level Security.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#1f2937] bg-[#0a0e17] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onSignOut();
                    onClose();
                  }}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mode Switcher */}
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#1f2937] bg-[#0a0e17] p-1 text-xs">
                {(
                  [
                    { id: 'signin', label: 'Sign In' },
                    { id: 'signup', label: 'Create Account' },
                    { id: 'magic', label: 'Magic Link' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMode(item.id);
                      setErrorMessage(null);
                      setStatusMessage(null);
                    }}
                    className={`rounded-md py-1.5 font-medium transition ${
                      mode === item.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1 block text-[11px] font-medium text-slate-400"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="trader@example.com"
                      className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                </div>

                {mode !== 'magic' && (
                  <div>
                    <label
                      htmlFor="auth-password"
                      className="mb-1 block text-[11px] font-medium text-slate-400"
                    >
                      Password (min. 8 characters)
                    </label>
                    <div className="relative">
                      <KeyRound
                        className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-password"
                        type="password"
                        required
                        minLength={8}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-lg border border-[#1f2937] bg-[#0a0e17] py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {errorMessage && (
                  <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {errorMessage}
                  </p>
                )}

                {statusMessage && (
                  <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    {statusMessage}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
                >
                  {loading
                    ? 'Authenticating...'
                    : mode === 'signin'
                    ? 'Sign In & Sync Workspace'
                    : mode === 'signup'
                    ? 'Create Cloud Account'
                    : 'Send Magic Sign-In Link'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
