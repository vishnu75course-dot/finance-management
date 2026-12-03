import React, { useState, useEffect } from 'react';
import { useNavigate, Link, Navigate, useLocation } from 'react-router-dom';
import { Lock, Eye, EyeOff, KeyRound, X, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useData } from '../DataContext';
import { login as apiLogin, forgotPassword as apiForgotPassword } from '../services/api';

export default function Login() {
  const { login, isAuthenticated, loading } = useData();
  const navigate = useNavigate();
  const location = useLocation();
  const initialSuccess = (location.state as { successMessage?: string } | null)?.successMessage || null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(initialSuccess);

  // Clear any browser-autofilled values on mount
  useEffect(() => {
    setEmail('');
    setPassword('');
  }, []);

  // Forgot password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!loading && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const validate = () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Email address is required.');
      return false;
    }
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return false;
    }
    if (!password) {
      setError('Password is required.');
      return false;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return false;
    }
    return true;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validate()) return;

    setIsLoading(true);
    try {
      const response = await apiLogin({
        email: email.trim(),
        password,
      });

      if (response.status === 'success' && response.data?.access_token) {
        const apiUser = response.data.user || {};
        if (response.data.refresh_token) {
          localStorage.setItem('ff_refresh_token', response.data.refresh_token);
        }
        login(
          {
            ...apiUser,
            name: apiUser.user_metadata?.name || apiUser.name || apiUser.email?.split('@')[0] || 'User',
            email: apiUser.email || email.trim(),
          },
          response.data.access_token
        );
        navigate('/', { replace: true });
      } else {
        setError(response.message || 'Invalid email or password.');
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network') || msg.toLowerCase().includes('failed')) {
        setError('Cannot connect to server. Make sure the backend is running (npm run dev in the project folder).');
      } else {
        setError('Unable to reach the authentication server. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetMessage(null);

    const trimmed = resetEmail.trim();
    if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
      setResetMessage({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    setResetLoading(true);
    try {
      const response = await apiForgotPassword(trimmed);
      if (response.status === 'success') {
        setResetMessage({
          type: 'success',
          text: response.message || 'Password reset link sent to your email.',
        });
      } else {
        setResetMessage({
          type: 'error',
          text: response.message || 'Could not send reset email.',
        });
      }
    } catch {
      setResetMessage({
        type: 'error',
        text: 'Unable to reach the server. Please try again.',
      });
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="relative w-full max-w-md bg-white rounded-xl p-6 shadow-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>

            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              <KeyRound size={20} />
            </div>

            <h2 className="text-xl font-bold text-slate-900 mb-1">Reset Password</h2>
            <p className="text-sm text-slate-500 mb-5">
              Enter your account email and we will send you a password reset link.
            </p>

            {resetMessage && (
              <div
                className={`mb-4 p-3 rounded-lg flex items-center gap-2.5 text-sm border ${
                  resetMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {resetMessage.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{resetMessage.text}</span>
              </div>
            )}

            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={resetLoading}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {resetLoading ? <Loader2 size={16} className="animate-spin" /> : 'Send Reset Link'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Centered Sign In Card */}
      <div className="w-full max-w-[440px] bg-white rounded-xl border border-slate-200/80 shadow-sm p-8">
        <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center mb-5">
          <Lock size={18} />
        </div>

        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Sign In to FinFlow
        </h1>
        <p className="text-sm text-slate-500 mt-1.5 mb-6 leading-relaxed">
          Access your personal finance workspace and financial insights.
        </p>

        {successMessage && (
          <div className="mb-5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {error && (
          <div className="mb-5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-500 hover:text-rose-700 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4" autoComplete="off" noValidate>
          {/* Hidden honeypot inputs to prevent browser autofill targeting the real inputs */}
          <input type="text" name="username" style={{ display: 'none' }} tabIndex={-1} aria-hidden="true" readOnly />
          <input type="password" name="password" style={{ display: 'none' }} tabIndex={-1} aria-hidden="true" readOnly />
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Email Address <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              name="finflow_login_email_x"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="off"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Password <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setResetMessage(null);
                  setShowForgotModal(true);
                }}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="finflow_login_password_x"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="new-password"
                className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full mt-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? <Loader2 size={16} className="animate-spin" /> : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-100 text-center space-y-2">
          <p className="text-sm text-slate-600">
            New to FinFlow?{' '}
            <Link to="/register" className="text-blue-600 font-semibold hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
