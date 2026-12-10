import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { AuthBackground, rise } from '../../components/auth/AuthBackground.js';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const rawFrom = (location.state as { from?: { pathname?: string } })?.from?.pathname;
  // Settings and auth routes must NEVER be a post-login redirect destination
  const isExcludedDestination =
    !rawFrom ||
    rawFrom === '/settings' ||
    rawFrom.startsWith('/onboarding') ||
    rawFrom === '/login' ||
    rawFrom === '/signup' ||
    rawFrom === '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const userAccounts = await login({ email: email.trim(), password });
      const hasActiveConsent = userAccounts.some((acc) => acc.consent_granted === 1);

      if (hasActiveConsent) {
        // Authenticated user with connected account lands on Dashboard (or valid deep link)
        const target = !isExcludedDestination ? rawFrom : '/dashboard';
        navigate(target, { replace: true });
      } else {
        // Authenticated user without connected account lands on connect-account onboarding
        navigate('/onboarding/connect-account', { replace: true });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Invalid credentials. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass =
    'peer w-full h-[52px] pl-12 rounded-2xl bg-surface-container-low border border-outline-variant/70 text-text-primary text-body-lg placeholder:text-text-metadata/70 transition-all duration-200 hover:border-outline focus:outline-none focus:bg-white focus:border-text-primary focus:ring-4 focus:ring-text-primary/[0.06]';
  const iconClass =
    'material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[20px] text-text-metadata transition-colors duration-200 peer-focus:text-text-primary pointer-events-none';

  return (
    <div className="auth-page-in relative min-h-screen min-h-[100dvh] w-full overflow-hidden bg-background text-text-primary antialiased font-body-sm flex items-center justify-center px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <AuthBackground />

      <div className="relative z-10 w-full max-w-[400px] flex flex-col items-center">
        {/* Card */}
        <div className="auth-card-in w-full rounded-[2rem] bg-white/85 backdrop-blur-xl border border-white shadow-[0_1px_2px_rgba(17,17,19,0.04),0_24px_60px_-12px_rgba(17,17,19,0.14)] px-6 py-8 sm:px-8">
          {/* Brand + welcome */}
          <div className="flex flex-col items-center text-center">
            <div className="auth-rise" style={rise(0)}>
              <div className="auth-float w-14 h-14 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-[0_10px_24px_-6px_rgba(17,17,19,0.35)]">
                <span className="material-symbols-outlined icon-filled text-[28px]" aria-hidden="true">
                  donut_large
                </span>
              </div>
            </div>
            <p className="auth-rise mt-4 text-body-sm font-medium text-text-secondary" style={rise(1)}>
              Spend Analysis
            </p>
            <h1 className="auth-rise mt-1 text-[28px] leading-9 font-semibold tracking-tight" style={rise(2)}>
              Welcome back
            </h1>
            <p className="auth-rise mt-1.5 text-body-sm text-text-secondary" style={rise(3)}>
              Sign in to continue managing your spending.
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {infoMessage && !errorMessage && (
              <div
                role="status"
                className="auth-alert p-3.5 rounded-2xl bg-pastel-blue/70 text-[#1D4ED8] text-body-sm flex items-start gap-2"
              >
                <span className="material-symbols-outlined text-lg shrink-0" aria-hidden="true">info</span>
                <span>{infoMessage}</span>
              </div>
            )}
            {errorMessage && (
              <div
                key={errorMessage}
                role="alert"
                className="auth-shake p-3.5 rounded-2xl bg-pastel-red/80 text-[#B42318] text-body-sm flex items-start gap-2"
              >
                <span className="material-symbols-outlined text-lg shrink-0" aria-hidden="true">error</span>
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Email Field */}
            <div className="auth-rise" style={rise(4)}>
              <label className="block text-body-sm font-medium text-text-primary mb-2" htmlFor="email">
                Email
              </label>
              <div className="relative">
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  className={`${inputClass} pr-4`}
                />
                <span className={iconClass} aria-hidden="true">mail</span>
              </div>
            </div>

            {/* Password Field */}
            <div className="auth-rise" style={rise(5)}>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-body-sm font-medium text-text-primary" htmlFor="password">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setInfoMessage(
                      "Password reset isn't available in this demo yet. Use your registered password or create a new account."
                    );
                  }}
                  className="text-body-sm font-medium text-accent-insight-blue hover:opacity-75 transition-opacity cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className={`${inputClass} pr-12`}
                />
                <span className={iconClass} aria-hidden="true">lock</span>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-text-metadata hover:text-text-primary hover:bg-surface-container-high active:scale-90 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/20"
                >
                  <span key={String(showPassword)} className="material-symbols-outlined text-xl animate-scale-in" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <div className="auth-rise pt-1" style={rise(6)}>
              <button
                type="submit"
                disabled={isSubmitting}
                className="group auth-sheen w-full h-[52px] btn-primary text-body-lg hover:-translate-y-px hover:shadow-[0_12px_28px_-6px_rgba(17,17,19,0.4)] active:translate-y-0 active:scale-[0.98] transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[18px]" aria-hidden="true">
                      progress_activity
                    </span>
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Log in</span>
                    <span
                      className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Sign Up Link */}
            <p className="auth-rise text-center text-body-sm text-text-secondary" style={rise(7)}>
              Don't have an account?{' '}
              <Link
                to="/signup"
                className="relative font-semibold text-text-primary after:absolute after:left-0 after:-bottom-0.5 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-text-primary after:transition-transform after:duration-200 hover:after:scale-x-100"
              >
                Create account
              </Link>
            </p>
          </form>
        </div>

        {/* Trust Note */}
        <div className="auth-rise mt-6 flex flex-col items-center gap-2.5 text-center px-4" style={rise(8)}>
          <span className="badge bg-pastel-green">
            <span className="material-symbols-outlined icon-filled text-[14px] text-status-success" aria-hidden="true">
              verified_user
            </span>
            Consent-based &amp; secure
          </span>
          <p className="text-metadata text-text-metadata leading-relaxed max-w-[320px]">
            Your financial information is accessed through consent-based connections. We never ask for your bank password or UPI PIN.
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
