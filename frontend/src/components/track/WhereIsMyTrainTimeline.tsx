'use client';

import type { RouteGeometry } from '@/schemas/railSchemas';

export interface LiveTrainSummary {
  trainNo: string;
  trainName: string;
  status: string;
  delayMinutes: number;
  currentStationCode: string;
  currentStationName: string;
  nextStationCode?: string;
  nextStationName?: string;
  platform?: string;
  avgSpeedKmh?: number;
  lastUpdatedAt?: string;
}

interface WhereIsMyTrainTimelineProps {
  geometry: RouteGeometry | null;
  live: LiveTrainSummary | null;
  onRefresh: () => void;
  refreshing?: boolean;
}

export function WhereIsMyTrainTimeline({
  geometry,
  live,
  onRefresh,
  refreshing = false,
}: WhereIsMyTrainTimelineProps) {
  const stations = geometry?.stations ?? [];
  const currentIdx = stations.findIndex(
    (st) =>
      st.role === 'CURRENT' ||
      (live?.currentStationCode &&
        st.code.toUpperCase() === live.currentStationCode.toUpperCase()),
  );

  const delayMin = live?.delayMinutes ?? 0;
  const isDelayed = delayMin > 0;
  const statusHeadline = live?.currentStationName
    ? live.status === 'not-started'
      ? `Not started • ${live.currentStationName}`
      : live.status === 'completed'
        ? `Arrived at ${live.currentStationName}`
        : `At ${live.currentStationName}`
    : 'Fetching live train position…';

  return (
    <div className="flex flex-col border border-light-outline-variant rounded-lg overflow-hidden bg-light-surface-container-lowest">
      {/* Column Header */}
      <div className="grid grid-cols-12 px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">
        <span className="col-span-3">Code</span>
        <span className="col-span-6">Station</span>
        <span className="col-span-3 text-right">Status</span>
      </div>

      {/* Vertical Station Timeline */}
      <div className="max-h-80 overflow-y-auto px-gutter-md py-gutter-sm flex flex-col">
        {stations.length === 0 ? (
          <div className="py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            Loading train route stations…
          </div>
        ) : (
          stations.map((st, idx) => {
            const isCurrent = idx === currentIdx;
            const isPassed = currentIdx >= 0 && idx < currentIdx;
            const isFirst = idx === 0;
            const isLast = idx === stations.length - 1;

            return (
              <div
                key={`${st.code}-${idx}`}
                className={`grid grid-cols-12 items-center min-h-[48px] ${
                  isCurrent ? 'bg-light-primary-container/35 rounded-md px-1 -mx-1' : ''
                }`}
              >
                <span className="col-span-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {st.code}
                </span>

                {/* Track Line + Station Name */}
                <div className="col-span-6 flex items-center gap-gutter-sm h-full">
                  <div className="relative flex flex-col items-center justify-center w-6 h-full shrink-0">
                    {!isFirst && (
                      <span
                        className={`w-1 flex-1 ${
                          isPassed || isCurrent ? 'bg-light-primary' : 'bg-light-outline-variant'
                        }`}
                      />
                    )}
                    {isCurrent ? (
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
                          isPassed
                            ? 'bg-light-primary border-light-primary'
                            : 'bg-light-surface-container-lowest border-light-primary'
                        }`}
                      />
                    )}
                    {!isLast && (
                      <span
                        className={`w-1 flex-1 ${
                          isPassed ? 'bg-light-primary' : 'bg-light-outline-variant'
                        }`}
                      />
                    )}
                  </div>

                  <div className="flex flex-col py-1 min-w-0">
                    <span
                      className={`font-body text-body-sm truncate ${
                        isCurrent
                          ? 'font-semibold text-light-primary'
                          : isPassed
                            ? 'text-light-on-surface-variant'
                            : 'text-light-on-surface'
                      }`}
                    >
                      {st.name}
                    </span>
                    {isCurrent && live?.platform ? (
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        Platform {live.platform}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="col-span-3 text-right">
                  {isCurrent ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
                      Live
                    </span>
                  ) : isPassed ? (
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Passed
                    </span>
                  ) : isLast ? (
                    <span className="font-label text-label-sm text-light-emerald">Dest</span>
                  ) : (
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Ahead
                    </span>
                  )}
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
            {live?.nextStationName && live.status === 'running'
              ? ` • Next: ${live.nextStationName}`
              : ''}
          </span>
          <span
            className={`inline-flex items-center gap-1 font-label text-label-sm ${
              isDelayed ? 'text-light-error' : 'text-light-emerald'
            }`}
          >
            {isDelayed ? `Delayed by ${delayMin} mins` : 'On time'}
            {live?.avgSpeedKmh ? ` • ${Math.round(live.avgSpeedKmh)} km/h` : ''}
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
