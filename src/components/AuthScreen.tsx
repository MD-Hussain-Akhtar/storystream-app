import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  Eye,
  EyeOff,
  Film,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  AuthResponse,
  fetchAuthMeta,
  loginAccount,
  requestSignupVerification,
  resendSignupVerification,
  VerificationRequestResponse,
  verifySignupCode,
} from '../lib/api';

interface AuthScreenProps {
  onAuthenticated: (auth: AuthResponse) => void;
  sessionNotice?: string | null;
  onDismissNotice?: () => void;
}

export function AuthScreen({
  onAuthenticated,
  sessionNotice,
  onDismissNotice,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'signup' | 'login'>(sessionNotice ? 'login' : 'signup');
  const [signupStep, setSignupStep] = useState<'details' | 'verify'>('details');

  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [verification, setVerification] = useState<VerificationRequestResponse | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAuthMeta()
      .then((meta) => {
        if (meta.hasAccounts) {
          setMode('login');
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchMode = (nextMode: 'signup' | 'login') => {
    setMode(nextMode);
    setSignupStep('details');
    setVerification(null);
    setOtpCode('');
    setError(null);
    onDismissNotice?.();
  };

  const handleRequestVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await requestSignupVerification({
        displayName,
        handle,
        email,
        password,
      });
      setVerification(res);
      setOtpCode('');
      setSignupStep('verify');
      setResendCooldown(20);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verification) return;
    setError(null);
    setSubmitting(true);

    try {
      const auth = await verifySignupCode({
        verificationId: verification.verificationId,
        code: otpCode,
      });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Check your 6-digit code.');
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!verification || resendCooldown > 0 || resending) return;
    setError(null);
    setResending(true);
    try {
      const res = await resendSignupVerification(verification.verificationId);
      setVerification(res);
      setOtpCode('');
      setResendCooldown(20);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification code.');
    } finally {
      setResending(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const auth = await loginAccount({ identifier, password });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed. Check your credentials.');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-full w-full items-center justify-center overflow-y-auto bg-[#18191a] px-4 py-8 text-zinc-50 lg:bg-zinc-950">
      {/* Subtle Ambient Background Accents */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#2e89ff]/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-[#ff2e63]/10 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#242526] ring-1 ring-[#3e4042] shadow-[0_0_36px_rgba(46,137,255,0.2)]">
            <Film className="h-7 w-7 text-[#2e89ff]" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#e4e6eb]">Velo</h1>
          <p className="mt-2 max-w-xs text-sm text-[#b0b3b8]">
            {mode === 'signup'
              ? signupStep === 'verify'
                ? 'Verify your Gmail address to activate your creator account.'
                : 'Create a verified account to upload videos, connect, and chat.'
              : 'Sign in to watch videos, connect with people, and chat live.'}
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-[#3e4042]/90 bg-[#242526] p-5 shadow-2xl sm:rounded-3xl sm:p-7 lg:border-zinc-800/90 lg:bg-zinc-900/75">
          {sessionNotice && (
            <div
              role="alert"
              className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs leading-relaxed text-rose-200"
            >
              <span>{sessionNotice}</span>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="shrink-0 font-semibold text-rose-300 hover:text-white"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {signupStep === 'details' && (
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-[#18191a] p-1 ring-1 ring-[#3e4042]/80 lg:bg-zinc-950">
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'signup'
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Sign Up
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Log In
              </button>
            </div>
          )}

          {mode === 'signup' && signupStep === 'verify' && verification ? (
            /* Step 2: 6-Digit Gmail Verification */
            <form onSubmit={handleVerifyCode} className="space-y-5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setSignupStep('details');
                    setError(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Edit details
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00f2ea]">
                  <ShieldCheck className="h-4 w-4" />
                  Gmail Verification
                </span>
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 p-4">
                <p className="text-xs text-zinc-400">
                  {verification.emailSent
                    ? 'We sent a 6-digit verification code to:'
                    : 'Verification code generated for:'}
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-white">
                  {verification.email}
                </p>

                {!verification.smtpConfigured && verification.previewCode && (
                  <div className="mt-3 border-t border-zinc-800 pt-3">
                    <p className="text-[11px] leading-relaxed text-zinc-400">
                      Gmail SMTP is not configured in Secrets yet, so your 6-digit verification code
                      is shown here to complete signup:
                    </p>
                    <p className="mt-2 font-mono text-2xl font-bold tracking-[0.28em] text-[#00f2ea] tabular-nums">
                      {verification.previewCode}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="auth-otp-code"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="auth-otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  className="h-13 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-4 text-center font-mono text-xl font-bold tracking-[0.35em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || otpCode.length !== 6}
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#ff2e63] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-[#ff2e63]/20 transition-all hover:bg-[#ff4274] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Verifying...' : 'Verify & Create Account'}
              </button>

              <div className="flex items-center justify-center pt-1">
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendCooldown > 0 || resending}
                  className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white disabled:cursor-not-allowed disabled:text-zinc-500"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                  {resendCooldown > 0
                    ? `Resend code in ${resendCooldown}s`
                    : 'Resend verification code'}
                </button>
              </div>
            </form>
          ) : mode === 'signup' ? (
            /* Step 1: Account Details */
            <form onSubmit={handleRequestVerification} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Display Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-handle"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Username
                </label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-handle"
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    autoComplete="username"
                    value={handle}
                    onChange={(e) =>
                      setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))
                    }
                    placeholder="username"
                    className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Gmail / Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="yourname@gmail.com"
                    className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-12 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#ff2e63] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-[#ff2e63]/20 transition-all hover:bg-[#ff4274] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Sending verification code...' : 'Send Gmail Verification Code'}
              </button>
            </form>
          ) : (
            /* Log In Form */
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-identifier"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Username or Gmail
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="@username or yourname@gmail.com"
                    className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-login-password"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="auth-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-12 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#ff2e63] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-[#ff2e63]/20 transition-all hover:bg-[#ff4274] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Log In'}
              </button>
            </form>
          )}

          {signupStep === 'details' && (
            <p className="mt-5 text-center text-xs text-zinc-400">
              {mode === 'signup' ? 'Already have an account?' : 'Need a new account?'}{' '}
              <button
                type="button"
                onClick={() => switchMode(mode === 'signup' ? 'login' : 'signup')}
                className="font-semibold text-[#00f2ea] hover:underline"
              >
                {mode === 'signup' ? 'Log In' : 'Sign Up'}
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
