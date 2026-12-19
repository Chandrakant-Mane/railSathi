'use client';

import Link from 'next/link';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { IndiaRailMap } from '@/components/map/IndiaRailMap';
import { LanguageToggle } from '@/components/nav/LanguageToggle';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useAuthStore } from '@/services/hooks/useAuthStore';
import { useAdaptiveGps } from '@/services/hooks/useAdaptiveGps';
import { useRailStore } from '@/services/hooks/useRailStore';

export default function HomePage() {
  const authUser = useAuthStore((s) => s.user);
  const { trips, activeTripId, activeGeometry, profile, loading } = useRailStore();
  const activeTrip = trips.find((t) => t.tripId === activeTripId) ?? trips[0] ?? null;

  const targetNode = activeGeometry?.stations.find((s) => s.role === 'JUNCTION');
  const gps = useAdaptiveGps(
    activeTrip?.tripId ?? null,
    targetNode ? [targetNode.lat, targetNode.lon] : null,
  );

  const speedDisplay = gps.coords && gps.speedKmh > 0 ? gps.speedKmh : activeTrip?.liveSpeedKmh ?? 0;
  const delayDisplay = activeTrip?.liveDelayMinutes ?? 0;

  const badgeStyles =
    activeTrip?.riskLevel === 'MISSED' || activeTrip?.riskLevel === 'HIGH_RISK'
      ? 'bg-light-error-container text-light-on-error-container'
      : activeTrip?.riskLevel === 'SAFE'
        ? 'bg-light-emerald-container text-light-on-emerald-container'
        : 'bg-light-amber-container text-light-on-amber-container';

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-surface/95 border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between">
        <div className="flex items-center gap-gutter-sm">
          <span className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
            <span
              className="material-symbols-outlined text-title-md"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              train
            </span>
          </span>
          <span className="font-headline text-headline-md text-light-on-surface">
            {envConfig.appName}
          </span>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <LanguageToggle />
          <Link
            href={APP_ROUTES.WAKE_UP}
            aria-label="Wake-Up Alarm"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              alarm
            </span>
          </Link>
          {authUser ? (
            <Link
              href={APP_ROUTES.PASSES}
              aria-label="Open profile"
              className="w-10 h-10 rounded-full overflow-hidden border border-light-outline-variant bg-light-primary-container text-light-on-primary-container flex items-center justify-center font-headline text-label-md"
            >
              {authUser.initials}
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95"
            >
              Sign In
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 px-page-margin py-gutter-md pb-28 flex flex-col gap-gutter-md">
        <section
          aria-label="Live Train Route Map"
          className="flex-1 flex flex-col bg-light-surface-container-lowest border border-light-outline-variant rounded-xl shadow-sm overflow-hidden"
        >
          <div className="relative flex-1 min-h-[430px] w-full bg-light-surface-container-low overflow-hidden flex flex-col">
            <IndiaRailMap
              geometry={
                activeGeometry && activeTrip && activeGeometry.trainNo === activeTrip.leg1.trainNo
                  ? activeGeometry
                  : null
              }
              liveGpsCoords={gps.coords}
              signalMode={gps.signalMode}
            />

            <div className="relative z-10 p-gutter-md flex items-center justify-between gap-gutter-xs pointer-events-none">
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest/95 border border-light-outline-variant shadow-sm font-label text-label-sm text-light-on-surface tabular-nums"
              >
                <span className="w-2 h-2 rounded-full bg-light-primary shrink-0" aria-hidden="true" />
                <span>
                  Live • {speedDisplay} km/h •{' '}
                  <span className={delayDisplay > 0 ? 'text-light-amber' : 'text-light-emerald'}>
                    {delayDisplay > 0 ? `+${delayDisplay}m late` : 'On time'}
                  </span>
                </span>
              </span>

              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest/95 border border-light-outline-variant shadow-sm font-label text-label-sm text-light-on-surface-variant tabular-nums shrink-0">
                {activeTrip?.updatedAgoLabel ?? (loading ? 'Syncing…' : 'Ready')}
              </span>
            </div>

            <div className="absolute top-14 right-3 z-20 flex flex-col items-end gap-gutter-sm">
              <Link
                href={APP_ROUTES.WAKE_UP}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-sm hover:border-light-primary transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                  bedtime
                </span>
                <span className="font-label text-label-md text-light-on-surface">Wake-Up</span>
              </Link>

              <Link
                href={APP_ROUTES.CABS}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-sm hover:border-light-primary transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                  local_taxi
                </span>
                <span className="font-label text-label-md text-light-on-surface">5m Cab</span>
              </Link>
            </div>
          </div>

          {activeTrip ? (
            <Link
              href={APP_ROUTES.TRACK_DETAIL(activeTrip.tripId)}
              className="bg-light-surface-container-lowest border-t border-light-outline-variant px-gutter-md py-gutter-md flex items-center justify-between gap-gutter-sm hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-title text-label-lg text-light-on-surface tabular-nums truncate">
                  Leg {activeTrip.leg1.legNumber}: {activeTrip.leg1.trainNo}{' '}
                  {activeTrip.leg1.trainName}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  ETA {activeTrip.transferStation} {activeTrip.leg1.estimatedTime}
                </span>
              </div>

              <span
                role="status"
                className={`inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-sm tabular-nums shrink-0 whitespace-nowrap ${badgeStyles}`}
              >
                {activeTrip.transferBufferMin}m Buffer • {activeTrip.riskLabel}
              </span>
            </Link>
          ) : (
            <div className="bg-light-surface-container-lowest border-t border-light-outline-variant px-gutter-md py-gutter-md flex items-center justify-between">
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {loading ? 'Loading active journey…' : 'No active journey yet'}
              </span>
              <Link href={APP_ROUTES.SCAN} className="font-label text-label-md text-light-primary">
                Add Ticket →
              </Link>
            </div>
          )}
        </section>

        <Link
          href={APP_ROUTES.SCAN}
          className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-full px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm shadow-sm hover:border-light-primary transition-colors duration-state-change ease-state-change"
        >
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-7 h-7 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                photo_camera
              </span>
            </span>
            <span className="font-label text-label-md text-light-on-surface text-pretty">
              Upload your ticket via Camera to start live tracking
            </span>
          </div>
          <span
            className="material-symbols-outlined text-light-primary text-title-md shrink-0"
            aria-hidden="true"
          >
            arrow_forward
          </span>
        </Link>
      </main>

      <BottomTabBar activeTab="home" />
    </>
  );
}
