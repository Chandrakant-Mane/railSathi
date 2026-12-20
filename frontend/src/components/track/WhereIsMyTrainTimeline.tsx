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
      ? `Not started • ${schedule.currentStationName}`
      : schedule.status === 'completed'
        ? `Arrived at ${schedule.currentStationName}`
        : schedule.nextStationName
          ? `Next: ${schedule.nextStationName}`
          : `At ${schedule.currentStationName}`
    : 'Fetching live train status…';

  return (
    <div className="flex flex-col border border-light-outline-variant rounded-lg overflow-hidden bg-light-surface-container-lowest">
      {/* Column Header */}
      <div className="grid grid-cols-12 px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">
        <span className="col-span-3">Arrival</span>
        <span className="col-span-6 text-center">
          Day {stops[0]?.day ?? 1} • {schedule?.trainNo ?? '—'}
        </span>
        <span className="col-span-3 text-right">Departure</span>
      </div>

      {/* Vertical Station Timeline */}
      <div className="max-h-96 overflow-y-auto px-gutter-md py-gutter-sm flex flex-col">
        {stops.length === 0 ? (
          <div className="py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            Loading train timetable & live status…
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
                className={`grid grid-cols-12 items-center min-h-[60px] ${
                  st.isCurrent ? 'bg-light-primary-container/30 rounded-md px-1 -mx-1' : ''
                }`}
              >
                {/* Arrival (Scheduled + Actual) */}
                <div className="col-span-3 flex flex-col leading-tight tabular-nums">
                  <span className="font-mono text-mono-sm text-light-on-surface">
                    {isFirst ? 'Start' : formatAmPm(st.scheduledArrival) || '—'}
                  </span>
                  <span
                    className={`font-mono text-mono-sm ${
                      arrChanged ? 'text-light-error font-medium' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {isFirst
                      ? '---'
                      : formatAmPm(st.actualArrival || st.scheduledArrival) || '---'}
                  </span>
                </div>

                {/* Track Line + Station Name + Distance + Platform */}
                <div className="col-span-6 flex items-center gap-gutter-sm h-full">
                  <div className="relative flex flex-col items-center justify-center w-6 h-full shrink-0">
                    {!isFirst && (
                      <span
                        className={`w-1 flex-1 ${
                          st.isPassed || st.isCurrent
                            ? 'bg-light-primary'
                            : 'bg-light-outline-variant'
                        }`}
                      />
                    )}
                    {st.isCurrent ? (
                      <span
                        title="Current Train Location"
                        className="relative z-10 w-6 h-6 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm"
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          train
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`relative z-10 w-2.5 h-2.5 rounded-full border-2 ${
                          st.isPassed
                            ? 'bg-light-primary border-light-primary'
                            : 'bg-light-surface-container-lowest border-light-primary'
                        }`}
                      />
                    )}
                    {!isLast && (
                      <span
                        className={`w-1 flex-1 ${
                          st.isPassed ? 'bg-light-primary' : 'bg-light-outline-variant'
                        }`}
                      />
                    )}
                  </div>

                  <div className="flex flex-col py-1 min-w-0">
                    <span
                      className={`font-body text-body-sm truncate ${
                        st.isCurrent ? 'font-semibold text-light-primary' : 'text-light-on-surface'
                      }`}
                    >
                      {st.name}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                      {Math.round(st.distanceKm)} km
                      {st.platform ? ` • Platform ${st.platform}` : ''}
                    </span>
                  </div>
                </div>

                {/* Departure (Scheduled + Actual) */}
                <div className="col-span-3 flex flex-col items-end leading-tight tabular-nums">
                  <span className="font-mono text-mono-sm text-light-on-surface">
                    {isLast ? 'End' : formatAmPm(st.scheduledDeparture) || '—'}
                  </span>
                  <span
                    className={`font-mono text-mono-sm ${
                      depChanged ? 'text-light-error font-medium' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {isLast
                      ? '---'
                      : formatAmPm(st.actualDeparture || st.scheduledDeparture) || '---'}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Live Status Bar */}
      <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-title text-title-sm text-light-on-surface truncate">
            {statusHeadline}
          </span>
          <span
            className={`inline-flex items-center gap-1 font-label text-label-sm ${
              isDelayed ? 'text-light-error' : 'text-light-emerald'
            }`}
          >
            {isDelayed ? `Delayed by ${delayMin} mins` : 'On time'}
            {schedule?.avgSpeedKmh ? ` • ${Math.round(schedule.avgSpeedKmh)} km/h` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh live train status"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary hover:opacity-90 disabled:opacity-50 shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            refresh
          </span>
        </button>
      </div>
    </div>
  );
}
