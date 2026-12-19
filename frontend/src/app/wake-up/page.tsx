'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';
import { useAdaptiveGps } from '@/services/hooks/useAdaptiveGps';
import { useRailStore } from '@/services/hooks/useRailStore';
import { useWakeAlarm } from '@/services/hooks/useWakeAlarm';
import { formatEtaDuration } from '@/util/timeFormatUtil';

const TrackingStatusSchema = z.object({
  tripId: z.string(),
  destStation: z.string().optional(),
  wakeLeadMin: z.number(),
  isAwake: z.boolean(),
  triggerAlarm: z.boolean(),
  etaMins: z.number().nullable().optional(),
});

export default function WakeUpAlarmPage() {
  const {
    trips,
    sleepSession,
    activeTripId,
    setDestinationAlarm,
    acknowledgeSleepAlarm,
  } = useRailStore();

  const tripId = activeTripId ?? trips[0]?.tripId ?? sleepSession?.tripId ?? '';
  const activeTrip = trips.find((t) => t.tripId === tripId) ?? trips[0] ?? null;

  const gps = useAdaptiveGps(
    tripId || null,
    sleepSession ? [sleepSession.targetLat, sleepSession.targetLon] : null,
    sleepSession?.signalMode ?? 'GPS_STRONG',
  );

  const [leadMin, setLeadMin] = useState<number>(
    sleepSession?.wakeLeadMin ?? envConfig.defaultWakeLeadMin,
  );
  const [savingAlarm, setSavingAlarm] = useState(false);
  const [alarmArmed, setAlarmArmed] = useState(false);
  const [alarmArmedNotice, setAlarmArmedNotice] = useState(false);
  const [alarmCancelledNotice, setAlarmCancelledNotice] = useState(false);
  const [isRingingMode, setIsRingingMode] = useState(false);
  const [triggeredTripId, setTriggeredTripId] = useState<string | null>(null);
  const [backendDestStation, setBackendDestStation] = useState<string | null>(null);
  const [backendEtaMin, setBackendEtaMin] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Interactive slide-to-awake state
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [slidePct, setSlidePct] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (sleepSession?.wakeLeadMin) {
      setLeadMin(sleepSession.wakeLeadMin);
    }
  }, [sleepSession?.wakeLeadMin]);

  // Poll backend tracking status only while the alarm is armed for the active trip
  useEffect(() => {
    if (!ApiHttpClient.isBackendConfigured() || !alarmArmed || !tripId) {
      return;
    }
    let cancelled = false;
    const checkStatus = async () => {
      try {
        const status = await ApiHttpClient.request(
          ApiEndpoints.TRACKING_STATUS(tripId),
          TrackingStatusSchema,
        );
        if (cancelled) return;
        if (status.destStation) {
          setBackendDestStation(status.destStation);
        }
        if (status.triggerAlarm && !status.isAwake) {
          if (status.etaMins !== undefined && status.etaMins !== null) {
            setBackendEtaMin(Math.max(1, Math.round(status.etaMins)));
          }
          setTriggeredTripId(tripId);
          setIsRingingMode(true);
        }
      } catch {
        // Ignore transient polling errors
      }
    };
    void checkStatus();
    const timer = setInterval(() => void checkStatus(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [alarmArmed, tripId]);

  const liveEtaMin =
    backendEtaMin !== null
      ? backendEtaMin
      : gps.etaMins !== null
        ? Math.max(1, Math.round(gps.etaMins))
        : null;

  const isDeadReckoning =
    (sleepSession?.signalMode ?? gps.signalMode) === 'DEAD_RECKONING';

  useEffect(() => {
    if (!alarmArmed || sleepSession?.acknowledged) return;
    if (gps.triggerAlarm) {
      setIsRingingMode(true);
    }
  }, [alarmArmed, sleepSession?.acknowledged, gps.triggerAlarm]);

  const shouldPlaySound = isRingingMode && !Boolean(sleepSession?.acknowledged && slidePct >= 85);
  useWakeAlarm(shouldPlaySound, !shouldPlaySound);

  const handleSetAlarm = async () => {
    setSavingAlarm(true);
    setAlarmArmedNotice(false);
    setAlarmCancelledNotice(false);
    try {
      await setDestinationAlarm(tripId, leadMin);
      setAlarmArmed(true);
      setAlarmArmedNotice(true);
    } finally {
      setSavingAlarm(false);
    }
  };

  const handleCancelAlarm = async () => {
    setSavingAlarm(true);
    try {
      if (tripId) {
        await acknowledgeSleepAlarm(tripId);
      }
      setAlarmArmed(false);
      setAlarmArmedNotice(false);
      setIsRingingMode(false);
      setAlarmCancelledNotice(true);
    } finally {
      setSavingAlarm(false);
    }
  };

  const handleConfirmAwake = async () => {
    setSlidePct(100);
    await acknowledgeSleepAlarm(triggeredTripId ?? tripId);
    setTriggeredTripId(null);
    setSlidePct(0);
    setIsRingingMode(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !trackRef.current || sleepSession?.acknowledged) return;
    const rect = trackRef.current.getBoundingClientRect();
    const usableWidth = Math.max(1, rect.width - 56);
    const offset = Math.min(usableWidth, Math.max(0, e.clientX - rect.left - 28));
    const pct = Math.round((offset / usableWidth) * 100);
    setSlidePct(pct);
    if (pct >= 85) {
      setDragging(false);
      void handleConfirmAwake();
    }
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (slidePct < 85 && !sleepSession?.acknowledged) {
      setSlidePct(0);
    }
  };

  const finalDestination =
    backendDestStation ??
    (activeTrip?.leg2?.toStation || activeTrip?.leg1.toStation) ??
    sleepSession?.targetStationName ??
    'Destination';

  const sliderPercent = ((leadMin - 5) / (60 - 5)) * 100;

  return (
    <div className="min-h-screen w-full max-w-md mx-auto bg-light-background flex flex-col">
      <header className="sticky top-0 z-20 bg-light-surface-container-lowest/95 backdrop-blur-md border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span
            className="material-symbols-outlined text-headline-md text-light-primary"
            style={{ fontVariationSettings: "'FILL' 1" }}
            aria-hidden="true"
          >
            bedtime
          </span>
          <h1 className="font-headline text-title-lg text-light-on-surface truncate">
            Sleep Guardian
          </h1>
        </div>
        <Link
          href={APP_ROUTES.HOME}
          aria-label="Back to home"
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change shrink-0"
        >
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back</span>
        </Link>
      </header>

      <main className="flex-1 px-page-margin py-gutter-xl pb-28 flex flex-col justify-center">
        {!isRingingMode ? (
          <section
            aria-label="Location Alarms Setup"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-xl shadow-sm flex flex-col gap-gutter-xl relative"
          >
            <header className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-md">
                <span className="w-11 h-11 rounded-full bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
                  <span
                    className="material-symbols-outlined text-headline-md"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                    aria-hidden="true"
                  >
                    notifications
                  </span>
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Location Alarms
                </h2>
              </div>

              <div className="relative">
                <button
                  type="button"
                  aria-label="Alarm options"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low transition-colors"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    more_vert
                  </span>
                </button>
                {menuOpen && (
                  <div className="absolute right-0 mt-1 w-44 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-md py-1 z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setSlidePct(0);
                        setIsRingingMode(true);
                        void setDestinationAlarm(tripId, leadMin);
                      }}
                      className="w-full text-left px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
                    >
                      Preview Wake-Up Alarm
                    </button>
                  </div>
                )}
              </div>
            </header>

            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-lg text-light-primary">When</span>
              <div className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                {leadMin} minutes before
              </div>
              <div className="inline-flex items-center gap-gutter-xs text-light-on-surface-variant font-label text-label-md">
                <span
                  className="material-symbols-outlined text-title-sm text-light-primary"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  location_on
                </span>
                <span className="truncate">{finalDestination}</span>
              </div>

              <div className="pt-gutter-sm">
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={leadMin}
                  aria-label="Minutes before destination to trigger alarm"
                  onChange={(e) => {
                    setLeadMin(Number(e.target.value));
                    setAlarmArmedNotice(false);
                  }}
                  style={{
                    background: `linear-gradient(to right, #5B4FE9 ${sliderPercent}%, #E5E1F5 ${sliderPercent}%)`,
                  }}
                  className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-light-primary"
                />
                <div className="flex items-center justify-between pt-gutter-sm font-label text-label-md text-light-on-surface-variant tabular-nums">
                  <span>5 min</span>
                  <span>60 min</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-light-primary-container/45 border border-light-primary/15 px-gutter-md py-gutter-md flex items-center gap-gutter-md">
              <span className="w-7 h-7 rounded-full border border-light-primary text-light-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                  info
                </span>
              </span>
              <p className="font-body text-body-sm text-light-on-surface-variant leading-snug">
                Alerts you before reaching your final arrival station.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <button
                type="button"
                disabled={savingAlarm}
                onClick={() => void handleSetAlarm()}
                className="w-full rounded-full py-gutter-md px-gutter-lg bg-light-primary text-light-on-primary font-label text-label-lg shadow-md hover:opacity-95 transition-opacity flex items-center justify-center gap-gutter-sm disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  notifications
                </span>
                <span>{savingAlarm ? 'Setting Alarm…' : 'Set Destination Alarm'}</span>
              </button>

              {alarmArmed && (
                <button
                  type="button"
                  disabled={savingAlarm}
                  onClick={() => void handleCancelAlarm()}
                  className="w-full rounded-full py-gutter-md px-gutter-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-error font-label text-label-lg hover:bg-light-error-container/25 transition-colors flex items-center justify-center gap-gutter-sm disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    notifications_off
                  </span>
                  <span>Cancel Alarm</span>
                </button>
              )}

              {alarmArmedNotice && (
                <p
                  role="status"
                  className="text-center font-label text-label-sm text-light-emerald"
                >
                  Alarm set for {leadMin} minutes before {finalDestination}
                </p>
              )}

              {alarmCancelledNotice && (
                <p
                  role="status"
                  className="text-center font-label text-label-sm text-light-on-surface-variant"
                >
                  Alarm cancelled.
                </p>
              )}
            </div>
          </section>
        ) : (
          <section
            aria-label="Active Wake-Up Alarm"
            className="flex flex-col items-center gap-gutter-xl text-center"
          >
            <div className="flex flex-col items-center gap-gutter-sm">
              <h2 className="font-headline text-display-sm text-light-on-surface">
                Wake-Up Alarm!
              </h2>
              <div className="w-40 h-40 rounded-full bg-light-primary/20 border border-light-primary/30 flex items-center justify-center my-gutter-sm shadow-sm">
                <span
                  className="material-symbols-outlined leading-none text-light-primary animate-bounce"
                  style={{ fontSize: '88px', fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  alarm
                </span>
              </div>
              <p className="font-body text-title-md text-light-on-surface-variant">
                Your destination is near
              </p>
            </div>

            <div className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md text-left">
              <div className="flex items-center gap-gutter-md min-w-0">
                <span
                  className="material-symbols-outlined text-headline-lg text-light-primary shrink-0"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  location_on
                </span>
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <span className="font-title text-title-md text-light-on-surface truncate">
                    {finalDestination}
                  </span>
                  <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                    {liveEtaMin !== null ? (
                      <>
                        Arrives in{' '}
                        <span className="font-title text-light-primary">
                          ~ {formatEtaDuration(liveEtaMin)}
                        </span>
                        {gps.distanceToTargetKm !== null ? ` · ${gps.distanceToTargetKm} km away` : ''}
                      </>
                    ) : gps.distanceToTargetKm !== null ? (
                      <>
                        <span className="font-title text-light-primary">
                          {gps.distanceToTargetKm} km away
                        </span>
                        {` · ${leadMin} min alert`}
                      </>
                    ) : (
                      <>Alert set for {leadMin} min before arrival</>
                    )}
                  </span>
                </div>
              </div>

              <div className="pl-gutter-md border-l border-light-outline-variant flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined text-headline-lg text-light-primary"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  train
                </span>
              </div>
            </div>

            <div
              ref={trackRef}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={() => {
                if (!dragging && !sleepSession?.acknowledged) {
                  void handleConfirmAwake();
                }
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void handleConfirmAwake();
                }
              }}
              aria-label="Slide to confirm I'm Awake"
              className={`relative w-full h-14 rounded-full p-1.5 flex items-center shadow-md select-none cursor-pointer transition-colors duration-state-change ease-state-change ${
                sleepSession?.acknowledged ? 'bg-light-emerald' : 'bg-light-primary'
              }`}
            >
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (!sleepSession?.acknowledged) setDragging(true);
                }}
                style={{
                  transform: `translateX(${
                    sleepSession?.acknowledged ? 0 : Math.min(slidePct * 2.2, 220)
                  }px)`,
                }}
                className="w-11 h-11 rounded-full bg-light-surface-container-lowest text-light-primary flex items-center justify-center shrink-0 shadow-sm transition-transform"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {sleepSession?.acknowledged ? 'check' : 'arrow_forward'}
                </span>
              </div>

              <span className="flex-1 text-center font-label text-label-lg text-light-on-primary pr-8">
                {sleepSession?.acknowledged
                  ? "Confirmed — I'm Awake!"
                  : "Slide to confirm I'm Awake →"}
              </span>
            </div>

            <div className="flex items-center justify-center gap-gutter-xs text-light-on-surface-variant">
              <span
                className="material-symbols-outlined text-title-md text-light-emerald"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                verified_user
              </span>
              <span className="font-body text-body-md">Stay safe. Happy Journey!</span>
            </div>

            {sleepSession?.acknowledged && (
              <button
                type="button"
                onClick={() => {
                  setSlidePct(0);
                  setIsRingingMode(false);
                }}
                className="font-label text-label-md text-light-primary underline underline-offset-4"
              >
                Back to Location Alarms
              </button>
            )}
          </section>
        )}
      </main>

      <BottomTabBar />
    </div>
  );
}
