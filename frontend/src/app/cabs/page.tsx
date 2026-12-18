'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { CabPrefill } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

function ProviderGlyph({ id }: { id: 'uber' | 'ola' | 'rapido' }) {
  if (id === 'uber') {
    return (
      <span className="w-14 h-14 rounded-lg bg-light-on-surface text-light-on-primary flex items-center justify-center shrink-0 shadow-sm">
        <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none">
          <path
            d="M5 7v5.5a5.5 5.5 0 0 0 11 0V7h-2.2v5.5a3.3 3.3 0 0 1-6.6 0V7H5z"
            fill="currentColor"
          />
          <rect x="17.5" y="10.5" width="2" height="5" rx="0.5" fill="currentColor" />
        </svg>
      </span>
    );
  }
  if (id === 'ola') {
    return (
      <span className="w-14 h-14 rounded-lg bg-light-emerald text-light-on-emerald flex items-center justify-center shrink-0 shadow-sm">
        <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="3.2" />
          <circle cx="12" cy="12" r="2.4" fill="currentColor" />
        </svg>
      </span>
    );
  }
  return (
    <span className="w-14 h-14 rounded-lg bg-light-amber-container text-light-on-amber-container flex items-center justify-center shrink-0 shadow-sm">
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none">
        <path d="M13 2L4.5 13.5H11L9.5 22L19.5 10.5H13L13 2Z" fill="currentColor" />
      </svg>
    </span>
  );
}

function CabsContent() {
  const searchParams = useSearchParams();
  const destinationParam = searchParams.get('destination') ?? undefined;
  const activeTripId = useRailStore((s) => s.activeTripId);
  const [cabData, setCabData] = useState<CabPrefill | null>(null);

  useEffect(() => {
    void journeyClientService
      .getCabPrefill(activeTripId ?? 'active', destinationParam)
      .then((res) => setCabData(res));
  }, [activeTripId, destinationParam]);

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-background border-b border-light-outline-variant px-page-margin py-gutter-lg flex items-center gap-gutter-md">
        <Link
          href={APP_ROUTES.TRACK}
          aria-label="Go back"
          className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
        </Link>
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <h1 className="font-headline text-headline-lg text-light-on-surface">Book Now</h1>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Tap an app to compare &amp; confirm
          </p>
        </div>
      </header>

      <main className="flex-1 px-page-margin py-gutter-xl pb-28 flex flex-col justify-between gap-gutter-xl">
        <section aria-label="Ride-hailing apps" className="flex flex-col gap-gutter-lg">
          {(cabData?.providers ?? []).map((provider) => (
            <a
              key={provider.id}
              href={provider.deepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-xl shadow-sm flex items-center justify-between gap-gutter-md hover:border-light-primary transition-colors duration-state-change ease-state-change text-left"
            >
              <div className="flex items-center gap-gutter-lg min-w-0">
                <ProviderGlyph id={provider.id} />
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <span className="font-headline text-headline-md text-light-on-surface">
                    {provider.name}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {provider.subtitle}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center px-gutter-lg py-gutter-sm rounded-full bg-light-primary text-light-on-primary font-label text-label-md shrink-0 whitespace-nowrap">
                Open ↗
              </span>
            </a>
          ))}
        </section>

        <footer className="pb-gutter-sm">
          <p className="font-body text-body-sm text-light-on-surface-variant text-center text-pretty px-gutter-md">
            Your pickup ({cabData?.pickupStationName ?? 'Station'}) &amp; drop-off (
            {cabData?.dropoffAddress ?? 'Destination'}) are pre-filled automatically
          </p>
        </footer>
      </main>

      <BottomTabBar activeTab="track" />
    </>
  );
}

export default function BookCabPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-gutter-xl">
          <span className="font-body text-body-md text-light-on-surface-variant">
            Preparing pre-filled cab links…
          </span>
        </div>
      }
    >
      <CabsContent />
    </Suspense>
  );
}
