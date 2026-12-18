'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { APP_ROUTES } from '@/constant/appConstants';
import { IndiaRailMap } from '@/components/map/IndiaRailMap';
import { useAdaptiveGps } from '@/services/hooks/useAdaptiveGps';
import { useRailStore } from '@/services/hooks/useRailStore';
import { useWakeAlarm } from '@/services/hooks/useWakeAlarm';
import { formatCountdownMMSS } from '@/util/timeFormatUtil';

export default function WakeUpAlarmPage() {
  const {
    sleepSession,
    activeGeometry,
    acknowledgeSleepAlarm,
    tickSleepEscalation,
    updateWakeLeadMin,
  } = useRailStore();

  const gps = useAdaptiveGps(
    sleepSession?.tripId ?? null,
    sleepSession ? [sleepSession.targetLat, sleepSession.targetLon] : null,
    sleepSession?.signalMode ?? 'DEAD_RECKONING',
  );

  const isDeadReckoning =
    (sleepSession?.signalMode ?? gps.signalMode) === 'DEAD_RECKONING';

  useWakeAlarm(Boolean(sleepSession), Boolean(sleepSession?.acknowledged));

  useEffect(() => {
    if (!sleepSession || sleepSession.acknowledged) return;
    const timer = setInterval(() => {
      void tickSleepEscalation(sleepSession.tripId);
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepSession, tickSleepEscalation]);

  if (!sleepSession) {
    return (
      <div className="flex-1 flex items-center justify-center p-gutter-xl">
        <span className="font-body text-body-md text-light-on-surface-variant">
          Loading Sleep Guardian…
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-md mx-auto bg-light-background flex flex-col">
      <header className="sticky top-0 z-20 bg-light-surface/95 border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
            bedtime
          </span>
          <h1 className="font-headline text-title-md text-light-on-surface truncate">
            Sleep Guardian
          </h1>
        </div>
        <Link
          href={APP_ROUTES.HOME}
          aria-label="Back to home"
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change shrink-0"
        >
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back</span>
        </Link>
      </header>

      <main className="flex-1 px-page-margin py-gutter-md flex flex-col gap-gutter-md">
        <section
          aria-label="Estimated train location map"
          className="relative h-[44vh] min-h-[280px] w-full rounded-xl border border-light-outline-variant bg-light-surface-container-low shadow-sm overflow-hidden flex flex-col"
        >
          <IndiaRailMap
            geometry={activeGeometry}
            liveGpsCoords={gps.coords}
            signalMode={sleepSession.signalMode}
            uncertaintyKm={sleepSession.uncertaintyKm}
            highlightStationCode={sleepSession.targetStationCode}
          />

          <div className="relative z-10 px-gutter-md pt-gutter-md flex justify-center pointer-events-none">
            <div
              role="status"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-amber-container text-light-on-amber-container border border-light-amber/40 shadow-md font-label text-label-sm"
            >
              <span>
                {isDeadReckoning
                  ? '▲ GPS Weak · Dead-Reckoning Active'
                  : '● GPS Strong · Live Tracking'}
              </span>
            </div>
          </div>
        </section>

        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="alarm-sheet-title"
          className="w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant px-gutter-lg py-gutter-lg shadow-sm flex flex-col gap-gutter-lg"
        >
          <div
            className="w-10 h-1 rounded-full bg-light-surface-container-high mx-auto"
            aria-hidden="true"
          />

        <header className="flex items-start justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-md min-w-0">
            <span className="w-11 h-11 rounded-full bg-light-primary-container text-light-primary border border-light-primary/20 flex items-center justify-center shrink-0">
              <span
                className="material-symbols-outlined text-headline-md"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                notifications_active
              </span>
            </span>
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <h1
                id="alarm-sheet-title"
                className="font-headline text-title-md text-light-on-surface text-balance"
              >
                Wake-Up Alarm — Approaching {sleepSession.targetStationName.split(' ')[0]}
              </h1>
              <span className="font-label text-label-sm text-light-primary tabular-nums">
                {sleepSession.trainTitle} · {sleepSession.coachLabel}
              </span>
            </div>
          </div>
          <Link
            href={APP_ROUTES.TRACK_DETAIL(sleepSession.tripId)}
            aria-label="Dismiss alarm"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-outline hover:text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </Link>
        </header>

        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs text-light-on-surface-variant">
              <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                location_on
              </span>
              <span className="font-label text-label-md">Target Station:</span>
            </div>
            <span className="font-title text-label-lg text-light-on-surface text-right">
              {sleepSession.targetStationName}
            </span>
          </div>

          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs text-light-on-surface-variant">
              <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                schedule
              </span>
              <span className="font-label text-label-md">Arriving in:</span>
            </div>
            <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container text-light-primary font-label text-label-md tabular-nums">
              ~{sleepSession.arrivingInMin} mins
            </span>
          </div>

          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant">
            <div className="flex items-center gap-gutter-xs text-light-on-surface-variant">
              <span className="material-symbols-outlined text-title-md text-light-amber" aria-hidden="true">
                sensors
              </span>
              <span className="font-label text-label-md">Signal Mode:</span>
            </div>
            <span className="font-label text-label-md text-light-amber text-right">
              {sleepSession.signalModeLabel}
            </span>
          </div>

          <div className="flex flex-col gap-gutter-xs pt-gutter-xs border-t border-light-outline-variant">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs text-light-on-surface-variant">
                <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                  alarm
                </span>
                <span className="font-label text-label-md">Alarm Lead Time:</span>
              </div>
              <span className="font-label text-label-md text-light-primary tabular-nums">
                {sleepSession.wakeLeadMin} min before
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={sleepSession.wakeLeadMin}
              aria-label="Alarm lead time in minutes before destination"
              onChange={(e) =>
                void updateWakeLeadMin(sleepSession.tripId, Number(e.target.value))
              }
              className="w-full accent-light-primary cursor-pointer"
            />
          </div>
        </div>

        <div className="flex flex-col items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => void acknowledgeSleepAlarm(sleepSession.tripId)}
            className={`w-full rounded-full p-gutter-xs flex items-center justify-between gap-gutter-sm shadow-md hover:opacity-95 transition-colors duration-state-change ease-state-change text-light-on-primary ${
              sleepSession.acknowledged ? 'bg-light-emerald' : 'bg-light-primary'
            }`}
          >
            <span className="w-11 h-11 rounded-full bg-light-surface-container-lowest text-light-primary flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {sleepSession.acknowledged ? 'check' : 'arrow_forward'}
              </span>
            </span>
            <span className="font-label text-label-lg flex-1 text-center pr-11">
              {sleepSession.acknowledged
                ? 'Confirmed — Have a safe arrival!'
                : "Slide to confirm I'm Awake →"}
            </span>
          </button>

          <p className="font-body text-body-sm text-light-on-surface-variant text-center tabular-nums">
            {sleepSession.acknowledged ? (
              'Emergency escalation cancelled • Cab Gate 2 unlocked'
            ) : (
              <>
                Alerting Emergency Contact in{' '}
                <span className="font-label text-label-md text-light-error">
                  {formatCountdownMMSS(sleepSession.escalationSecondsLeft)}
                </span>{' '}
                if not dismissed
              </>
            )}
          </p>
        </div>
        </section>
      </main>
    </div>
  );
}
