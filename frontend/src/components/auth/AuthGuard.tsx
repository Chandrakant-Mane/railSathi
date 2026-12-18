'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/services/hooks/useAuthStore';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { hydrated, user } = useAuthStore();

  if (!hydrated) {
    return (
      <div className="flex-1 flex items-center justify-center p-gutter-xl">
        <span className="font-body text-body-md text-light-on-surface-variant">Loading…</span>
      </div>
    );
  }

  if (!user) {
    const nextUrl = `/login?next=${encodeURIComponent(pathname || '/')}`;
    return (
      <main className="flex-1 flex flex-col justify-center max-w-md mx-auto w-full px-page-margin py-gutter-xl pb-28">
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-md shadow-sm">
          <span className="w-12 h-12 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              lock
            </span>
          </span>
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-title text-title-md text-light-on-surface">
              Sign in required
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Sign in with your mobile number and Email OTP to save tickets, passes, and trips.
            </p>
          </div>
          <Link
            href={nextUrl}
            className="w-full inline-flex items-center justify-center px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95"
          >
            Sign In to Continue
          </Link>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}
