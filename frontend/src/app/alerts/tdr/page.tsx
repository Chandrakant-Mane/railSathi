'use client';

import { useEffect, useState } from 'react';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { TdrPacket } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

export default function FileIrctcTdrPage() {
  const { trips, activeTripId } = useRailStore();
  const [packet, setPacket] = useState<TdrPacket | null>(null);

  const missedTrip =
    trips.find(
      (t) =>
        Boolean(t.leg2) &&
        (t.riskLevel === 'MISSED' || t.riskLevel === 'HIGH_RISK'),
    ) ??
    trips.find((t) => t.tripId === activeTripId) ??
    trips[0] ??
    null;

  useEffect(() => {
    void journeyClientService
      .getTdrPacket(missedTrip?.tripId ?? activeTripId ?? undefined)
      .then((res) => setPacket(res))
      .catch(() => {});
  }, [missedTrip?.tripId, activeTripId]);

  const portalUrl = packet?.portalUrl || envConfig.irctcTdrPortalUrl;

  return (
    <>
      <AppHeader title="TDR Refund Guide" backHref={APP_ROUTES.ALERTS} />

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg max-w-3xl mx-auto w-full">
        {/* Awareness Banner */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant border-l-4 border-l-light-primary rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="w-9 h-9 rounded-xl bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                info
              </span>
            </span>
            <h2 className="font-headline text-title-md text-light-on-surface">
              When Can You File a TDR?
            </h2>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
            A Ticket Deposit Receipt (TDR) lets you claim a refund on IRCTC when your first train is delayed and causes you to miss your connecting train, or when a train is delayed by more than 3 hours and you choose not to travel.
          </p>
        </section>

        {/* TDR Details */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">
            TDR Details
          </h2>

          <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-gutter-md flex flex-col gap-gutter-sm">
            {missedTrip?.leg2 ? (
              <>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Delayed Train
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {missedTrip.leg1.trainNo} {missedTrip.leg1.trainName}
                    {missedTrip.leg1.delayMinutes > 0
                      ? ` (+${missedTrip.leg1.delayMinutes}m)`
                      : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Missed Connection
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {missedTrip.leg2.trainNo} ({missedTrip.leg2.fromCode} → {missedTrip.leg2.toCode})
                  </span>
                </div>
              </>
            ) : null}

            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                IRCTC Reason
              </span>
              <span className="font-body text-body-sm font-medium text-light-on-surface text-right">
                {packet?.reason ?? 'Connecting train missed due to late running of train'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Filing Window
              </span>
              <span className="font-body text-body-sm text-light-on-surface text-right">
                Within 3 hours of scheduled departure
              </span>
            </div>
          </div>
        </section>

        {/* How to Apply */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">
            How to Apply on IRCTC
          </h2>

          <ol className="flex flex-col gap-gutter-sm">
            {[
              'Log in to IRCTC and open My Transactions → File TDR.',
              'Select your ticket PNR and choose the late/missed connection reason.',
              'Submit the TDR request within the filing window to initiate your refund.',
            ].map((step, idx) => (
              <li key={idx} className="flex items-start gap-gutter-md">
                <span className="w-6 h-6 rounded-full bg-light-primary-container text-light-primary font-label text-label-sm flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                  {idx + 1}
                </span>
                <span className="font-body text-body-sm text-light-on-surface leading-relaxed">
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Direct IRCTC Link */}
        <a
          href={portalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-xl bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-opacity shadow-sm"
        >
          <span>Open IRCTC TDR Portal</span>
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            open_in_new
          </span>
        </a>
      </main>

      <BottomTabBar activeTab="notification" />
    </>
  );
}
