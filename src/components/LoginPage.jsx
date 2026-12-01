import React, { useState } from 'react';
import { Lock, Mail, ArrowRight, AlertCircle } from 'lucide-react';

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
    <div className="min-h-screen bg-[#f7f8fa] flex flex-col justify-between font-sans text-gray-900">
      {/* Top Bar */}
      <header className="bg-white border-b border-gray-200 px-6 h-14 flex items-center">
        <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-[#183766] flex items-center justify-center text-white font-bold text-xs tracking-tight">
              MP
            </div>
            <span className="font-semibold text-sm text-gray-900 tracking-tight">
              MicroPhoenix
            </span>
          </div>
          <span className="text-xs text-gray-500">Pension Administration CRM</span>
        </div>
      </header>

      {/* Centered Sign-In Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm bg-white rounded-lg border border-gray-200 p-7 shadow-xs">
          <div className="mb-6">
            <h1 className="text-lg font-semibold text-gray-900 tracking-tight">
              Sign in to MicroPhoenix
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Enter your account credentials to continue.
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs font-medium text-[#b91c1c] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-gray-700 mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoFocus
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mp-input pl-9 pr-3 py-2"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-gray-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                <input
                  id="login-password"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mp-input pl-9 pr-3 py-2"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mp-btn-primary w-full py-2.5 flex items-center justify-center gap-2"
            >
              <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
              {!submitting && <ArrowRight className="w-3.5 h-3.5" />}
            </button>
          </form>

          <p className="mt-5 pt-4 border-t border-gray-100 text-[11px] text-gray-500 text-center">
            User accounts are managed by system administrators.
          </p>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 py-4 px-6 text-xs text-gray-500">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <span className="font-medium text-gray-700">MicroPhoenix</span>
          <span className="text-[11px] text-gray-400">Pension Administration CRM</span>
        </div>
      </footer>
    </div>
  );
}
