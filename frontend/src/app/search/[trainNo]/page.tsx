'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import {
  WhereIsMyTrainTimeline,
  type TrainScheduleData,
} from '@/components/track/WhereIsMyTrainTimeline';
import { ApiEndpoints } from '@/http/ApiEndpoints';

export default function SearchTrainStatusPage({
  params,
}: {
  params: Promise<{ trainNo: string }>;
}) {
  const { trainNo } = use(params);
  const searchParams = useSearchParams();
  const trainNameParam = searchParams.get('name') ?? '';
  const fromParam = searchParams.get('from') ?? '';
  const toParam = searchParams.get('to') ?? '';

  const [schedule, setSchedule] = useState<TrainScheduleData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSchedule = useCallback(async () => {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await fetch(ApiEndpoints.TRAIN_SCHEDULE(trainNo), {
        cache: 'no-store',
      });
      if (!res.ok) {
        let msg = `Unable to load status for train ${trainNo}.`;
        try {
          const errJson = await res.json();
          if (errJson?.message) msg = errJson.message;
        } catch {
          // ignore JSON parse errors
        }
        setErrorMsg(msg);
        return;
      }
      const json = await res.json();
      const data = json?.data ?? json;
      if (data?.trainNo) {
        setSchedule(data as TrainScheduleData);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error loading train status.');
    } finally {
      setRefreshing(false);
    }
  }, [trainNo]);

  useEffect(() => {
    void loadSchedule();
    const timer = setInterval(() => void loadSchedule(), 30_000);
    return () => clearInterval(timer);
  }, [loadSchedule]);

  const displayName = schedule?.trainName || trainNameParam || `Train ${trainNo}`;
  const delayMin = schedule?.delayMinutes ?? 0;
  const isDelayed = delayMin > 0;
  const statusText = schedule
    ? isDelayed
      ? `Delayed by ${delayMin}m`
      : schedule.status === 'not-started'
        ? 'Not started'
        : schedule.status === 'completed'
          ? 'Completed'
          : 'On time'
    : 'Live';
  const statusClass = isDelayed
    ? 'bg-light-error-container text-light-on-error-container'
    : schedule?.status === 'not-started'
      ? 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant'
      : 'bg-light-emerald-container text-light-on-emerald-container';

  return (
    <>
      <AppHeader title="Train Status" backHref={APP_ROUTES.SEARCH} />

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-md max-w-3xl mx-auto w-full">
        {/* Train Summary Card */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-start justify-between gap-gutter-md">
            <div className="flex items-start gap-gutter-md min-w-0">
              <span className="w-11 h-11 rounded-xl bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  train
                </span>
              </span>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="font-mono text-label-sm font-semibold text-light-primary tracking-wide tabular-nums">
                  TRAIN {trainNo}
                </span>
                <h2 className="font-headline text-title-md text-light-on-surface leading-snug break-words">
                  {displayName}
                </h2>
              </div>
            </div>

            <span className={`px-2.5 py-1 rounded-full font-label text-label-sm shrink-0 whitespace-nowrap ${statusClass}`}>
              {statusText}
            </span>
          </div>

          {(fromParam || toParam) && (
            <div className="pt-gutter-sm border-t border-light-outline-variant/60 flex items-center gap-gutter-sm font-body text-body-sm text-light-on-surface-variant flex-wrap">
              <span className="font-medium text-light-on-surface">{fromParam}</span>
              {fromParam && toParam && (
                <span className="material-symbols-outlined text-[15px] text-light-primary" aria-hidden="true">
                  arrow_forward
                </span>
              )}
              <span className="font-medium text-light-on-surface">{toParam}</span>
            </div>
          )}
        </section>

        {errorMsg && (
          <p
            role="alert"
            className="rounded-xl bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container"
          >
            {errorMsg}
          </p>
        )}

        {/* Polished Where Is My Train Timeline */}
        <WhereIsMyTrainTimeline
          schedule={schedule}
          onRefresh={() => void loadSchedule()}
          refreshing={refreshing}
        />
      </main>

      <BottomTabBar activeTab="availability" />
    </>
  );
}
