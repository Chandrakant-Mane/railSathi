'use client';

import { useEffect, useRef } from 'react';

function formatAmPm(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

export interface ScheduleStop {
  code: string;
  name: string;
  distanceKm: number;
  platform: string;
  scheduledArrival: string;
  actualArrival: string;
  scheduledDeparture: string;
  actualDeparture: string;
  day: number;
  isCurrent: boolean;
  isPassed: boolean;
}

export interface TrainScheduleData {
  trainNo: string;
  trainName: string;
  status: string;
  delayMinutes: number;
  currentStationCode: string;
  currentStationName: string;
  nextStationCode: string;
  nextStationName: string;
  avgSpeedKmh: number;
  stops: ScheduleStop[];
}

interface WhereIsMyTrainTimelineProps {
  schedule: TrainScheduleData | null;
  onRefresh: () => void;
  refreshing?: boolean;
}

export function WhereIsMyTrainTimeline({
  schedule,
  onRefresh,
  refreshing = false,
}: WhereIsMyTrainTimelineProps) {
  const stops = schedule?.stops ?? [];
  const delayMin = schedule?.delayMinutes ?? 0;
  const isDelayed = delayMin > 0;
  const currentRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    currentRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [schedule?.trainNo, schedule?.currentStationCode]);

  const statusHeadline = schedule?.currentStationName
    ? schedule.status === 'not-started'
      ? `At ${schedule.currentStationName} (Not started)`
      : schedule.status === 'completed'
        ? `Arrived at ${schedule.currentStationName}`
        : schedule.nextStationName
          ? `Next stop: ${schedule.nextStationName}`
          : `At ${schedule.currentStationName}`
    : 'Fetching live train status…';

  return (
    <div className="flex flex-col border border-light-outline-variant rounded-2xl overflow-hidden bg-light-surface-container-lowest shadow-sm">
      {/* Column Header */}
      <div className="grid grid-cols-12 px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">
        <span className="col-span-3">Arrival</span>
        <span className="col-span-6 text-center">
          Day {stops[0]?.day ?? 1} · Route Stops
        </span>
        <span className="col-span-3 text-right">Departure</span>
      </div>

      {/* Vertical Station Timeline */}
      <div className="max-h-[460px] overflow-y-auto px-gutter-md py-gutter-xs flex flex-col">
        {stops.length === 0 ? (
          <div className="py-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
            <span className="material-symbols-outlined text-headline-md text-light-primary/60 animate-pulse" aria-hidden="true">
              train
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Loading timetable &amp; live status…
            </p>
          </div>
        ) : (
          stops.map((st, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === stops.length - 1;
            const arrChanged = Boolean(
              st.scheduledArrival && st.actualArrival && st.actualArrival !== st.scheduledArrival,
            );
            const depChanged = Boolean(
              st.scheduledDeparture &&
                st.actualDeparture &&
                st.actualDeparture !== st.scheduledDeparture,
            );

            return (
              <div
                key={`${st.code}-${idx}`}
                ref={st.isCurrent ? currentRowRef : undefined}
                className={`grid grid-cols-12 items-center min-h-[68px] transition-colors ${
                  st.isCurrent
                    ? 'bg-light-primary-container/35 rounded-xl px-2 -mx-2 my-0.5 ring-1 ring-light-primary/25'
                    : ''
                }`}
              >
                {/* Arrival (Scheduled + Actual) */}
                <div className="col-span-3 flex flex-col leading-tight gap-0.5 tabular-nums">
                  <span className={`font-mono text-[12px] ${st.isPassed ? 'text-light-on-surface-variant' : 'text-light-on-surface font-medium'}`}>
                    {isFirst ? 'Origin' : formatAmPm(st.scheduledArrival) || '—'}
                  </span>
                  {!isFirst && (
                    <span
                      className={`font-mono text-[11px] ${
                        arrChanged
                          ? 'text-light-error font-semibold'
                          : st.isPassed || st.isCurrent
                            ? 'text-light-emerald'
                            : 'text-light-on-surface-variant'
                      }`}
                    >
                      {formatAmPm(st.actualArrival || st.scheduledArrival) || '---'}
                    </span>
                  )}
                </div>

                {/* Track Rail + Station Details */}
                <div className="col-span-6 flex items-center gap-gutter-sm h-full">
                  <div className="relative flex flex-col items-center justify-center w-7 h-full shrink-0">
                    {!isFirst && (
                      <span
                        className={`w-[3px] flex-1 ${
                          st.isPassed || st.isCurrent
                            ? 'bg-light-primary'
                            : 'bg-light-outline-variant'
                        }`}
                      />
                    )}
                    {st.isCurrent ? (
                      <span
                        title="Current Train Location"
                        className="relative z-10 w-7 h-7 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shadow-md ring-4 ring-light-primary-container"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          train
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`relative z-10 w-3 h-3 rounded-full border-2 ${
                          st.isPassed
                            ? 'bg-light-primary border-light-primary'
                            : 'bg-light-surface-container-lowest border-light-primary/70'
                        }`}
                      />
                    )}
                    {!isLast && (
                      <span
                        className={`w-[3px] flex-1 ${
                          st.isPassed ? 'bg-light-primary' : 'bg-light-outline-variant'
                        }`}
                      />
                    )}
                  </div>

                  <div className="flex flex-col py-2 min-w-0 gap-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`font-body text-body-sm truncate ${
                          st.isCurrent
                            ? 'font-semibold text-light-primary'
                            : st.isPassed
                              ? 'text-light-on-surface-variant'
                              : 'font-medium text-light-on-surface'
                        }`}
                      >
                        {st.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
                        {st.code} · {Math.round(st.distanceKm)} km
                      </span>
                      {st.platform && (
                        <span className="px-1.5 py-0 rounded bg-light-surface-container-low border border-light-outline-variant/80 font-mono text-[10px] text-light-on-surface-variant">
                          PF {st.platform}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Departure (Scheduled + Actual) */}
                <div className="col-span-3 flex flex-col items-end leading-tight gap-0.5 tabular-nums">
                  <span className={`font-mono text-[12px] ${st.isPassed ? 'text-light-on-surface-variant' : 'text-light-on-surface font-medium'}`}>
                    {isLast ? 'End' : formatAmPm(st.scheduledDeparture) || '—'}
                  </span>
                  {!isLast && (
                    <span
                      className={`font-mono text-[11px] ${
                        depChanged
                          ? 'text-light-error font-semibold'
                          : st.isPassed || st.isCurrent
                            ? 'text-light-emerald'
                            : 'text-light-on-surface-variant'
                      }`}
                    >
                      {formatAmPm(st.actualDeparture || st.scheduledDeparture) || '---'}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Live Status Bar */}
      <div className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-light-outline-variant flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-title text-title-sm text-light-on-surface truncate">
            {statusHeadline}
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`font-label text-label-sm ${
                isDelayed ? 'text-light-error' : 'text-light-emerald'
              }`}
            >
              {isDelayed ? `Delayed by ${delayMin} min` : 'On time'}
            </span>
            {schedule?.avgSpeedKmh ? (
              <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                · {Math.round(schedule.avgSpeedKmh)} km/h
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh live train status"
          className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-primary text-light-on-primary shadow-sm hover:opacity-90 disabled:opacity-50 shrink-0"
        >
          <span
            className={`material-symbols-outlined text-title-md ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          >
            refresh
          </span>
        </button>
      </div>
    </div>
  );
}
