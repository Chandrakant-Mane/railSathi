'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { NextTrainsList } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

type TrainFilter = 'ALL' | 'DIRECT' | 'ONTIME';

export default function NextAvailableTrainsPage() {
  const { trips, activeTripId } = useRailStore();
  const activeTrip = trips.find((t) => t.tripId === activeTripId) ?? trips[0] ?? null;

  const [filter, setFilter] = useState<TrainFilter>('ALL');
  const [data, setData] = useState<NextTrainsList | null>(null);

  useEffect(() => {
    const fromCode = activeTrip?.leg2?.fromStation ?? activeTrip?.transferStation;
    const toCode = activeTrip?.leg2?.toStation;
    void journeyClientService
      .getNextTrains(fromCode, toCode, filter)
      .then((res) => setData(res));
  }, [activeTrip, filter]);

  const filteredTrains = (data?.trains ?? []).filter((train) => {
    if (filter === 'DIRECT') return train.isDirect;
    if (filter === 'ONTIME') return train.isOnTime;
    return true;
  });

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-background border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Link
            href={APP_ROUTES.ALERTS}
            aria-label="Back to Notifications & Alerts"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
          </Link>
          <h1 className="font-headline text-label-lg text-light-on-surface truncate">
            Next Trains: {data ? `${data.fromStation} → ${data.toStation}` : 'Loading…'}
          </h1>
        </div>

        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-md bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
          {data?.afterTimeLabel ?? '—'}
        </span>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm" role="tablist" aria-label="Filter next trains">
          {(
            [
              { key: 'ALL', label: 'All' },
              { key: 'DIRECT', label: 'Direct' },
              { key: 'ONTIME', label: 'On Time' },
            ] as const
          ).map((tab) => {
            const isSelected = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setFilter(tab.key)}
                className={`px-gutter-lg py-gutter-xs rounded-full font-label text-label-md transition-colors duration-state-change ease-state-change ${
                  isSelected
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <section className="flex flex-col gap-gutter-md" aria-label="Available trains">
          {filteredTrains.map((train) => (
            <article
              key={train.trainNo}
              className={`bg-light-surface-container-lowest rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-sm ${
                train.highlighted
                  ? 'border-2 border-light-primary'
                  : 'border border-light-outline-variant'
              }`}
            >
              <header className="flex items-start justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-light-on-surface">
                  {train.trainNo} · {train.trainName}
                </h2>
                <span
                  role="status"
                  className={`inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-sm shrink-0 whitespace-nowrap tabular-nums ${
                    train.isOnTime
                      ? 'bg-light-emerald-container text-light-on-emerald-container'
                      : 'bg-light-amber-container text-light-on-amber-container'
                  }`}
                >
                  {train.statusLabel}
                </span>
              </header>

              <div className="flex items-end justify-between gap-gutter-md">
                <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums text-pretty">
                  Departs {train.departsTime} ({train.platform}) → Arrives {train.arrivesTime}
                </p>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
                  {train.durationLabel}
                </span>
              </div>
            </article>
          ))}
        </section>
      </main>

      <BottomTabBar activeTab="availability" />
    </>
  );
}
