'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { APP_ROUTES } from '@/constant/appConstants';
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
      <header className="sticky top-0 z-20 bg-light-surface/95 border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
        <h1 className="font-headline text-headline-md text-light-on-surface">
          My Tracked Journeys
        </h1>
        <span
          role="status"
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm shrink-0"
        >
          <span className="w-2 h-2 rounded-full bg-light-emerald" aria-hidden="true" />
          <span className="tabular-nums">
            {trips[0]?.updatedAgoLabel ?? (loading ? 'Syncing…' : 'Up to date')}
          </span>
        </span>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        <section className="flex flex-col gap-gutter-md" aria-label="Saved connecting journeys">
          {trips
            .flatMap((trip) =>
              [
                trip.leg1,
                ...(trip.leg2 ? [trip.leg2] : []),
                ...(trip.additionalLegs ?? []),
              ].map((leg) => ({ trip, leg })),
            )
            .map(({ trip, leg }) => {
              const isSafe = trip.riskLevel === 'SAFE';
              const isMissed = trip.riskLevel === 'MISSED' || trip.riskLevel === 'HIGH_RISK';
              const badgeClass = isSafe
                ? 'bg-light-emerald-container text-light-on-emerald-container'
                : isMissed
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-light-amber-container text-light-on-amber-container';
              const delayTextClass =
                leg.delayMinutes > 0
                  ? isMissed
                    ? 'text-light-error'
                    : 'text-light-amber'
                  : 'text-light-emerald';

              return (
                <article
                  key={`${trip.tripId}-leg-${leg.legNumber}`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md hover:border-light-primary transition-colors duration-state-change ease-state-change"
                >
                  <Link href={APP_ROUTES.TRACK_DETAIL(trip.tripId)} className="flex flex-col gap-gutter-md">
                    <header className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs">
                        <h2 className="font-title text-title-md text-light-on-surface">
                          {leg.trainNo} {leg.trainName}
                        </h2>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {leg.fromStation} → {leg.toStation}
                        </p>
                      </div>
                      <span
                        role="status"
                        className={`inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-sm shrink-0 ${badgeClass}`}
                      >
                        {leg.statusLabel}
                      </span>
                    </header>

                    <div className="grid grid-cols-2 gap-gutter-sm bg-light-surface-container-low rounded-md p-gutter-md">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Live Delay
                        </span>
                        <span className={`font-mono text-mono-sm tabular-nums ${delayTextClass}`}>
                          {leg.statusLabel}
                        </span>
                      </div>
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          Timings
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {leg.scheduledDeparture} → {leg.scheduledArrival}
                        </span>
                      </div>
                    </div>
                  </Link>

                  <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant gap-gutter-sm">
                    <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      PNR {leg.pnr}
                    </span>
                    <div className="flex items-center gap-gutter-md">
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
                        className="font-label text-label-md text-light-error hover:underline disabled:opacity-50"
                      >
                        {deletingId === `${trip.tripId}-${leg.legNumber}` ? 'Deleting…' : 'Delete'}
                      </button>
                      <Link
                        href={APP_ROUTES.TRACK_DETAIL(trip.tripId)}
                        className="font-label text-label-md text-light-primary hover:underline"
                      >
                        Track Closely →
                      </Link>
                    </div>
                  </div>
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
                Need a Cab After Your Journey?
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                Pickup syncs automatically with your final train arrival time.
              </p>
            </div>
          </header>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Destination
            </span>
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
                placeholder="Enter final drop-off address"
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
              />
            </div>
          </label>

          <footer>
            <button
              type="button"
              onClick={handleBookCab}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-colors duration-state-change ease-state-change"
            >
              Book Final-Drop Cab
            </button>
          </footer>
        </section>
      </main>

      <BottomTabBar activeTab="track" />
    </>
  );
}
