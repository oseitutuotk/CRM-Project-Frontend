// Pieces shared by the redemption modal and the redemption request pages.
import React, { useEffect, useState } from 'react';
import { AlertTriangle, Info, Lock } from 'lucide-react';

export const inputClass = 'w-full px-3 py-2 bg-slate-50 border rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#183766]/20 focus:border-[#183766] disabled:opacity-60';
export const secondaryButton = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
export const primaryButton = 'px-4 py-2 rounded-lg bg-[#183766] hover:bg-[#122a4e] text-white text-xs font-bold disabled:opacity-50';

export function SignInAgain({ email, isSaving, onSignIn, onSignOut }) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    const res = await onSignIn(password);
    if (!res.ok) {
      // On success, this is removed along with the password.
      setError(res.error);
      setPassword('');
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
      <Notice tone="warning" role="alert" title="Your session has expired">
        Enter your password to continue. Your redemption details are still here, and nothing will be posted
        automatically when you sign in.
      </Notice>
      {error && <Notice tone="error" role="alert">{error}</Notice>}

      <div>
        <label htmlFor="redemption-sign-in-email" className="block text-xs font-bold text-slate-700 mb-1">
          Email address
        </label>
        <input
          id="redemption-sign-in-email"
          type="email"
          value={email}
          readOnly
          autoComplete="username"
          className={`${inputClass} border-slate-200`}
        />
      </div>
      <div>
        <label htmlFor="redemption-sign-in-password" className="block text-xs font-bold text-slate-700 mb-1">
          Password *
        </label>
        <input
          id="redemption-sign-in-password"
          type="password"
          required
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={`${inputClass} border-slate-200`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
        <button type="button" onClick={onSignOut} disabled={submitting || isSaving} className={secondaryButton}>
          Sign out and discard this redemption
        </button>
        <button type="submit" disabled={submitting} className={primaryButton}>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            {submitting ? 'Signing in...' : 'Sign in and continue'}
          </span>
        </button>
      </div>
    </form>
  );
}

export function Notice({ tone = 'info', title, role, children }) {
  const colors = {
    info: 'bg-slate-50 border-slate-300 text-slate-700',
    warning: 'bg-amber-50 border-amber-300 text-amber-900',
    error: 'bg-rose-50 border-rose-300 text-rose-800',
  };
  const Icon = tone === 'info' ? Info : AlertTriangle;
  return (
    <div role={role} className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${colors[tone]}`}>
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 break-words leading-relaxed">
        {title && <strong className="font-bold block">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

export function ReviewBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
      Needs review
    </span>
  );
}

export function ReadingProgress({ onCancel }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-xs text-slate-700">
        <div className="w-4 h-4 border-2 border-slate-300 border-t-[#183766] rounded-full animate-spin shrink-0" aria-hidden="true"></div>
        <div>
          <span className="font-bold">Reading the form...</span>{' '}
          <span className="font-mono">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
          <p className="text-[11px] text-slate-500">This usually takes 10–60 seconds.</p>
        </div>
      </div>
      <button type="button" onClick={onCancel} className={secondaryButton}>Cancel reading</button>
    </div>
  );
}
