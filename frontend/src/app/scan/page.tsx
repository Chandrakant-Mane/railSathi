'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

export default function CameraUploadPage() {
  const router = useRouter();
  const setDraftTicket = useRailStore((s) => s.setDraftTicket);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const parsed = await journeyClientService.scanTicketFile(file);
      setDraftTicket(parsed);
      router.push(APP_ROUTES.SCAN_REVIEW);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not scan ticket');
    } finally {
      setBusy(false);
    }
  };

  const handleSampleJourney = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const sample = await journeyClientService.getSampleTicket();
      setDraftTicket(sample);
      router.push(`${APP_ROUTES.SCAN_REVIEW}?mode=sample`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sample journey unavailable');
    } finally {
      setBusy(false);
    }
  };

  const handleManualEntry = () => {
    setDraftTicket({
      sourceType: 'Manual Entry',
      confidence: 1,
      autoExtracted: false,
      trainNo: '',
      trainName: '',
      pnr: '',
      platform: '',
      fromStation: '',
      departureTime: '',
      toStation: '',
      arrivalTime: '',
      hasConnectingLeg: false,
      leg2TrainNo: '',
      leg2TrainName: '',
      leg2FromStation: '',
      leg2DepartureTime: '',
      leg2ToStation: '',
      leg2ArrivalTime: '',
      leg2Platform: '',
    });
    router.push(`${APP_ROUTES.SCAN_REVIEW}?mode=manual`);
  };

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-surface/95 border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between">
        <h1 className="font-headline text-headline-md text-light-on-surface">
          Scan or Upload Ticket
        </h1>
      </header>

      <main className="flex-1 flex flex-col justify-center px-page-margin py-gutter-xl pb-28 gap-gutter-xl">
        <section className="w-full bg-light-surface-container-lowest border-2 border-dashed border-light-outline-variant rounded-lg p-gutter-xl flex flex-col items-center text-center gap-gutter-lg shadow-sm">
          <div className="w-16 h-16 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
              photo_camera
            </span>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-title text-title-md text-light-on-surface">
              Capture or Pick Your Ticket
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              Supports IRCTC e-ticket PDFs, screenshots, and UTS mobile tickets.
            </p>
          </div>

          <label className="w-full cursor-pointer">
            <input
              type="file"
              accept={envConfig.docAllowedMimeTypes.join(',')}
              onChange={handleFileChange}
              disabled={busy}
              className="sr-only"
            />
            <span className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-colors duration-state-change ease-state-change">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                upload_file
              </span>
              <span>{busy ? 'Extracting Ticket…' : 'Upload Train Ticket (IRCTC / UTS)'}</span>
            </span>
          </label>

          {errorMsg && (
            <p role="alert" className="font-body text-body-sm text-light-error">
              {errorMsg}
            </p>
          )}
        </section>

        <section className="flex flex-col items-center gap-gutter-md">
          <div className="flex flex-wrap items-center justify-center gap-gutter-md">
            <button
              type="button"
              onClick={handleManualEntry}
              disabled={busy}
              className="font-label text-label-md text-light-primary hover:underline"
            >
              Enter Train Details Manually
            </button>
            <span className="text-light-outline-variant" aria-hidden="true">
              •
            </span>
            {envConfig.demoModeDefault ? (
              <button
                type="button"
                onClick={handleSampleJourney}
                disabled={busy}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                Try Sample Journey
              </button>
            ) : (
              <Link
                href={APP_ROUTES.TRACK}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                View Tracked Journeys
              </Link>
            )}
          </div>

          <div className="w-full bg-light-surface-container-low rounded-md px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
            <span
              className="material-symbols-outlined text-light-outline text-title-md shrink-0"
              aria-hidden="true"
            >
              auto_awesome
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              We extract train number, PNR, stations, and timings automatically.
            </p>
          </div>
        </section>
      </main>

      <BottomTabBar activeTab="camera" />
    </>
  );
}
