'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { TdrPacket } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';
import { formatTdrRemaining } from '@/util/timeFormatUtil';

type CopiedKey = 'pnr' | 'reason' | 'proof' | null;

export default function FileIrctcTdrPage() {
  const activeTripId = useRailStore((s) => s.activeTripId);
  const [packet, setPacket] = useState<TdrPacket | null>(null);
  const [copied, setCopied] = useState<CopiedKey>(null);

  useEffect(() => {
    void journeyClientService
      .getTdrPacket(activeTripId ?? undefined)
      .then((res) => setPacket(res));
  }, [activeTripId]);

  const handleCopy = (key: Exclude<CopiedKey, null>, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopied(key);
    setTimeout(() => setCopied(null), 1400);
  };

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-background border-b border-light-outline-variant px-page-margin py-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex items-center gap-gutter-md">
          <Link
            href={APP_ROUTES.ALERTS}
            aria-label="Go back"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
          </Link>
          <h1 className="font-headline text-headline-md text-light-on-surface">
            File IRCTC TDR
          </h1>
        </div>

        <span
          role="status"
          className="self-start inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-amber-container text-light-on-amber-container font-label text-label-sm tabular-nums"
        >
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            hourglass_empty
          </span>
          <span>
            {packet
              ? `${formatTdrRemaining(packet.remainingMinutes)} (Before ${packet.deadlineTimeLabel})`
              : 'Calculating deadline…'}
          </span>
        </span>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        <section
          aria-labelledby="quick-copy-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <h2 id="quick-copy-heading" className="font-title text-title-md text-light-on-surface">
            Quick-Copy Details
          </h2>

          {packet && (
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-outline">
                    PNR TO SELECT
                  </span>
                  <span className="font-mono text-title-md text-light-on-surface tabular-nums">
                    {packet.pnr}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Copy PNR ${packet.pnr}`}
                  onClick={() => handleCopy('pnr', packet.pnr)}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-light-primary-container/60 text-light-primary hover:bg-light-primary-container transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {copied === 'pnr' ? 'check' : 'content_copy'}
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-outline">
                    REASON TO SELECT
                  </span>
                  <span className="font-body text-body-md text-light-on-surface">
                    {packet.reason}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Copy IRCTC reason"
                  onClick={() => handleCopy('reason', packet.reason)}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-light-primary-container/60 text-light-primary hover:bg-light-primary-container transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {copied === 'reason' ? 'check' : 'content_copy'}
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-outline">
                    DELAY PROOF
                  </span>
                  <span className="font-body text-body-md text-light-on-surface tabular-nums">
                    {packet.delayProof}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Copy delay proof"
                  onClick={() => handleCopy('proof', packet.delayProof)}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-light-primary-container/60 text-light-primary hover:bg-light-primary-container transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {copied === 'proof' ? 'check' : 'content_copy'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        <section
          aria-labelledby="filing-guide-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <h2 id="filing-guide-heading" className="font-title text-title-md text-light-on-surface">
            3-Step Filing Guide
          </h2>

          <ol className="flex flex-col gap-gutter-md">
            <li className="flex items-start gap-gutter-md">
              <span className="w-6 h-6 rounded-full bg-light-primary-container text-light-primary font-label text-label-sm flex items-center justify-center shrink-0 tabular-nums">
                1
              </span>
              <span className="font-body text-body-md text-light-on-surface text-pretty">
                Open IRCTC → My Transactions → File TDR
              </span>
            </li>
            <li className="flex items-start gap-gutter-md">
              <span className="w-6 h-6 rounded-full bg-light-primary-container text-light-primary font-label text-label-sm flex items-center justify-center shrink-0 tabular-nums">
                2
              </span>
              <span className="font-body text-body-md text-light-on-surface tabular-nums text-pretty">
                Select PNR {packet?.pnr ?? '—'} &amp; choose the reason above
              </span>
            </li>
            <li className="flex items-start gap-gutter-md">
              <span className="w-6 h-6 rounded-full bg-light-primary-container text-light-primary font-label text-label-sm flex items-center justify-center shrink-0 tabular-nums">
                3
              </span>
              <span className="font-body text-body-md text-light-on-surface tabular-nums text-pretty">
                Submit before {packet?.deadlineTimeLabel ?? '—'} for 100% refund
              </span>
            </li>
          </ol>
        </section>

        {packet && (
          <section>
            <a
              href={packet.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-colors duration-state-change ease-state-change"
            >
              <span>Open IRCTC TDR Portal ↗</span>
            </a>
          </section>
        )}
      </main>

      <BottomTabBar activeTab="notification" />
    </>
  );
}
