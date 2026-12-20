'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import {
  WhereIsMyTrainTimeline,
  type TrainScheduleData,
} from '@/components/track/WhereIsMyTrainTimeline';
import { useRailStore } from '@/services/hooks/useRailStore';

const DEMO_DELAY_STEPS = [1, 20, 45, 0] as const;

export default function IndividualLiveJourneyPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = use(params);
  const searchParams = useSearchParams();
  const legParam = Number(searchParams.get('leg') ?? '1');
  const { trips, setActiveTripId, applyDemoDelay } = useRailStore();
  const [selectedLegNum, setSelectedLegNum] = useState<number>(legParam || 1);
  const [stepIdx, setStepIdx] = useState(3);
  const [simBusy, setSimBusy] = useState(false);
  const [liveGps, setLiveGps] = useState<[number, number] | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('Locating…');
  const [scheduleData, setScheduleData] = useState<TrainScheduleData | null>(null);
  const [refreshingLive, setRefreshingLive] = useState(false);

  const trip = trips.find((t) => t.tripId === tripId) ?? trips[0] ?? null;
  const allLegs = trip
    ? [trip.leg1, ...(trip.leg2 ? [trip.leg2] : []), ...(trip.additionalLegs ?? [])]
    : [];
  const selectedLeg = allLegs.find((l) => l.legNumber === selectedLegNum) ?? trip?.leg1 ?? null;

  const loadSelectedLegData = async () => {
    if (!selectedLeg || !envConfig.apiBaseUrl) return;
    setRefreshingLive(true);
    try {
      const query = selectedLeg.toStation
        ? `?to=${encodeURIComponent(selectedLeg.toStation)}`
        : '';
      const res = await fetch(
        `${envConfig.apiBaseUrl}/api/v1/rail/trains/${encodeURIComponent(selectedLeg.trainNo)}/schedule${query}`,
        { cache: 'no-store' },
      );
      if (res.ok) {
        const json = await res.json();
        const data = json?.data ?? json;
        if (data?.trainNo) setScheduleData(data as TrainScheduleData);
      }
    } catch {
      // Keep last valid data
    } finally {
      setRefreshingLive(false);
    }
  };

  useEffect(() => {
    if (!selectedLeg || !envConfig.apiBaseUrl) {
      setScheduleData(null);
      return;
    }
    void loadSelectedLegData();
    const timer = setInterval(() => void loadSelectedLegData(), 30_000);
    return () => {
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

  const routeHeading = trip.leg2
    ? `${trip.leg1.fromStation} → ${trip.leg1.toStation} → ${trip.leg2.toStation}${
        trip.additionalLegs?.length
          ? ` → ${trip.additionalLegs.map((l) => l.toStation).join(' → ')}`
          : ''
      }`
    : `${trip.leg1.fromStation} → ${trip.leg1.toStation}`;

  const delayMins = Math.max(trip.liveDelayMinutes ?? 0, trip.leg1.delayMinutes ?? 0);
  const showConnectionBanner =
    Boolean(trip.leg2) &&
    (trip.riskLevel === 'MISSED' || trip.riskLevel === 'HIGH_RISK' || delayMins >= 1);
  const isMissedOrCritical = trip.riskLevel === 'MISSED' || trip.riskLevel === 'HIGH_RISK';

  return (
    <>
      <AppHeader title="Live Tracking" backHref={APP_ROUTES.TRACK} />

      <main className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-gutter-lg px-page-margin py-gutter-lg pb-28">
        <div className="md:col-span-12 flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-title-md text-light-on-surface">
            {routeHeading}
          </h2>

          {showConnectionBanner && trip.leg2 && (
            <div
              role="status"
              className={`rounded-xl p-gutter-md border border-l-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm ${
                isMissedOrCritical
                  ? 'bg-light-error-container/35 border-light-error/40 border-l-light-error'
                  : 'bg-light-amber-container/35 border-light-amber/40 border-l-light-amber'
              }`}
            >
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center gap-gutter-xs flex-wrap">
                  <span
                    className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-[11px] ${
                      isMissedOrCritical
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-light-amber-container text-light-on-amber-container'
                    }`}
                  >
                    {trip.riskLevel === 'MISSED'
                      ? 'Connection Missed'
                      : trip.riskLevel === 'HIGH_RISK'
                        ? 'High Risk Connection'
                        : `Leg 1 Delayed (+${delayMins}m)`}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    Buffer: {trip.transferBufferMin}m
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface">
                  {trip.riskLevel === 'MISSED'
                    ? `Missed ${trip.leg2.trainNo} ${trip.leg2.trainName} (${trip.leg2.scheduledDeparture}) because Leg 1 (${trip.leg1.trainNo}) is +${delayMins}m late.`
                    : trip.riskLevel === 'HIGH_RISK'
                      ? `At risk of missing ${trip.leg2.trainNo} ${trip.leg2.trainName} (${trip.leg2.scheduledDeparture}) because Leg 1 (${trip.leg1.trainNo}) is +${delayMins}m late.`
                      : `Leg 1 (${trip.leg1.trainNo}) is +${delayMins}m late before ${trip.leg2.trainNo} ${trip.leg2.trainName} (${trip.leg2.scheduledDeparture}).`}
                </p>
              </div>
              <Link
                href={APP_ROUTES.ALERTS}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-lg bg-light-primary text-light-on-primary font-label text-label-sm hover:opacity-95 shrink-0 whitespace-nowrap"
              >
                <span>View Alert & Next Trains</span>
              </Link>
            </div>
          )}
        </div>

        <section className="md:col-span-7">
          <div className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Live Train Status {selectedLeg ? `• Leg ${selectedLeg.legNumber} (${selectedLeg.trainNo})` : ''}
              </span>
              <div className="flex items-center gap-gutter-xs">
                {selectedLeg && selectedLeg.delayMinutes > 0 && (
                  <span className="inline-flex items-center px-gutter-sm py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-mono text-[11px] tabular-nums">
                    +{selectedLeg.delayMinutes}m late
                  </span>
                )}
                {selectedLeg?.remainingKm != null && selectedLeg.remainingKm > 0 && (
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {selectedLeg.remainingKm} km to {selectedLeg.toStation}
                  </span>
                )}
              </div>
            </div>

            <WhereIsMyTrainTimeline
              schedule={scheduleData}
              onRefresh={() => void loadSelectedLegData()}
              refreshing={refreshingLive}
            />
          </div>
        </section>

        <section className="md:col-span-5 flex flex-col gap-gutter-md">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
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

            {allLegs.map((leg) => {
              const isSelected = selectedLeg?.legNumber === leg.legNumber;
              return (
                <button
                  key={leg.legNumber}
                  type="button"
                  onClick={() => setSelectedLegNum(leg.legNumber)}
                  className={`w-full text-left flex flex-col gap-gutter-xs rounded-xl p-gutter-md border transition-colors ${
                    isSelected
                      ? 'bg-light-primary-container/30 border-light-primary ring-1 ring-light-primary/30'
                      : 'bg-light-surface-container-low border-transparent hover:border-light-outline-variant'
                  }`}
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md text-light-on-surface">
                      Leg {leg.legNumber}: {leg.trainNo} {leg.trainName}
                      {leg.onboarded ? ' (Onboarded)' : ''}
                    </span>
                    <span className="font-label text-[11px] text-light-primary shrink-0">
                      {isSelected ? 'Tracking' : 'Tap to track'}
                    </span>
                  </div>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {leg.legNumber === 1 ? (
                      <>
                        ETA {leg.estimatedTime} ({leg.statusLabel})
                        {leg.remainingKm != null && leg.remainingKm > 0
                          ? ` • ${leg.remainingKm} km left`
                          : ''}
                      </>
                    ) : (
                      <>
                        Departs {leg.scheduledDeparture} (Platform {leg.platform || 'TBD'}) •
                        Transfer buffer: {trip.transferBufferMin}m
                      </>
                    )}
                  </p>
                </button>
              );
            })}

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
                Tap to test (+1m / +20m / +45m)
              </span>
            </div>
          </div>
        </section>
      </main>

      <BottomTabBar activeTab="track" />
    </>
  );
}
