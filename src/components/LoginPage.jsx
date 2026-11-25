import React, { useState } from 'react';
import { Lock, Mail, ArrowRight, AlertCircle, ShieldCheck } from 'lucide-react';

export default function LoginPage({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await onLogin(email, password);
      if (!res.ok) {
        setError(res.error || 'Invalid credentials. Please verify your email and password.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between font-sans selection:bg-[#0f1d33] selection:text-white">
      {/* Top Corporate Bar */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0f1d33] flex items-center justify-center text-white border border-[#182b49] shadow-xs">
              <span className="font-serif font-black text-lg text-[#c59b27] tracking-wider select-none">P</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[#0f1d33] tracking-tight">Petra Trust</span>
                <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-[#fbf7ec] text-[#937119] border border-[#ecdab1]">
                  Trustee
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium -mt-0.5">Pension Administration Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#c59b27]" />
            <span>Authorized Personnel Only</span>
          </div>
        </div>
      </div>

      {/* Centered Sign-In Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg p-7 sm:p-8 animate-fadeIn">
          <div className="mb-6">
            <div className="w-11 h-11 rounded-xl bg-[#0f1d33] flex items-center justify-center text-[#c59b27] mb-4 shadow-xs">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-extrabold text-[#0f1d33] tracking-tight">
              Trustee Portal Sign In
            </h1>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Sign in with your corporate trustee or member credentials to access pension administration records.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Corporate Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="email"
                  required
                  autoFocus
                  placeholder="name@petratrust.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0f1d33]/20 focus:border-[#0f1d33] transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0f1d33]/20 focus:border-[#0f1d33] transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 mt-2 rounded-lg bg-[#0f1d33] hover:bg-[#182b49] text-white font-bold text-xs shadow-xs hover:shadow-md active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting ? 'Signing In...' : 'Sign In to Portal'}
              {!submitting && <ArrowRight className="w-3.5 h-3.5 text-[#c59b27]" />}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-[11px] text-slate-400 text-center">
            New user accounts are provisioned by a system administrator in User Accounts.
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700">Petra Trust Company Limited</span>
            <span>·</span>
            <span>Licensed Corporate Trustee</span>
          </div>
          <span className="text-[11px] text-slate-400">Confidential & Proprietary</span>
        </div>
      </footer>
    </div>
  );
}
