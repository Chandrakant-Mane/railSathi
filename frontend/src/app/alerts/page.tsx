'use client';

import Link from 'next/link';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useRailStore } from '@/services/hooks/useRailStore';

function extractStationCode(code: string | undefined, label: string | undefined): string {
  if (code && code.trim()) return code.trim().toUpperCase();
  const text = (label ?? '').trim().toUpperCase();
  const m = /\(([A-Z0-9]{2,6})\)/.exec(text);
  return m ? m[1] : text;
}

function parseHhmmMinutes(raw: string | undefined): number | null {
  if (!raw) return null;
  const ampm = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(raw);
  if (ampm) {
    let h = Number(ampm[1]);
    const m = Number(ampm[2]);
    const period = ampm[3].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  }
  const match = /(\d{1,2}):(\d{2})/.exec(raw);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function getDelayedArrivalHhmm(
  estimatedTime: string | undefined,
  scheduledArrival: string | undefined,
  delayMinutes: number,
): string {
  const schedMin = parseHhmmMinutes(scheduledArrival);
  const estMin = parseHhmmMinutes(estimatedTime);
  let targetMin = estMin ?? schedMin;
  if (targetMin !== null) {
    // If estimatedTime hasn't been shifted yet, add leg1 delayMinutes
    if (schedMin !== null && estMin === schedMin && delayMinutes > 0) {
      targetMin = (schedMin + delayMinutes) % 1440;
    }
    const hh = String(Math.floor(targetMin / 60)).padStart(2, '0');
    const mm = String(targetMin % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export default function NotificationAlertsPage() {
  const { notifications, trips, markAlertRead } = useRailStore();
  const featured = notifications?.featuredCriticalAlert ?? null;
  const earlier = notifications?.earlierUpdates ?? [];

  // Detect any 2-leg trip where Leg 2 is missed, high risk, or Leg 1 is delayed (>= 1m)
  const missedTrip =
    trips.find(
      (t) =>
        Boolean(t.leg2) &&
        (t.riskLevel === 'MISSED' || t.riskLevel === 'HIGH_RISK'),
    ) ??
    trips.find(
      (t) =>
        Boolean(t.leg2) &&
        (t.liveDelayMinutes >= 1 || (t.leg1?.delayMinutes ?? 0) >= 1),
    ) ??
    null;

  const activeMissedTrip = missedTrip ?? trips.find((t) => Boolean(t.leg2)) ?? null;
  const fallbackLeg1 = activeMissedTrip?.leg1 ?? null;
  const fallbackLeg2 = activeMissedTrip?.leg2 ?? null;

  const buildSearchHref = () => {
    if (!fallbackLeg2) return APP_ROUTES.SEARCH;
    const fromCode = extractStationCode(fallbackLeg2.fromCode, fallbackLeg2.fromStation);
    const toCode = extractStationCode(fallbackLeg2.toCode, fallbackLeg2.toStation);
    const afterHhmm = getDelayedArrivalHhmm(
      fallbackLeg1?.estimatedTime,
      fallbackLeg1?.scheduledArrival,
      fallbackLeg1?.delayMinutes ?? activeMissedTrip?.liveDelayMinutes ?? 0,
    );
    const params = new URLSearchParams({
      from: fromCode,
      to: toCode,
      fromLabel: fallbackLeg2.fromStation,
      toLabel: fallbackLeg2.toStation,
      category: 'EXPRESS',
      auto: '1',
      after: afterHhmm,
    });
    return `${APP_ROUTES.SEARCH}?${params.toString()}`;
  };

  const availableTrainsHref = buildSearchHref();

  return (
    <>
      <AppHeader title="Notifications & Alerts" />

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-xl">
        {featured ? (
          <section className="bg-light-surface-container-lowest border border-light-error/40 border-l-4 border-l-light-error rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-col gap-gutter-sm">
              <div>
                <span
                  role="status"
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm"
                >
                  <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                    error
                  </span>
                  <span>{featured.badgeLabel}</span>
                </span>
              </div>

              <h2 className="font-headline text-headline-md text-light-on-surface text-balance">
                {featured.headline}
              </h2>
            </header>

            <div className="flex flex-col gap-gutter-sm bg-light-error-container/25 rounded-xl p-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {featured.leg1Label}
                </span>
                <span className="font-mono text-mono-sm text-light-error tabular-nums">
                  {featured.leg1Value}
                </span>
              </div>
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {featured.leg2Label}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {featured.leg2Value}
                </span>
              </div>
              <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-error-container">
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  PNR: {featured.pnr}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  Platform: {featured.platform}
                </span>
              </div>
            </div>

            <footer className="grid grid-cols-2 gap-gutter-sm">
              <Link
                href={availableTrainsHref}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-md rounded-lg bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95 transition-colors duration-state-change ease-state-change whitespace-nowrap"
              >
                <span>Available Trains</span>
              </Link>
              <Link
                href={APP_ROUTES.TDR}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-md rounded-lg bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md hover:bg-light-primary-container/30 transition-colors duration-state-change ease-state-change whitespace-nowrap"
              >
                <span>TDR Refund</span>
              </Link>
            </footer>
          </section>
        ) : (
          missedTrip?.leg2 && (
            <section className="bg-light-surface-container-lowest border border-light-error/40 border-l-4 border-l-light-error rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <header className="flex flex-col gap-gutter-sm">
                <div>
                  <span
                    role="status"
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm"
                  >
                    <span>
                      {missedTrip.riskLevel === 'MISSED'
                        ? 'Connection Missed'
                        : missedTrip.riskLevel === 'HIGH_RISK'
                          ? 'High Risk Connection'
                          : `Train Delayed (+${Math.max(missedTrip.liveDelayMinutes, missedTrip.leg1.delayMinutes)}m)`}
                    </span>
                  </span>
                </div>
                <h2 className="font-headline text-title-lg text-light-on-surface text-balance">
                  {missedTrip.riskLevel === 'MISSED' || missedTrip.riskLevel === 'HIGH_RISK'
                    ? `You may miss ${missedTrip.leg2.trainNo} ${missedTrip.leg2.trainName}`
                    : `Leg 1 delayed before ${missedTrip.leg2.trainNo} ${missedTrip.leg2.trainName}`}
                </h2>
              </header>

              <div className="flex flex-col gap-gutter-sm bg-light-error-container/25 rounded-xl p-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Leg 1: {missedTrip.leg1.trainNo} {missedTrip.leg1.trainName}
                  </span>
                  <span className="font-mono text-mono-sm text-light-error tabular-nums shrink-0">
                    {missedTrip.leg1.delayMinutes > 0
                      ? `+${missedTrip.leg1.delayMinutes}m late`
                      : missedTrip.leg1.estimatedTime}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Leg 2: {missedTrip.leg2.fromStation} → {missedTrip.leg2.toStation}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums shrink-0">
                    Dep {missedTrip.leg2.scheduledDeparture}
                  </span>
                </div>
              </div>

              <footer className="grid grid-cols-2 gap-gutter-sm">
                <Link
                  href={availableTrainsHref}
                  className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-md rounded-lg bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95 transition-colors duration-state-change ease-state-change whitespace-nowrap"
                >
                  <span>Available Trains</span>
                </Link>
                <Link
                  href={APP_ROUTES.TDR}
                  className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-md rounded-lg bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md hover:bg-light-primary-container/30 transition-colors duration-state-change ease-state-change whitespace-nowrap"
                >
                  <span>TDR Refund</span>
                </Link>
              </footer>
            </section>
          )
        )}

        <section className="flex flex-col gap-gutter-md" aria-label="Earlier notifications">
          {(earlier.length > 0 || (!featured && !missedTrip?.leg2)) && (
            <h2 className="font-title text-title-md text-light-on-surface">Earlier Updates</h2>
          )}

          {earlier.length === 0 ? (
            !featured &&
            !missedTrip?.leg2 && (
              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-xl text-center">
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No notifications yet.
                </p>
              </div>
            )
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {earlier.map((item) => {
                const accentClass =
                  item.tone === 'warning'
                    ? 'border-l-light-amber'
                    : item.tone === 'error'
                      ? 'border-l-light-error'
                      : 'border-l-light-emerald';
                const iconWrap =
                  item.tone === 'warning'
                    ? 'bg-light-amber-container text-light-on-amber-container'
                    : item.tone === 'error'
                      ? 'bg-light-error-container text-light-on-error-container'
                      : 'bg-light-emerald-container text-light-on-emerald-container';
                const iconName =
                  item.tone === 'warning'
                    ? 'schedule'
                    : item.tone === 'error'
                      ? 'priority_high'
                      : 'check_circle';

                return (
                  <article
                    key={item.alertId}
                    onClick={() => {
                      if (!item.read) void markAlertRead(item.alertId);
                    }}
                    className={`bg-light-surface-container-lowest border border-light-outline-variant border-l-4 ${accentClass} rounded-2xl p-gutter-lg shadow-sm flex items-start gap-gutter-md cursor-pointer hover:border-light-primary/50 transition-colors`}
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconWrap}`}
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {iconName}
                      </span>
                    </span>
                    <div className="flex flex-col gap-1 flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <h3 className="font-title text-title-sm text-light-on-surface leading-snug">
                          {item.title}
                        </h3>
                        <span className="font-mono text-[11px] text-light-on-surface-variant bg-light-surface-container-low px-gutter-sm py-0.5 rounded-md tabular-nums shrink-0">
                          {item.timeLabel}
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <BottomTabBar activeTab="notification" />
    </>
  );
}
