'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useAuthStore } from '@/services/hooks/useAuthStore';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || APP_ROUTES.HOME;

  const { requestOtp, verifyOtp } = useAuthStore();

  const [step, setStep] = useState<'DETAILS' | 'OTP'>('DETAILS');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [cognitoSession, setCognitoSession] = useState<string | null>(null);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await requestOtp({
        email,
        fullName,
        phone,
      });
      setCognitoSession(res.session ?? null);
      setDevOtpHint(res.devOtp ?? null);
      setStep('OTP');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await verifyOtp({
        email,
        otp,
        session: cognitoSession,
        fullName,
        phone,
      });
      router.push(nextPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex-1 flex flex-col justify-center max-w-md mx-auto w-full px-page-margin py-gutter-xl pb-28">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-title text-title-lg text-light-on-surface">
            {step === 'DETAILS' ? 'Sign in to RailSaathi' : 'Enter verification code'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {step === 'DETAILS'
              ? 'Verify with Email OTP and save your mobile number for alerts.'
              : `We sent a 6-digit code to ${email}`}
          </p>
        </div>

        {step === 'DETAILS' ? (
          <form onSubmit={handleRequestOtp} className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Full Name
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                required
                className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Mobile Number
              </span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                required
                className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Email Address (for OTP)
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            {errorMsg && (
              <p role="alert" className="font-body text-body-sm text-light-error">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'Sending OTP…' : 'Send OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-gutter-md">
            {devOtpHint && (
              <div className="rounded-md bg-light-primary-container/50 px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-primary-container">
                Local Dev OTP: <strong>{devOtpHint}</strong>
              </div>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                6-Digit OTP
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter 6-digit code"
                required
                className="w-full rounded-md border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-mono text-title-md tracking-widest text-center text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            {errorMsg && (
              <p role="alert" className="font-body text-body-sm text-light-error">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'Verifying…' : 'Verify & Sign In'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('DETAILS');
                setOtp('');
                setErrorMsg(null);
              }}
              className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary"
            >
              Change email or mobile number
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <>
      <AppHeader title="Sign In" backHref={APP_ROUTES.HOME} />
      <Suspense fallback={<div className="flex-1" />}>
        <LoginForm />
      </Suspense>
      <BottomTabBar />
    </>
  );
}
