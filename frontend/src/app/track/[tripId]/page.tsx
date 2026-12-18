'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { IndiaRailMap } from '@/components/map/IndiaRailMap';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useRailStore } from '@/services/hooks/useRailStore';

const DEMO_DELAY_STEPS = [20, 45, 0] as const;

export default function IndividualLiveJourneyPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = use(params);
  const { trips, activeGeometry, setActiveTripId, applyDemoDelay } = useRailStore();
  const [stepIdx, setStepIdx] = useState(0);
  const [simBusy, setSimBusy] = useState(false);

  const trip = trips.find((t) => t.tripId === tripId) ?? trips[0] ?? null;

  useEffect(() => {
    if (tripId) {
      void setActiveTripId(tripId);
    }
  }, [tripId, setActiveTripId]);

  const handleCycleDemoDelay = async () => {
    if (!trip) return;
    setSimBusy(true);
    try {
      const nextIdx = (stepIdx + 1) % DEMO_DELAY_STEPS.length;
      setStepIdx(nextIdx);
      await applyDemoDelay(trip.tripId, DEMO_DELAY_STEPS[nextIdx]);
    } finally {
      setSimBusy(false);
    }
  };

  if (!trip) {
    return (
      <div className="flex-1 flex items-center justify-center p-gutter-xl">
        <span className="font-body text-body-md text-light-on-surface-variant">
          Loading live journey…
        </span>
      </div>
    );
  }

  const badgeStyle =
    trip.riskLevel === 'SAFE'
      ? 'bg-light-emerald-container text-light-on-emerald-container'
      : trip.riskLevel === 'HIGH_RISK' || trip.riskLevel === 'MISSED'
        ? 'bg-light-error-container text-light-on-error-container'
        : 'bg-light-amber-container text-light-on-amber-container';

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-surface/95 border-b border-light-outline-variant px-page-margin py-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <Link
              href={APP_ROUTES.TRACK}
              aria-label="Back to My Tracked Journeys"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low shrink-0"
            >
              <span className="material-symbols-outlined text-title-md">arrow_back</span>
            </Link>
            <h1 className="font-headline text-headline-md text-light-on-surface truncate">
              {trip.corridorSummary.replace(' • Via ', ' → ')}
            </h1>
          </div>
        </div>

        <div>
          <span
            role="status"
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm"
          >
            <span className="w-2 h-2 rounded-full bg-light-emerald" aria-hidden="true" />
            <span className="tabular-nums">{trip.dataSourceLabel}</span>
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col pb-28">
        <section className="px-page-margin py-gutter-lg">
          <div className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Live Route Progress
              </span>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                {trip.leg1.remainingKm ?? 0} km to {trip.transferStation}
              </span>
            </div>

            <div className="relative w-full h-40 bg-light-surface-container-low rounded-md overflow-hidden">
              <IndiaRailMap
                geometry={activeGeometry}
                highlightStationCode={trip.transferStationCode}
                compact
              />
            </div>
          </div>
        </section>

        <section className="px-page-margin flex-1 flex flex-col gap-gutter-md">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface">
                Connection Timeline
              </h2>
              <span
                role="status"
                className={`inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-sm ${badgeStyle}`}
              >
                {trip.riskLabel}
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs bg-light-surface-container-low rounded-md p-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-title text-title-md text-light-on-surface">
                  Leg {trip.leg1.legNumber}: {trip.leg1.trainNo} {trip.leg1.trainName}
                  {trip.leg1.onboarded ? ' (Onboarded)' : ''}
                </span>
              </div>
              <p className="font-mono text-mono-sm text-light-amber tabular-nums">
                ETA {trip.leg1.estimatedTime} ({trip.leg1.statusLabel}) •{' '}
                {trip.leg1.remainingKm ?? 0} km left
              </p>
            </div>

            {trip.leg2 && (
              <div className="flex flex-col gap-gutter-xs bg-light-surface-container-low rounded-md p-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-title text-title-md text-light-on-surface">
                    Leg {trip.leg2.legNumber}: {trip.leg2.trainNo} {trip.leg2.trainName}
                  </span>
                </div>
                <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  Departs {trip.leg2.scheduledDeparture} (Platform {trip.leg2.platform || 'TBD'}) •
                  Transfer buffer: {trip.transferBufferMin}m
                </p>
              </div>
            )}

            {envConfig.demoModeDefault && (
              <div className="pt-gutter-xs border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={handleCycleDemoDelay}
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm hover:opacity-90 transition-colors duration-state-change ease-state-change disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                    tune
                  </span>
                  <span>{simBusy ? 'Updating…' : 'Demo Delay Controls'}</span>
                </button>
                <span className="font-body text-body-sm text-light-outline">
                  Tap to test risk states
                </span>
              </div>
            )}
          </div>
        </section>
      </main>

      <BottomTabBar activeTab="track" />
    </>
  );
}
