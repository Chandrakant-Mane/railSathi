'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { IndiaRailMap } from '@/components/map/IndiaRailMap';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { RouteGeometry } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';

const DEMO_DELAY_STEPS = [20, 45, 0] as const;

export default function IndividualLiveJourneyPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = use(params);
  const searchParams = useSearchParams();
  const legParam = Number(searchParams.get('leg') ?? '1');
  const { trips, activeGeometry, setActiveTripId, applyDemoDelay } = useRailStore();
  const [stepIdx, setStepIdx] = useState(0);
  const [simBusy, setSimBusy] = useState(false);
  const [liveGps, setLiveGps] = useState<[number, number] | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('Locating…');
  const [selectedLegGeometry, setSelectedLegGeometry] = useState<RouteGeometry | null>(null);
  const [insideTrain, setInsideTrain] = useState(false);

  const trip = trips.find((t) => t.tripId === tripId) ?? trips[0] ?? null;
  const allLegs = trip
    ? [trip.leg1, ...(trip.leg2 ? [trip.leg2] : []), ...(trip.additionalLegs ?? [])]
    : [];
  const selectedLeg = allLegs.find((l) => l.legNumber === legParam) ?? trip?.leg1 ?? null;

  useEffect(() => {
    if (!selectedLeg || !envConfig.apiBaseUrl) {
      setSelectedLegGeometry(null);
      return;
    }
    let cancelled = false;
    const loadLegGeom = async () => {
      try {
        const query = selectedLeg.toStation
          ? `?to=${encodeURIComponent(selectedLeg.toStation)}`
          : '';
        const res = await fetch(
          `${envConfig.apiBaseUrl}/api/v1/rail/trains/${encodeURIComponent(selectedLeg.trainNo)}/geometry${query}`,
          { cache: 'no-store' },
        );
        if (!res.ok) return;
        const json = await res.json();
        const data = json?.data ?? json;
        if (!cancelled && data?.trainNo) {
          setSelectedLegGeometry(data as RouteGeometry);
        }
      } catch {
        // Keep last valid geometry
      }
    };
    void loadLegGeom();
    const timer = setInterval(() => void loadLegGeom(), 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedLeg?.trainNo, selectedLeg?.toStation]);

  useEffect(() => {
    if (tripId) {
      void setActiveTripId(tripId);
    }
  }, [tripId, setActiveTripId]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('GPS unavailable');
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveGps([pos.coords.latitude, pos.coords.longitude]);
        setGpsStatus(`Live GPS (${Math.round(pos.coords.accuracy)}m)`);
      },
      () => {
        setGpsStatus('Allow location for live tracking');
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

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
      <AppHeader
        title={trip.corridorSummary.replace(' • Via ', ' → ')}
        backHref={APP_ROUTES.TRACK}
        rightSlot={
          <span
            role="status"
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm"
          >
            <span className="w-2 h-2 rounded-full bg-light-emerald" aria-hidden="true" />
            <span className="tabular-nums">{trip.dataSourceLabel}</span>
          </span>
        }
      />

      <main className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-gutter-lg px-page-margin py-gutter-lg pb-28">
        <section className="md:col-span-7">
          <div className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Live Map • {gpsStatus}
              </span>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                {liveGps
                  ? `${liveGps[0].toFixed(4)}, ${liveGps[1].toFixed(4)}`
                  : `${trip.leg1.remainingKm ?? 0} km to ${trip.transferStation}`}
              </span>
            </div>

            <div className="relative w-full h-64 md:h-96 bg-light-surface-container-low rounded-md overflow-hidden">
              <IndiaRailMap
                geometry={
                  selectedLegGeometry &&
                  selectedLeg &&
                  selectedLegGeometry.trainNo === selectedLeg.trainNo
                    ? selectedLegGeometry
                    : activeGeometry &&
                        selectedLeg &&
                        activeGeometry.trainNo === selectedLeg.trainNo
                      ? activeGeometry
                      : null
                }
                liveGpsCoords={liveGps}
                preferUserGps={insideTrain}
                highlightStationCode={
                  selectedLeg && selectedLeg.legNumber > 1
                    ? undefined
                    : trip.transferStationCode
                }
                compact
              />
              <button
                type="button"
                onClick={() => setInsideTrain((prev) => !prev)}
                aria-pressed={insideTrain}
                className={`absolute bottom-3 right-14 z-10 inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border shadow-sm font-label text-label-sm whitespace-nowrap transition-colors ${
                  insideTrain
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-lowest/95 text-light-on-surface border-light-outline-variant'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${insideTrain ? 'bg-light-on-primary' : 'bg-light-outline'}`}
                  aria-hidden="true"
                />
                <span>{insideTrain ? 'Inside Train: ON (GPS)' : 'Inside this train?'}</span>
              </button>
            </div>
          </div>
        </section>

        <section className="md:col-span-5 flex flex-col gap-gutter-md">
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
