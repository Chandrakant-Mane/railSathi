'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { envConfig } from '@/config/envConfig';
import { APP_ROUTES } from '@/constant/appConstants';
import { AppHeader } from '@/components/nav/AppHeader';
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

function formatSourceLabel(raw?: string): string {
  const val = (raw ?? '').trim().toUpperCase();
  if (val === 'IRCTC_ETICKET') return 'IRCTC e-Ticket';
  if (val === 'UTS_TICKET') return 'UTS Ticket';
  return raw?.trim() || 'Ticket';
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthIndexFromName(mon: string): number {
  const norm = mon.trim().slice(0, 3).toLowerCase();
  return MONTH_NAMES.findIndex((m) => m.toLowerCase() === norm);
}

function splitRailwayDateTime(raw: string): { dateIso: string; timeStr: string } {
  const text = raw.trim().replace(/\bSept\b/i, 'Sep');
  if (!text) return { dateIso: '', timeStr: '' };

  const timeOnly = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (timeOnly) {
    return {
      dateIso: '',
      timeStr: `${timeOnly[1].padStart(2, '0')}:${timeOnly[2]}`,
    };
  }

  const timeFirst = /^(\d{1,2}):(\d{2})\s+(\d{1,2})-([A-Za-z]{3,9})-(\d{4})$/.exec(text);
  if (timeFirst) {
    const mIdx = monthIndexFromName(timeFirst[4]);
    if (mIdx >= 0) {
      return {
        timeStr: `${timeFirst[1].padStart(2, '0')}:${timeFirst[2]}`,
        dateIso: `${timeFirst[5]}-${String(mIdx + 1).padStart(2, '0')}-${timeFirst[3].padStart(2, '0')}`,
      };
    }
  }

  const dmyFirst = /^(\d{1,2})-([A-Za-z]{3,9})-(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(text);
  if (dmyFirst) {
    const mIdx = monthIndexFromName(dmyFirst[2]);
    if (mIdx >= 0) {
      return {
        dateIso: `${dmyFirst[3]}-${String(mIdx + 1).padStart(2, '0')}-${dmyFirst[1].padStart(2, '0')}`,
        timeStr: dmyFirst[4] ? `${dmyFirst[4].padStart(2, '0')}:${dmyFirst[5]}` : '',
      };
    }
  }

  const isoOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (isoOnly) {
    return { dateIso: text, timeStr: '' };
  }

  return { dateIso: '', timeStr: '' };
}

function formatRailwayDateTime(dateIso: string, timeStr: string): string {
  const datePart = (() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
    if (!m) return '';
    const mon = MONTH_NAMES[Number(m[2]) - 1];
    return mon ? `${m[3]}-${mon}-${m[1]}` : '';
  })();

  if (timeStr && datePart) return `${timeStr} ${datePart}`;
  if (datePart) return datePart;
  if (timeStr) return timeStr;
  return '';
}

function RailwayDateTimeField({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  required?: boolean;
}) {
  const { dateIso, timeStr } = splitRailwayDateTime(value);

  return (
    <div className="flex flex-col gap-gutter-xs col-span-2 sm:col-span-1">
      <div className="flex items-center justify-between gap-gutter-xs">
        <span className="font-label text-label-md text-light-on-surface-variant">
          {label}
        </span>
        {value.trim() && (
          <span className="font-mono text-[11px] text-light-primary tabular-nums">
            {value}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-gutter-xs">
        <label className="relative flex items-center">
          <span
            className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-2.5 pointer-events-none"
            aria-hidden="true"
          >
            schedule
          </span>
          <input
            type="time"
            aria-label={`${label} time`}
            value={timeStr}
            required={required}
            onChange={(e) => onChange(formatRailwayDateTime(dateIso, e.target.value))}
            className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest pl-8 pr-2 py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
          />
        </label>
        <label className="relative flex items-center">
          <span
            className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-2.5 pointer-events-none"
            aria-hidden="true"
          >
            calendar_today
          </span>
          <input
            type="date"
            aria-label={`${label} date`}
            value={dateIso}
            required={required}
            onChange={(e) => onChange(formatRailwayDateTime(e.target.value, timeStr))}
            className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest pl-8 pr-2 py-gutter-sm font-mono text-mono-sm text-light-on-surface tabular-nums focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
}

function getLegErrors(form: ParsedTicket): Record<number, string> {
  const errors: Record<number, string> = {};
  if (
    form.fromStation.trim() &&
    form.toStation.trim() &&
    form.fromStation.trim().toUpperCase() === form.toStation.trim().toUpperCase()
  ) {
    errors[0] = 'From Station and To Station cannot be the same.';
  }

  const leg1Dep = parseRailwayDateTime(form.departureTime);
  const leg1Arr = parseRailwayDateTime(form.arrivalTime);
  if (!errors[0] && !isAfter(leg1Arr, leg1Dep)) {
    errors[0] = 'Arrival time must be after departure time.';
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

    if (
      (leg.fromStation ?? '').trim() &&
      (leg.toStation ?? '').trim() &&
      (leg.fromStation ?? '').trim().toUpperCase() === (leg.toStation ?? '').trim().toUpperCase()
    ) {
      errors[legIdx] = `Train ${legNum} origin and destination cannot be the same.`;
      continue;
    }

    const dupIdx = allLegs.slice(0, legIdx).findIndex((prev) => isSameTicket(prev, leg));
    if (dupIdx !== -1) {
      errors[legIdx] = `This ticket is already added in Train ${dupIdx + 1}.`;
      continue;
    }

    const dep = parseRailwayDateTime(leg.departureTime ?? '');
    if (!isAfter(dep, prevArr)) {
      errors[legIdx] = `Train ${legNum} departure must be after Train ${legNum - 1} arrival.`;
      continue;
    }
    const arr = parseRailwayDateTime(leg.arrivalTime ?? '');
    if (!isAfter(arr, dep)) {
      errors[legIdx] = `Train ${legNum} arrival must be after its departure.`;
    }
    if (arr) prevArr = arr;
  }

  return errors;
}

export default function ParsedTicketReviewPage() {
  const router = useRouter();
  const { draftTicket, saveDraftTicket } = useRailStore();
  const [form, setForm] = useState<ParsedTicket | null>(draftTicket);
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
    const dep1 = splitRailwayDateTime(form.departureTime);
    const arr1 = splitRailwayDateTime(form.arrivalTime);
    if (!dep1.dateIso || !dep1.timeStr || !arr1.dateIso || !arr1.timeStr) {
      setErrorMsg('Please select both time and date for Train 1 departure and arrival.');
      return;
    }
    for (let i = 0; i < connectingLegs.length; i++) {
      const leg = connectingLegs[i];
      const legNum = i + 2;
      if (!(leg.trainNo ?? '').trim() || !(leg.fromStation ?? '').trim() || !(leg.toStation ?? '').trim()) {
        setErrorMsg(`Train ${legNum} number, origin, and destination are required.`);
        return;
      }
      const d = splitRailwayDateTime(leg.departureTime ?? '');
      const a = splitRailwayDateTime(leg.arrivalTime ?? '');
      if (!d.dateIso || !d.timeStr || !a.dateIso || !a.timeStr) {
        setErrorMsg(`Please select both time and date for Train ${legNum} departure and arrival.`);
        return;
      }
    }
    if (firstLegError) {
      setErrorMsg(firstLegError);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await saveDraftTicket(form);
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
      <AppHeader
        title="Review Journey"
        backHref={APP_ROUTES.SCAN}
        rightSlot={
          <span
            role="status"
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-emerald-container text-light-on-emerald-container font-label text-label-sm shrink-0"
          >
            <span>{form.autoExtracted ? 'Scanned' : 'Manual'}</span>
          </span>
        }
      />

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        <form onSubmit={handleSave} className="flex flex-col gap-gutter-lg">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface">Train 1</h2>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {formatSourceLabel(form.sourceType)}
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

              <RailwayDateTimeField
                label="Departure"
                value={form.departureTime}
                onChange={(val) => updateField('departureTime', val)}
                required
              />

              <label className="flex flex-col gap-gutter-xs col-span-2 sm:col-span-1">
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

              <RailwayDateTimeField
                label="Arrival"
                value={form.arrivalTime}
                onChange={(val) => updateField('arrivalTime', val)}
                required
              />
            </div>
          </section>

          {connectingLegs.map((leg, idx) => (
            <section
              key={idx}
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
            >
              <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h2 className="font-title text-title-md text-light-on-surface">
                  Connecting Train {idx + 2}
                </h2>
                <button
                  type="button"
                  onClick={() => removeConnectingLeg(idx)}
                  className="font-label text-label-sm text-light-error hover:underline"
                >
                  Remove
                </button>
              </header>

              <label className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-primary font-label text-label-md hover:bg-light-primary-container/25 cursor-pointer transition-colors">
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  upload_file
                </span>
                <span>
                  {scanningLegIdx === idx
                    ? `Reading Train ${idx + 2}…`
                    : `Upload Train ${idx + 2} Ticket`}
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

                <RailwayDateTimeField
                  label="Departure"
                  value={leg.departureTime ?? ''}
                  onChange={(val) => updateConnectingLegField(idx, 'departureTime', val)}
                  required
                />

                <label className="flex flex-col gap-gutter-xs col-span-2 sm:col-span-1">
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

                <RailwayDateTimeField
                  label="Arrival"
                  value={leg.arrivalTime ?? ''}
                  onChange={(val) => updateConnectingLegField(idx, 'arrivalTime', val)}
                  required
                />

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
              className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-gutter-lg py-gutter-md flex items-center justify-center gap-gutter-sm text-light-primary font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add
              </span>
              <span>Add Connecting Train</span>
            </button>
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
              <span>{saving ? 'Saving…' : 'Save Journey'}</span>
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
