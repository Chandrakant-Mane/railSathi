'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import type { ConnectingLeg, ParsedTicket } from '@/schemas/railSchemas';
import { useRailStore } from '@/services/hooks/useRailStore';
import { journeyClientService } from '@/services/impl/JourneyClientServiceImpl';

interface ParsedDateTime {
  value: number;
  hasDate: boolean;
}

function parseRailwayDateTime(raw: string): ParsedDateTime | null {
  const text = raw.trim();
  if (!text) return null;

  // Handle time-only "HH:MM"
  const timeOnly = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (timeOnly) {
    const h = Number(timeOnly[1]);
    const m = Number(timeOnly[2]);
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return { value: h * 60 + m, hasDate: false };
    }
  }

  // Handle "DD-Mon-YYYY HH:MM" or "HH:MM DD-Mon-YYYY"
  const normalized = text.replace(/\bSept\b/i, 'Sep');
  const dmyFirst = /^(\d{1,2})-([A-Za-z]{3,9})-(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(normalized);
  if (dmyFirst) {
    const parsed = Date.parse(`${dmyFirst[2]} ${dmyFirst[1]}, ${dmyFirst[3]} ${dmyFirst[4]}:${dmyFirst[5]}:00`);
    if (!Number.isNaN(parsed)) return { value: parsed, hasDate: true };
  }
  const timeFirst = /^(\d{1,2}):(\d{2})\s+(\d{1,2})-([A-Za-z]{3,9})-(\d{4})$/.exec(normalized);
  if (timeFirst) {
    const parsed = Date.parse(`${timeFirst[4]} ${timeFirst[3]}, ${timeFirst[5]} ${timeFirst[1]}:${timeFirst[2]}:00`);
    if (!Number.isNaN(parsed)) return { value: parsed, hasDate: true };
  }

  const fallback = Date.parse(normalized);
  return Number.isNaN(fallback) ? null : { value: fallback, hasDate: true };
}

function isAfter(later: ParsedDateTime | null, earlier: ParsedDateTime | null): boolean {
  if (!later || !earlier) return true;
  if (later.hasDate !== earlier.hasDate) return true;
  return later.value > earlier.value;
}

function getConnectingLegs(form: ParsedTicket): ConnectingLeg[] {
  const legs: ConnectingLeg[] = [];
  if (form.hasConnectingLeg) {
    legs.push({
      trainNo: form.leg2TrainNo ?? '',
      trainName: form.leg2TrainName ?? '',
      pnr: '',
      fromStation: form.leg2FromStation ?? '',
      departureTime: form.leg2DepartureTime ?? '',
      toStation: form.leg2ToStation ?? '',
      arrivalTime: form.leg2ArrivalTime ?? '',
      platform: form.leg2Platform ?? '',
    });
  }
  if (form.additionalLegs?.length) {
    legs.push(...form.additionalLegs);
  }
  return legs;
}

function applyConnectingLegs(form: ParsedTicket, legs: ConnectingLeg[]): ParsedTicket {
  const leg2 = legs[0];
  return {
    ...form,
    hasConnectingLeg: legs.length > 0,
    leg2TrainNo: leg2?.trainNo ?? '',
    leg2TrainName: leg2?.trainName ?? '',
    leg2FromStation: leg2?.fromStation ?? '',
    leg2DepartureTime: leg2?.departureTime ?? '',
    leg2ToStation: leg2?.toStation ?? '',
    leg2ArrivalTime: leg2?.arrivalTime ?? '',
    leg2Platform: leg2?.platform ?? '',
    additionalLegs: legs.slice(1),
  };
}

function isSameTicket(
  a: { pnr?: string; trainNo?: string; fromStation?: string; departureTime?: string },
  b: { pnr?: string; trainNo?: string; fromStation?: string; departureTime?: string },
): boolean {
  const norm = (v?: string) => (v ?? '').trim().toUpperCase();
  if (norm(a.pnr) && norm(b.pnr) && norm(a.pnr) === norm(b.pnr)) {
    return true;
  }
  return (
    Boolean(norm(a.trainNo)) &&
    norm(a.trainNo) === norm(b.trainNo) &&
    norm(a.fromStation) === norm(b.fromStation) &&
    norm(a.departureTime) === norm(b.departureTime)
  );
}

function getLegErrors(form: ParsedTicket): Record<number, string> {
  const errors: Record<number, string> = {};
  const leg1Dep = parseRailwayDateTime(form.departureTime);
  const leg1Arr = parseRailwayDateTime(form.arrivalTime);
  if (!isAfter(leg1Arr, leg1Dep)) {
    errors[0] = '⚠ Invalid Leg 1 Timings — Arrival must be after Departure';
  }

  let prevArr = leg1Arr;
  const extraLegs = getConnectingLegs(form);
  const allLegs = [
    {
      pnr: form.pnr,
      trainNo: form.trainNo,
      fromStation: form.fromStation,
      departureTime: form.departureTime,
    },
    ...extraLegs,
  ];

  for (let i = 0; i < extraLegs.length; i++) {
    const legIdx = i + 1;
    const legNum = i + 2;
    const leg = extraLegs[i];

    const dupIdx = allLegs.slice(0, legIdx).findIndex((prev) => isSameTicket(prev, leg));
    if (dupIdx !== -1) {
      errors[legIdx] = `⚠ Same ticket uploaded twice — already used in Leg ${dupIdx + 1}.`;
      continue;
    }

    const dep = parseRailwayDateTime(leg.departureTime ?? '');
    if (!isAfter(dep, prevArr)) {
      errors[legIdx] = `⚠ Invalid Connection — Leg ${legNum} Departure must be after Leg ${legNum - 1} Arrival`;
      continue;
    }
    const arr = parseRailwayDateTime(leg.arrivalTime ?? '');
    if (!isAfter(arr, dep)) {
      errors[legIdx] = `⚠ Invalid Leg ${legNum} Timings — Leg ${legNum} Arrival must be after Leg ${legNum} Departure`;
    }
    if (arr) prevArr = arr;
  }

  return errors;
}

export default function ParsedTicketReviewPage() {
  const router = useRouter();
  const { draftTicket, saveDraftTicket } = useRailStore();
  const [form, setForm] = useState<ParsedTicket | null>(draftTicket);
  const [wakeLeadMin, setWakeLeadMin] = useState<number>(envConfig.defaultWakeLeadMin);
  const [saving, setSaving] = useState(false);
  const [scanningLegIdx, setScanningLegIdx] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (draftTicket) {
      setForm(draftTicket);
      return;
    }
    if (saving || form) return;
    if (typeof window !== 'undefined') {
      const savedDraft = window.sessionStorage.getItem('railsathi_draft_ticket');
      if (savedDraft) {
        try {
          setForm(JSON.parse(savedDraft) as ParsedTicket);
          return;
        } catch {
          // ignore malformed draft
        }
      }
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

  const connectingLegs = form ? getConnectingLegs(form) : [];

  const updateConnectingLegField = (
    idx: number,
    key: keyof ConnectingLeg,
    value: string,
  ) => {
    setForm((prev) => {
      if (!prev) return prev;
      const legs = getConnectingLegs(prev);
      legs[idx] = { ...legs[idx], [key]: value };
      return applyConnectingLegs(prev, legs);
    });
  };

  const addConnectingLeg = () => {
    setForm((prev) => {
      if (!prev) return prev;
      const legs = getConnectingLegs(prev);
      legs.push({
        trainNo: '',
        trainName: '',
        pnr: '',
        fromStation: '',
        departureTime: '',
        toStation: '',
        arrivalTime: '',
        platform: '',
      });
      return applyConnectingLegs(prev, legs);
    });
  };

  const removeConnectingLeg = (idx: number) => {
    setForm((prev) => {
      if (!prev) return prev;
      const legs = getConnectingLegs(prev).filter((_, i) => i !== idx);
      return applyConnectingLegs(prev, legs);
    });
  };

  const handleConnectingLegScan = async (
    idx: number,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningLegIdx(idx);
    setErrorMsg(null);
    try {
      const parsed = await journeyClientService.scanTicketFile(file);
      setForm((prev) => {
        if (!prev) return prev;
        const legs = getConnectingLegs(prev);
        legs[idx] = {
          trainNo: parsed.trainNo,
          trainName: parsed.trainName,
          pnr: parsed.pnr,
          fromStation: parsed.fromStation,
          departureTime: parsed.departureTime,
          toStation: parsed.toStation,
          arrivalTime: parsed.arrivalTime,
          platform: parsed.platform ?? '',
        };
        return applyConnectingLegs(prev, legs);
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Could not scan Leg ${idx + 2} ticket`);
    } finally {
      setScanningLegIdx(null);
    }
  };

  const legErrors = form ? getLegErrors(form) : {};
  const firstLegError = Object.values(legErrors)[0] ?? null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!form.trainNo.trim() || !form.fromStation.trim() || !form.toStation.trim()) {
      setErrorMsg('Train number, origin, and destination are required.');
      return;
    }
    if (firstLegError) {
      setErrorMsg(firstLegError);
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

            {legErrors[0] && (
              <p role="alert" className="rounded-md bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container">
                {legErrors[0]}
              </p>
            )}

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

          {connectingLegs.map((leg, idx) => (
            <section
              key={idx}
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
            >
              <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h2 className="font-title text-title-md text-light-on-surface">
                  Leg {idx + 2} Details (Connecting)
                </h2>
                <button
                  type="button"
                  onClick={() => removeConnectingLeg(idx)}
                  className="font-label text-label-sm text-light-error hover:underline"
                >
                  Remove
                </button>
              </header>

              <label className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-dashed border-light-primary bg-light-primary-container/20 text-light-primary font-label text-label-md hover:bg-light-primary-container/40 cursor-pointer">
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  upload_file
                </span>
                <span>
                  {scanningLegIdx === idx
                    ? `Scanning Leg ${idx + 2} Ticket…`
                    : `Scan Leg ${idx + 2} Ticket (Photo / PDF)`}
                </span>
                <input
                  type="file"
                  accept={envConfig.docAllowedMimeTypes.join(',')}
                  onChange={(e) => handleConnectingLegScan(idx, e)}
                  disabled={scanningLegIdx !== null}
                  className="sr-only"
                />
              </label>

              {legErrors[idx + 1] && (
                <p role="alert" className="rounded-md bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container">
                  {legErrors[idx + 1]}
                </p>
              )}

              <div className="grid grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Train Number
                  </span>
                  <input
                    type="text"
                    value={leg.trainNo ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'trainNo', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Train Name
                  </span>
                  <input
                    type="text"
                    value={leg.trainName ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'trainName', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    From Station
                  </span>
                  <input
                    type="text"
                    value={leg.fromStation ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'fromStation', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Departure
                  </span>
                  <input
                    type="text"
                    value={leg.departureTime ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'departureTime', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    To Station
                  </span>
                  <input
                    type="text"
                    value={leg.toStation ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'toStation', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Arrival
                  </span>
                  <input
                    type="text"
                    value={leg.arrivalTime ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'arrivalTime', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs col-span-2">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Platform (Optional)
                  </span>
                  <input
                    type="text"
                    value={leg.platform ?? ''}
                    onChange={(e) => updateConnectingLegField(idx, 'platform', e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>
            </section>
          ))}

          <section>
            <button
              type="button"
              onClick={addConnectingLeg}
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
                    Upload or enter Leg {connectingLegs.length + 2} ticket for transfer tracking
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
        </form>
      </main>

      <BottomTabBar activeTab="camera" />
    </>
  );
}
