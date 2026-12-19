'use client';

import Link from 'next/link';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useRailStore } from '@/services/hooks/useRailStore';

export default function NotificationAlertsPage() {
  const { notifications, markAlertRead } = useRailStore();
  const featured = notifications?.featuredCriticalAlert ?? null;
  const earlier = notifications?.earlierUpdates ?? [];

  return (
    <>
      <AppHeader title="Notifications & Alerts" />

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-xl">
        {featured && (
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
                href={APP_ROUTES.NEXT_TRAINS}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-md rounded-lg bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95 transition-colors duration-state-change ease-state-change whitespace-nowrap"
              >
                <span>Next Trains</span>
              </Link>
              <Link
                href={APP_ROUTES.TDR}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-md rounded-lg bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md hover:bg-light-primary-container/30 transition-colors duration-state-change ease-state-change whitespace-nowrap"
              >
                <span>TDR Refund</span>
              </Link>
            </footer>
          </section>
        )}

        <section className="flex flex-col gap-gutter-md" aria-label="Earlier notifications">
          <h2 className="font-title text-title-md text-light-on-surface">Earlier Updates</h2>

          {earlier.length === 0 ? (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-xl text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No notifications yet.
              </p>
            </div>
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
