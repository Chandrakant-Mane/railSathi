'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { APP_ROUTES } from '@/constant/appConstants';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useRailStore } from '@/services/hooks/useRailStore';

export default function TrackJourneysPage() {
  const router = useRouter();
  const { trips, loading, deleteTripLeg } = useRailStore();
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleBookCab = () => {
    const query = dropoffAddress.trim()
      ? `?destination=${encodeURIComponent(dropoffAddress.trim())}`
      : '';
    router.push(`${APP_ROUTES.CABS}${query}`);
  };

  return (
    <>
      <AppHeader title="Journeys" />

      <AuthGuard>
      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md" aria-label="Saved journeys">
          {!loading && trips.length === 0 && (
            <div className="md:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
              <p className="font-title text-title-sm text-light-on-surface">
                No journeys added
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Upload an IRCTC or UTS ticket to track your trains here.
              </p>
              <Link
                href={APP_ROUTES.SCAN}
                className="mt-gutter-xs inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95"
              >
                Add Ticket
              </Link>
            </div>
          )}
          {trips
            .flatMap((trip) =>
              [
                trip.leg1,
                ...(trip.leg2 ? [trip.leg2] : []),
                ...(trip.additionalLegs ?? []),
              ].map((leg) => ({ trip, leg })),
            )
            .map(({ trip, leg }) => {
              const isMissed = trip.riskLevel === 'MISSED' || trip.riskLevel === 'HIGH_RISK';
              const delayTextClass =
                leg.delayMinutes > 0
                  ? isMissed
                    ? 'text-light-error'
                    : 'text-light-amber'
                  : 'text-light-emerald';

              return (
                <article
                  key={`${trip.tripId}-leg-${leg.legNumber}`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl shadow-sm overflow-hidden flex flex-col hover:border-light-primary/60 transition-colors duration-state-change ease-state-change"
                >
                  <Link href={APP_ROUTES.TRACK_DETAIL(trip.tripId)} className="p-gutter-lg flex flex-col gap-gutter-md">
                    <header className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex items-start gap-gutter-md min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            train
                          </span>
                        </span>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="font-mono text-label-sm text-light-primary tracking-wide tabular-nums">
                            TRAIN {leg.trainNo}
                          </span>
                          <h2 className="font-headline text-title-md text-light-on-surface leading-snug break-words">
                            {leg.trainName}
                          </h2>
                        </div>
                      </div>
                    </header>

                    <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 p-gutter-md flex flex-col gap-gutter-sm">
                      <div className="flex items-center gap-gutter-sm">
                        <span className="font-body text-body-sm font-medium text-light-on-surface flex-1 min-w-0 break-words">
                          {leg.fromStation}
                        </span>
                        <div className="flex items-center gap-1 shrink-0 px-1" aria-hidden="true">
                          <span className="w-1.5 h-1.5 rounded-full bg-light-primary" />
                          <span className="w-5 border-t border-dashed border-light-outline" />
                          <span className="material-symbols-outlined text-[15px] text-light-primary">
                            arrow_forward
                          </span>
                        </div>
                        <span className="font-body text-body-sm font-medium text-light-on-surface flex-1 min-w-0 text-right break-words">
                          {leg.toStation}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/50">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-label text-[11px] uppercase tracking-wide text-light-on-surface-variant">
                            Departure
                          </span>
                          <span className="font-mono text-mono-sm font-medium text-light-on-surface tabular-nums">
                            {leg.scheduledDeparture}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5 text-right">
                          <span className="font-label text-[11px] uppercase tracking-wide text-light-on-surface-variant">
                            Arrival
                          </span>
                          <span className={`font-mono text-mono-sm font-medium tabular-nums ${delayTextClass}`}>
                            {leg.scheduledArrival}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>

                  <footer className="px-gutter-lg py-gutter-sm bg-light-surface-container-low/50 border-t border-light-outline-variant/70 flex items-center justify-between gap-gutter-sm">
                    <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                      PNR {leg.pnr}
                    </span>
                    <div className="flex items-center gap-gutter-sm shrink-0">
                      <button
                        type="button"
                        disabled={deletingId === `${trip.tripId}-${leg.legNumber}`}
                        onClick={async () => {
                          const key = `${trip.tripId}-${leg.legNumber}`;
                          setDeletingId(key);
                          try {
                            await deleteTripLeg(trip.tripId, leg.legNumber);
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        className="px-gutter-md py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-error hover:bg-light-error-container/30 disabled:opacity-50 transition-colors"
                      >
                        {deletingId === `${trip.tripId}-${leg.legNumber}` ? 'Removing…' : 'Remove'}
                      </button>
                      <Link
                        href={APP_ROUTES.TRACK_DETAIL(trip.tripId)}
                        className="px-gutter-md py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-primary hover:bg-light-primary-container/30 transition-colors"
                      >
                        Track
                      </Link>
                    </div>
                  </footer>
                </article>
              );
            })}
        </section>

        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex items-start gap-gutter-md">
            <span className="w-10 h-10 rounded-md bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                local_taxi
              </span>
            </span>
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-light-on-surface">
                Station Pickup Cab
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                Pre-fill Uber, Ola, or Rapido for your arrival station.
              </p>
            </div>
          </header>

          <div className="flex flex-col md:flex-row gap-gutter-sm">
            <label className="flex-1 flex flex-col gap-gutter-xs">
              <span className="sr-only">Drop-off address</span>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-light-outline text-title-md absolute left-gutter-md pointer-events-none"
                  aria-hidden="true"
                >
                  location_on
                </span>
                <input
                  type="text"
                  value={dropoffAddress}
                  onChange={(e) => setDropoffAddress(e.target.value)}
                  placeholder="Enter drop-off address"
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </div>
            </label>

            <button
              type="button"
              onClick={handleBookCab}
              className="md:w-auto w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-sm rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-colors duration-state-change ease-state-change shrink-0"
            >
              Book Cab
            </button>
          </div>
        </section>
      </main>
      </AuthGuard>

      <BottomTabBar activeTab="track" />
    </>
  );
}
