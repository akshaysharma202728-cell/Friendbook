import React, { useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  updateProfile,
  type ConfirmationResult,
} from 'firebase/auth';
import { Eye, EyeOff, Lock, Mail, Phone, ShieldCheck } from 'lucide-react';
import { auth, formatReadableError, googleAuthProvider } from '../lib/firebase';
import { ASSETS } from '../lib/constants';

type AuthMode = 'login' | 'signup' | 'phone' | 'reset';

export function AuthView() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 80) });
        }
        await sendEmailVerification(cred.user).catch(() => {});
        setInfo('Account created. Please check your inbox to verify your email.');
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('Password reset link sent! Check your email inbox.');
      }
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        });
      }
      const res = await signInWithPhoneNumber(auth, phone.trim(), recaptchaRef.current);
      setConfirmation(res);
      setInfo('Verification code sent via SMS.');
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    setError('');
    setLoading(true);
    try {
      await confirmation.confirm(otp.trim());
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#18191A] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Brand showcase column */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-[#1877F2] text-white font-display font-extrabold text-2xl flex items-center justify-center select-none">
                S
              </div>
              <span className="font-display font-extrabold text-3xl tracking-tight text-[#1877F2]">
                SocialConnect
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#050505] dark:text-[#E4E6EB] leading-tight text-balance max-w-md">
              Connect with friends, share moments, and chat in real time.
            </h1>
            <p className="mt-3 text-[15px] text-[#65676B] dark:text-[#B0B3B8] max-w-md leading-relaxed">
              Posts, 24-hour stories, vertical reels, groups, community pages, and live messaging — all synchronized securely across your devices.
            </p>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-[#3A3B3C] aspect-[16/10] bg-slate-200 dark:bg-[#242526]">
            <img
              src={ASSETS.coverHeroSunset}
              alt="Coastal glass pavilion at dusk"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex flex-col justify-end p-6 text-white">
              <p className="font-display text-lg font-bold">Built for real communities</p>
              <p className="text-xs text-white/85 mt-1">
                Private messaging · Granular post visibility · Community moderation
              </p>
            </div>
          </div>
        </div>

        {/* Auth card column */}
        <div className="lg:col-span-6 flex items-center justify-center">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-2xl p-6 sm:p-8 shadow-sm">
            {/* Primary Google Sign-in */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-slate-300 dark:border-[#3A3B3C] bg-white dark:bg-[#3A3B3C]/60 hover:bg-slate-50 dark:hover:bg-[#3A3B3C] text-[#050505] dark:text-[#E4E6EB] text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Continue with Google
            </button>

            <div className="flex items-center gap-3 my-5">
              <div className="h-px flex-1 bg-slate-200 dark:bg-[#3A3B3C]" />
              <span className="text-xs text-[#65676B] dark:text-[#B0B3B8]">or use email or phone</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-[#3A3B3C]" />
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A] mb-5">
              {([
                { key: 'login', label: 'Sign in' },
                { key: 'signup', label: 'Create' },
                { key: 'phone', label: 'Phone' },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setMode(tab.key);
                    setError('');
                    setInfo('');
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === tab.key
                      ? 'bg-white dark:bg-[#242526] text-[#1877F2] shadow-sm'
                      : 'text-[#65676B] dark:text-[#B0B3B8] hover:text-[#050505] dark:hover:text-[#E4E6EB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {mode === 'phone' ? (
              !confirmation ? (
                <form onSubmit={handleSendPhoneOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1">
                      Phone number (with country code)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#65676B] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 555 010 9999"
                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Sending code...' : 'Send SMS code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1">
                      6-digit verification code
                    </label>
                    <input
                      type="text"
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm font-mono text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Verifying...' : 'Verify & sign in'}
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1">
                      Full name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#65676B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#65676B] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#18191A] text-sm text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#65676B] hover:text-[#050505] dark:hover:text-[#E4E6EB]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {loading
                    ? 'Please wait...'
                    : mode === 'login'
                    ? 'Sign in'
                    : mode === 'signup'
                    ? 'Create account'
                    : 'Send reset link'}
                </button>

                {mode === 'login' && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setInfo('');
                      }}
                      className="text-xs font-medium text-[#1877F2] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                {mode === 'reset' && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => setMode('login')}
                      className="text-xs font-medium text-[#65676B] dark:text-[#B0B3B8] hover:underline"
                    >
                      Back to sign in
                    </button>
                  </div>
                )}
              </form>
            )}

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-xs text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/40">
                {error}
              </div>
            )}
            {info && (
              <div className="mt-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-xs text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                {info}
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#3A3B3C] flex items-center gap-2 text-xs text-[#65676B] dark:text-[#B0B3B8]">
              <ShieldCheck className="w-4 h-4 text-[#1877F2] shrink-0" />
              <span>Protected with verified authentication and private account controls.</span>
            </div>

            <div id="recaptcha-container" />
          </div>
        </div>
      </div>
    </div>
  );
}
