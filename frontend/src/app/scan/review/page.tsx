'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { ParsedTicket } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

export default function ParsedTicketReviewPage() {
  const router = useRouter();
  const { draftTicket, saveDraftTicket } = useRailStore();
  const [form, setForm] = useState<ParsedTicket | null>(draftTicket);
  const [wakeLeadMin, setWakeLeadMin] = useState<number>(envConfig.defaultWakeLeadMin);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (draftTicket) {
      setForm(draftTicket);
      return;
    }
    void journeyClientService
      .getSampleTicket()
      .then((sample) => setForm(sample))
      .catch(() => {
        setForm({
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
      });
  }, [draftTicket]);

  const updateField = <K extends keyof ParsedTicket>(key: K, value: ParsedTicket[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!form.trainNo.trim() || !form.fromStation.trim() || !form.toStation.trim()) {
      setErrorMsg('Train number, origin, and destination are required.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await saveDraftTicket(form, wakeLeadMin);
      router.push(APP_ROUTES.TRACK);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save journey');
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <div className="flex-1 flex items-center justify-center p-gutter-xl">
        <span className="font-body text-body-md text-light-on-surface-variant">
          Loading ticket details…
        </span>
      </div>
    );
  }

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-surface/95 border-b border-light-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href={APP_ROUTES.SCAN}
            aria-label="Back to Camera Upload"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined text-title-md">arrow_back</span>
          </Link>
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Verify Ticket Details
          </h1>
        </div>

        <span
          role="status"
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm shrink-0"
        >
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            check_circle
          </span>
          <span>{form.autoExtracted ? 'Auto-Extracted' : 'Manual Entry'}</span>
        </span>
      </header>

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        <form onSubmit={handleSave} className="flex flex-col gap-gutter-lg">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface">Leg 1 Details</h2>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                {form.sourceType}
              </span>
            </header>

            <div className="grid grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Train Number
                </span>
                <input
                  type="text"
                  value={form.trainNo}
                  onChange={(e) => updateField('trainNo', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Train Name
                </span>
                <input
                  type="text"
                  value={form.trainName}
                  onChange={(e) => updateField('trainName', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  PNR Number
                </span>
                <input
                  type="text"
                  value={form.pnr}
                  onChange={(e) => updateField('pnr', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Platform (Optional)
                </span>
                <input
                  type="text"
                  value={form.platform ?? ''}
                  onChange={(e) => updateField('platform', e.target.value)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  From Station
                </span>
                <input
                  type="text"
                  value={form.fromStation}
                  onChange={(e) => updateField('fromStation', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Departure
                </span>
                <input
                  type="text"
                  value={form.departureTime}
                  onChange={(e) => updateField('departureTime', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  To Station
                </span>
                <input
                  type="text"
                  value={form.toStation}
                  onChange={(e) => updateField('toStation', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Arrival
                </span>
                <input
                  type="text"
                  value={form.arrivalTime}
                  onChange={(e) => updateField('arrivalTime', e.target.value)}
                  required
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>
            </div>
          </section>

          {form.hasConnectingLeg && (
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h2 className="font-title text-title-md text-light-on-surface">
                  Leg 2 Details (Connecting)
                </h2>
                <button
                  type="button"
                  onClick={() => updateField('hasConnectingLeg', false)}
                  className="font-label text-label-sm text-light-error hover:underline"
                >
                  Remove
                </button>
              </header>

              <div className="grid grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Train Number
                  </span>
                  <input
                    type="text"
                    value={form.leg2TrainNo ?? ''}
                    onChange={(e) => updateField('leg2TrainNo', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Train Name
                  </span>
                  <input
                    type="text"
                    value={form.leg2TrainName ?? ''}
                    onChange={(e) => updateField('leg2TrainName', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    From Station
                  </span>
                  <input
                    type="text"
                    value={form.leg2FromStation || form.toStation}
                    onChange={(e) => updateField('leg2FromStation', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Departure
                  </span>
                  <input
                    type="text"
                    value={form.leg2DepartureTime ?? ''}
                    onChange={(e) => updateField('leg2DepartureTime', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    To Station
                  </span>
                  <input
                    type="text"
                    value={form.leg2ToStation ?? ''}
                    onChange={(e) => updateField('leg2ToStation', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Platform
                  </span>
                  <input
                    type="text"
                    value={form.leg2Platform ?? ''}
                    onChange={(e) => updateField('leg2Platform', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>
            </section>
          )}

          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                  alarm
                </span>
                <div className="flex flex-col">
                  <span className="font-title text-title-sm text-light-on-surface">
                    Wake-Up Alarm Lead Time
                  </span>
                  <span className="font-body text-body-xs text-light-on-surface-variant">
                    Ring before reaching destination station
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container text-light-primary font-label text-label-md tabular-nums shrink-0">
                {wakeLeadMin} min before
              </span>
            </div>

            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={wakeLeadMin}
              aria-label="Wake-up alarm lead time in minutes before destination"
              onChange={(e) => setWakeLeadMin(Number(e.target.value))}
              className="w-full accent-light-primary cursor-pointer"
            />

            <div className="flex items-center justify-between gap-gutter-xs">
              {[10, 15, 20, 30, 45].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setWakeLeadMin(mins)}
                  className={`flex-1 py-gutter-xs rounded-md font-label text-label-sm border transition-colors ${
                    wakeLeadMin === mins
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:border-light-primary/50'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </section>

          {errorMsg && (
            <p role="alert" className="font-body text-body-sm text-light-error">
              {errorMsg}
            </p>
          )}

          <section className="flex flex-col gap-gutter-sm">
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 transition-colors duration-state-change ease-state-change disabled:opacity-60"
            >
              <span>{saving ? 'Saving…' : 'Save Changes'}</span>
            </button>

            <Link
              href={APP_ROUTES.SCAN}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              <span>Back</span>
            </Link>
          </section>

          {!form.hasConnectingLeg && (
            <section>
              <button
                type="button"
                onClick={() => updateField('hasConnectingLeg', true)}
                className="w-full bg-light-surface-container-lowest border border-dashed border-light-primary rounded-lg p-gutter-lg flex items-center justify-between gap-gutter-md hover:bg-light-primary-container/30 transition-colors duration-state-change ease-state-change text-left"
              >
                <div className="flex items-center gap-gutter-md">
                  <span className="w-10 h-10 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      add_circle
                    </span>
                  </span>
                  <div className="flex flex-col">
                    <span className="font-title text-title-md text-light-primary text-balance">
                      + Add More Trains (Connecting Leg)
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Upload or enter Leg 2 ticket for transfer tracking
                    </span>
                  </div>
                </div>
                <span
                  className="material-symbols-outlined text-light-primary text-title-md shrink-0"
                  aria-hidden="true"
                >
                  chevron_right
                </span>
              </button>
            </section>
          )}
        </form>
      </main>

      <BottomTabBar activeTab="camera" />
    </>
  );
}
