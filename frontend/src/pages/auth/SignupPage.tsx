import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { LegalSheet, type LegalDocument } from '../legal/LegalPage.js';
import { AuthBackground, rise } from '../../components/auth/AuthBackground.js';

const inputClass =
  'peer w-full h-[52px] pl-12 rounded-2xl bg-surface-container-low border text-text-primary text-body-lg placeholder:text-text-metadata/70 transition-all duration-200 focus:outline-none focus:bg-white focus:ring-4';
const okBorder = 'border-outline-variant/70 hover:border-outline focus:border-text-primary focus:ring-text-primary/[0.06]';
const badBorder = 'border-status-error/60 focus:border-status-error focus:ring-status-error/10';
const iconClass =
  'material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[20px] text-text-metadata transition-colors duration-200 peer-focus:text-text-primary pointer-events-none';

// Indian mobile numbers: 10 digits starting with 6, 7, 8 or 9
const isValidIndianMobile = (digits: string) => /^[6-9]\d{9}$/.test(digits);

const STRENGTH = [
  { label: 'Too short', color: 'bg-status-error', text: 'text-status-error' },
  { label: 'Weak', color: 'bg-status-error', text: 'text-status-error' },
  { label: 'Fair', color: 'bg-status-warning', text: 'text-status-warning' },
  { label: 'Good', color: 'bg-accent-insight-blue', text: 'text-accent-insight-blue' },
  { label: 'Strong', color: 'bg-status-success', text: 'text-status-success' },
];

function passwordScore(pw: string): number {
  if (pw.length < 6) return 0;
  let score = 1;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

const EyeToggle: React.FC<{ shown: boolean; onToggle: () => void }> = ({ shown, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={shown ? 'Hide password' : 'Show password'}
    className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-text-metadata hover:text-text-primary hover:bg-surface-container-high active:scale-90 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/20"
  >
    <span key={String(shown)} className="material-symbols-outlined text-xl animate-scale-in" aria-hidden="true">
      {shown ? 'visibility_off' : 'visibility'}
    </span>
  </button>
);

export const SignupPage: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocument | null>(null);

  const { signup } = useAuth();
  const navigate = useNavigate();

  const score = passwordScore(password);
  const phoneInvalid = phone.length === 10 && !isValidIndianMobile(phone);
  const passwordsMatch = confirmPassword.length > 0 && confirmPassword === password;
  const passwordsMismatch = confirmPassword.length > 0 && confirmPassword.length >= password.length && !passwordsMatch;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    if (!isValidIndianMobile(phone)) {
      setErrorMessage('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    if (!agreeTerms) {
      setErrorMessage('Please agree to the Terms of Service and Privacy Policy.');
      return;
    }

    setIsSubmitting(true);
    try {
      await signup({
        name: fullName.trim(),
        email: email.trim(),
        phone: `+91${phone}`,
        password,
      });
      // Navigate to onboarding profile setup flow
      navigate('/onboarding/profile-setup');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen min-h-[100dvh] w-full overflow-hidden bg-background text-text-primary antialiased font-body-sm flex items-center justify-center px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <AuthBackground />

      <div className="relative z-10 w-full max-w-[400px] flex flex-col items-center">
        <div className="auth-card-in w-full rounded-[2rem] bg-white/85 backdrop-blur-xl border border-white shadow-[0_1px_2px_rgba(17,17,19,0.04),0_24px_60px_-12px_rgba(17,17,19,0.14)] px-6 py-8 sm:px-8">
          {/* Brand + heading */}
          <div className="flex flex-col items-center text-center">
            <div className="auth-rise" style={rise(0)}>
              <div className="auth-float w-14 h-14 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-[0_10px_24px_-6px_rgba(17,17,19,0.35)]">
                <span className="material-symbols-outlined icon-filled text-[28px]" aria-hidden="true">donut_large</span>
              </div>
            </div>
            <p className="auth-rise mt-4 text-body-sm font-medium text-text-secondary" style={rise(1)}>
              Spend Analysis
            </p>
            <h1 className="auth-rise mt-1 text-[28px] leading-9 font-semibold tracking-tight" style={rise(2)}>
              Create your account
            </h1>
            <p className="auth-rise mt-1.5 text-body-sm text-text-secondary" style={rise(3)}>
              Start understanding your spending in minutes.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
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

            {/* Full name */}
            <div className="auth-rise" style={rise(4)}>
              <label className="block text-body-sm font-medium mb-2" htmlFor="fullName">Full name</label>
              <div className="relative">
                <input
                  id="fullName"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  required
                  className={`${inputClass} ${okBorder} pr-4`}
                />
                <span className={iconClass} aria-hidden="true">person</span>
              </div>
            </div>

            {/* Email */}
            <div className="auth-rise" style={rise(5)}>
              <label className="block text-body-sm font-medium mb-2" htmlFor="email">Email</label>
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
                  className={`${inputClass} ${okBorder} pr-4`}
                />
                <span className={iconClass} aria-hidden="true">mail</span>
              </div>
            </div>

            {/* Mobile number (India, +91) */}
            <div className="auth-rise" style={rise(6)}>
              <label className="block text-body-sm font-medium mb-2" htmlFor="phone">Mobile number</label>
              <div className="relative">
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel-national"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="98765 43210"
                  required
                  aria-invalid={phoneInvalid}
                  className={`${inputClass} ${phoneInvalid ? badBorder : okBorder} !pl-[5.5rem] pr-12 tracking-wide`}
                />
                <span className={iconClass} aria-hidden="true">call</span>
                <span className="absolute left-11 top-1/2 -translate-y-1/2 text-body-lg font-medium text-text-primary pointer-events-none">
                  +91
                </span>
                <span className="absolute left-[4.6rem] top-1/2 -translate-y-1/2 h-5 w-px bg-outline-variant pointer-events-none" aria-hidden="true" />
                {isValidIndianMobile(phone) && (
                  <span className="material-symbols-outlined icon-filled absolute right-4 top-1/2 -translate-y-1/2 text-[20px] text-status-success animate-scale-in" aria-hidden="true">
                    check_circle
                  </span>
                )}
              </div>
              {phoneInvalid && (
                <p className="auth-alert mt-1.5 text-metadata text-status-error">Indian mobile numbers start with 6, 7, 8 or 9.</p>
              )}
            </div>

            {/* Password + strength meter */}
            <div className="auth-rise" style={rise(7)}>
              <label className="block text-body-sm font-medium mb-2" htmlFor="password">Password</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  className={`${inputClass} ${okBorder} pr-12`}
                />
                <span className={iconClass} aria-hidden="true">lock</span>
                <EyeToggle shown={showPassword} onToggle={() => setShowPassword(!showPassword)} />
              </div>
              <div
                className={`grid transition-all duration-300 ease-out ${password ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0'}`}
                aria-hidden={!password}
              >
                <div className="overflow-hidden">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ease-out ${STRENGTH[score].color}`}
                            style={{ width: score >= n ? '100%' : '0%' }}
                          />
                        </div>
                      ))}
                    </div>
                    <span className={`text-metadata font-semibold w-16 text-right transition-colors ${STRENGTH[score].text}`}>
                      {STRENGTH[score].label}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Confirm password */}
            <div className="auth-rise" style={rise(8)}>
              <label className="block text-body-sm font-medium mb-2" htmlFor="confirmPassword">Confirm password</label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  required
                  aria-invalid={passwordsMismatch}
                  className={`${inputClass} ${passwordsMismatch ? badBorder : okBorder} pr-12`}
                />
                <span className={iconClass} aria-hidden="true">lock_reset</span>
                <EyeToggle shown={showConfirmPassword} onToggle={() => setShowConfirmPassword(!showConfirmPassword)} />
              </div>
              {(passwordsMatch || passwordsMismatch) && (
                <p
                  key={passwordsMatch ? 'match' : 'mismatch'}
                  className={`auth-alert mt-1.5 flex items-center gap-1 text-metadata ${passwordsMatch ? 'text-status-success' : 'text-status-error'}`}
                >
                  <span className="material-symbols-outlined icon-filled text-[14px] animate-scale-in" aria-hidden="true">
                    {passwordsMatch ? 'check_circle' : 'cancel'}
                  </span>
                  {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                </p>
              )}
            </div>

            {/* Terms checkbox (custom, animated tick) */}
            <div className="auth-rise pt-1" style={rise(9)}>
              <label className="group flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="peer sr-only"
                />
                <span className="mt-0.5 w-5 h-5 shrink-0 rounded-md border-[1.5px] border-outline bg-white flex items-center justify-center transition-all duration-200 group-hover:border-text-primary group-active:scale-90 peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:ring-4 peer-focus-visible:ring-text-primary/10">
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" aria-hidden="true">
                    <path d="M3.5 8.5l3 3 6-7" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="check-tick" />
                  </svg>
                </span>
                <span className="text-body-sm text-text-secondary leading-snug">
                  I agree to the{' '}
                  <button type="button" onClick={(e) => { e.preventDefault(); setLegalDoc('terms'); }} className="text-text-primary font-medium underline underline-offset-2 cursor-pointer">
                    Terms of Service
                  </button>{' '}
                  and{' '}
                  <button type="button" onClick={(e) => { e.preventDefault(); setLegalDoc('privacy'); }} className="text-text-primary font-medium underline underline-offset-2 cursor-pointer">
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>
            </div>

            {/* Submit */}
            <div className="auth-rise pt-2" style={rise(10)}>
              <button
                type="submit"
                disabled={isSubmitting}
                className="group auth-sheen w-full h-[52px] btn-primary text-body-lg hover:-translate-y-px hover:shadow-[0_12px_28px_-6px_rgba(17,17,19,0.4)] active:translate-y-0 active:scale-[0.98] transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[18px]" aria-hidden="true">progress_activity</span>
                    <span>Creating account...</span>
                  </>
                ) : (
                  <>
                    <span>Create account</span>
                    <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true">
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </div>

            <p className="auth-rise text-center text-body-sm text-text-secondary" style={rise(11)}>
              Already have an account?{' '}
              <Link
                to="/login"
                className="relative font-semibold text-text-primary after:absolute after:left-0 after:-bottom-0.5 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-text-primary after:transition-transform after:duration-200 hover:after:scale-x-100"
              >
                Log in
              </Link>
            </p>
          </form>
        </div>

        <div className="auth-rise mt-6 flex justify-center" style={rise(12)}>
          <span className="badge bg-pastel-green">
            <span className="material-symbols-outlined icon-filled text-[14px] text-status-success" aria-hidden="true">verified_user</span>
            We never ask for your bank password or UPI PIN
          </span>
        </div>
      </div>

      <LegalSheet doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
};

export default SignupPage;
