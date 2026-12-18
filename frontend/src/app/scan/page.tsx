'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppHeader } from '@/components/nav/AppHeader';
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
      <AppHeader title="Add Ticket" />

      <AuthGuard>
        <main className="flex-1 flex flex-col justify-center max-w-lg mx-auto w-full px-page-margin py-gutter-xl pb-28 gap-gutter-md">
        <section className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl flex flex-col items-center text-center gap-gutter-lg shadow-sm">
          <div className="w-14 h-14 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              confirmation_number
            </span>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-title text-title-md text-light-on-surface">
              Upload IRCTC or UTS Ticket
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              PDF, JPG, PNG, or WEBP up to 5 MB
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
              <span>{busy ? 'Reading ticket…' : 'Choose Ticket File'}</span>
            </span>
          </label>

          {errorMsg && (
            <p role="alert" className="font-body text-body-sm text-light-error">
              {errorMsg}
            </p>
          )}
        </section>

        <button
          type="button"
          onClick={handleManualEntry}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            edit_note
          </span>
          <span>Enter Train Details Manually</span>
        </button>
      </main>
      </AuthGuard>

      <BottomTabBar activeTab="camera" />
    </>
  );
}
