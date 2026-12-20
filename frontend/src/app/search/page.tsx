'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { APP_ROUTES } from '@/constant/appConstants';
import { ApiEndpoints } from '@/http/ApiEndpoints';

type TrainCategory = 'EXPRESS' | 'LOCAL';

interface StationSuggestion {
  code: string;
  name: string;
  city?: string | null;
  isSuburban?: boolean;
}

interface TrainResult {
  trainNo: string;
  trainName: string;
  category: TrainCategory;
  trainType: string;
  speedBadge: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  toName: string;
  departureTime: string;
  arrivalTime: string;
  durationLabel: string;
  runningDays: string[];
  runsDaily: boolean;
  platform: string;
  liveStatus: string;
  delayMinutes: number;
  statusMessage: string;
  dataSource: 'RAILRADAR' | 'CACHE';
}

function toAmPm(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

function hhmmToMinutes(raw: string): number | null {
  if (!raw || !raw.includes(':')) return null;
  const match = /(\d{1,2}):(\d{2})/.exec(raw);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const SEARCH_STATE_KEY = 'railsathi_train_search_state';

function SearchTrainContent() {
  const searchParams = useSearchParams();
  const autoSearchRanRef = useRef(false);

  const [category, setCategory] = useState<TrainCategory>('EXPRESS');
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [fromCode, setFromCode] = useState('');
  const [toCode, setToCode] = useState('');
  const [cutoffTime, setCutoffTime] = useState<string>('');
  const [hydrated, setHydrated] = useState(false);

  const [fromSuggestions, setFromSuggestions] = useState<StationSuggestion[]>([]);
  const [toSuggestions, setToSuggestions] = useState<StationSuggestion[]>([]);

  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<TrainResult[]>([]);
  const [routeMeta, setRouteMeta] = useState<{
    fromName: string;
    toName: string;
    fromCode: string;
    toCode: string;
  } | null>(null);

  const runTrainSearch = useCallback(
    async (srcRaw: string, dstRaw: string, cat: TrainCategory) => {
      setErrorMsg(null);
      const src = srcRaw.trim();
      const dst = dstRaw.trim();
      if (!src || !dst) {
        setErrorMsg('Please enter both Source and Destination stations.');
        return;
      }
      if (src.toUpperCase() === dst.toUpperCase()) {
        setErrorMsg('Source and destination stations cannot be the same.');
        return;
      }
      setSearching(true);
      try {
        const res = await fetch(ApiEndpoints.SEARCH_TRAINS(src, dst, cat), {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data?.message || 'Unable to fetch trains.');
          setResults([]);
          return;
        }
        setResults(data.trains ?? []);
        setRouteMeta({
          fromCode: data.fromCode,
          fromName: data.fromName,
          toCode: data.toCode,
          toName: data.toName,
        });
      } catch {
        setErrorMsg('Network error contacting Train Search service.');
      } finally {
        setSearching(false);
      }
    },
    [],
  );

  // Auto-fill and auto-search when redirected from Missed Connection notification
  useEffect(() => {
    const qpFrom = (searchParams.get('from') ?? '').trim();
    const qpTo = (searchParams.get('to') ?? '').trim();
    const qpFromLabel = (searchParams.get('fromLabel') ?? '').trim();
    const qpToLabel = (searchParams.get('toLabel') ?? '').trim();
    const qpCat = searchParams.get('category') === 'LOCAL' ? 'LOCAL' : 'EXPRESS';
    const qpAfter = (searchParams.get('after') ?? '').trim();
    const qpAuto = searchParams.get('auto') === '1';

    if (qpFrom && qpTo && !autoSearchRanRef.current) {
      autoSearchRanRef.current = true;
      setCategory(qpCat);
      setFromCode(qpFrom);
      setToCode(qpTo);
      setFromQuery(qpFromLabel || qpFrom);
      setToQuery(qpToLabel || qpTo);
      if (qpAfter) setCutoffTime(qpAfter);
      setHydrated(true);
      if (qpAuto) {
        void runTrainSearch(qpFrom, qpTo, qpCat);
      }
    }
  }, [searchParams, runTrainSearch]);

  // Restore last search state when returning from View Status (/search/[trainNo])
  useEffect(() => {
    if (autoSearchRanRef.current || (searchParams.get('from') && searchParams.get('to'))) {
      return;
    }
    try {
      const raw = window.sessionStorage.getItem(SEARCH_STATE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.category === 'EXPRESS' || saved.category === 'LOCAL') {
          setCategory(saved.category);
        }
        if (typeof saved.fromQuery === 'string') setFromQuery(saved.fromQuery);
        if (typeof saved.toQuery === 'string') setToQuery(saved.toQuery);
        if (typeof saved.fromCode === 'string') setFromCode(saved.fromCode);
        if (typeof saved.toCode === 'string') setToCode(saved.toCode);
        if (typeof saved.cutoffTime === 'string') setCutoffTime(saved.cutoffTime);
        if (Array.isArray(saved.results)) setResults(saved.results);
        if (saved.routeMeta) setRouteMeta(saved.routeMeta);
      }
    } catch {
      // Ignore corrupt sessionStorage
    } finally {
      setHydrated(true);
    }
  }, [searchParams]);

  // Clear saved search state on full browser refresh (beforeunload does not fire on SPA navigation)
  useEffect(() => {
    const handleBeforeUnload = () => {
      try {
        window.sessionStorage.removeItem(SEARCH_STATE_KEY);
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Persist search state so checking a train's live status and coming back doesn't clear results
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.sessionStorage.setItem(
        SEARCH_STATE_KEY,
        JSON.stringify({
          category,
          fromQuery,
          toQuery,
          fromCode,
          toCode,
          cutoffTime,
          results,
          routeMeta,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [hydrated, category, fromQuery, toQuery, fromCode, toCode, cutoffTime, results, routeMeta]);

  useEffect(() => {
    const q = fromQuery.trim();
    if (q.length < 2 || fromCode) {
      setFromSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(ApiEndpoints.SEARCH_STATIONS(q, category));
        if (res.ok) setFromSuggestions(await res.json());
      } catch {
        setFromSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [fromQuery, fromCode, category]);

  useEffect(() => {
    const q = toQuery.trim();
    if (q.length < 2 || toCode) {
      setToSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(ApiEndpoints.SEARCH_STATIONS(q, category));
        if (res.ok) setToSuggestions(await res.json());
      } catch {
        setToSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [toQuery, toCode, category]);

  const handleSwap = () => {
    setFromQuery(toQuery);
    setToQuery(fromQuery);
    setFromCode(toCode);
    setToCode(fromCode);
    setFromSuggestions([]);
    setToSuggestions([]);
  };

  const handleFindTrains = async (e: React.FormEvent) => {
    e.preventDefault();
    const src = (fromCode || fromQuery).trim();
    const dst = (toCode || toQuery).trim();
    await runTrainSearch(src, dst, category);
  };

  return (
    <>
      <div
        onClickCapture={(e) => {
          const anchor = (e.target as HTMLElement | null)?.closest('a[aria-label="Go back"]');
          if (anchor) {
            try {
              window.sessionStorage.removeItem(SEARCH_STATE_KEY);
            } catch {
              // ignore
            }
          }
        }}
      >
        <AppHeader title="Search Train" backHref={APP_ROUTES.HOME} />
      </div>

      <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
        {/* Category Switcher */}
        <div className="grid grid-cols-2 gap-gutter-sm p-1 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
          {(['EXPRESS', 'LOCAL'] as const).map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setResults([]);
                  setRouteMeta(null);
                  setErrorMsg(null);
                }}
                className={`py-2.5 rounded-lg font-label text-label-md transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {cat === 'EXPRESS' ? 'Express' : 'Local'}
              </button>
            );
          })}
        </div>

        {/* Search Card */}
        <form
          onSubmit={handleFindTrains}
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="relative flex flex-col gap-gutter-sm">
            {/* Source */}
            <div className="relative">
              <label className="block font-label text-label-sm text-light-on-surface-variant mb-1">
                From Station
              </label>
              <input
                type="text"
                value={fromQuery}
                onChange={(e) => {
                  setFromQuery(e.target.value);
                  setFromCode('');
                }}
                placeholder={
                  category === 'EXPRESS'
                    ? 'e.g. Pune Junction (PUNE)'
                    : 'e.g. Belapur CBD (BEPR)'
                }
                className="w-full px-3 py-2.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              />
              {fromSuggestions.length > 0 && (
                <ul className="absolute z-20 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-md">
                  {fromSuggestions.map((s) => (
                    <li key={s.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setFromQuery(`${s.name} (${s.code})`);
                          setFromCode(s.code);
                          setFromSuggestions([]);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-light-surface-container-low flex items-center justify-between gap-2"
                      >
                        <span className="font-body text-body-sm text-light-on-surface truncate">
                          {s.name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-primary shrink-0">
                          {s.code}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Swap Button */}
            <div className="flex justify-end -my-2 z-10 pr-2">
              <button
                type="button"
                onClick={handleSwap}
                aria-label="Swap source and destination"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary-container text-light-on-primary-container border border-light-outline-variant shadow-sm hover:opacity-90"
              >
                <span className="material-symbols-outlined text-title-md">swap_vert</span>
              </button>
            </div>

            {/* Destination */}
            <div className="relative">
              <label className="block font-label text-label-sm text-light-on-surface-variant mb-1">
                To Station
              </label>
              <input
                type="text"
                value={toQuery}
                onChange={(e) => {
                  setToQuery(e.target.value);
                  setToCode('');
                }}
                placeholder={
                  category === 'EXPRESS'
                    ? 'e.g. Dadar Central (DR)'
                    : 'e.g. Nerul (NEU)'
                }
                className="w-full px-3 py-2.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              />
              {toSuggestions.length > 0 && (
                <ul className="absolute z-20 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-md">
                  {toSuggestions.map((s) => (
                    <li key={s.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setToQuery(`${s.name} (${s.code})`);
                          setToCode(s.code);
                          setToSuggestions([]);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-light-surface-container-low flex items-center justify-between gap-2"
                      >
                        <span className="font-body text-body-sm text-light-on-surface truncate">
                          {s.name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-primary shrink-0">
                          {s.code}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {errorMsg && (
            <p className="font-body text-body-sm text-light-error" role="alert">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={searching}
            className="w-full py-3 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-50"
          >
            {searching ? 'Searching Trains…' : 'Find Trains'}
          </button>
        </form>

        {/* Results */}
        {routeMeta && (
          <section className="flex flex-col gap-gutter-md" aria-label="Train search results">
            <div className="flex items-center justify-between gap-gutter-sm px-1">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <h2 className="font-headline text-title-md text-light-on-surface tracking-tight">
                  {routeMeta.fromCode}
                </h2>
                <span className="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">
                  arrow_forward
                </span>
                <h2 className="font-headline text-title-md text-light-on-surface tracking-tight">
                  {routeMeta.toCode}
                </h2>
                <span className="ml-1 px-2 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {results.length} {results.length === 1 ? 'train' : 'trains'}
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs flex-wrap shrink-0">
                {cutoffTime && (
                  <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm">
                    Catchable from {toAmPm(cutoffTime)}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-light-primary-container/50 text-light-primary font-label text-label-sm">
                  {category === 'EXPRESS' ? 'Express' : 'Local'}
                </span>
              </div>
            </div>

            {results.length === 0 ? (
              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
                <span className="material-symbols-outlined text-headline-md text-light-outline" aria-hidden="true">
                  search_off
                </span>
                <p className="font-title text-title-sm text-light-on-surface">
                  No {category.toLowerCase()} trains found
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Try another station pair or switch between Express and Local.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {results.map((tr) => {
                const isDelayed = tr.delayMinutes > 0;
                const isNotRunning = tr.liveStatus === 'NOT-RUNNING';
                const now = new Date();
                const cutoffMinutes =
                  hhmmToMinutes(cutoffTime) ?? now.getHours() * 60 + now.getMinutes();
                const baseDepMinutes = hhmmToMinutes(tr.departureTime);
                const effectiveDepMinutes =
                  baseDepMinutes !== null
                    ? baseDepMinutes + (tr.delayMinutes > 0 ? tr.delayMinutes : 0)
                    : null;
                const isPastDeparture =
                  !isNotRunning &&
                  effectiveDepMinutes !== null &&
                  effectiveDepMinutes < cutoffMinutes;
                const isUnavailable = isNotRunning || isPastDeparture;

                const statusTone = isUnavailable
                  ? 'bg-light-surface-container-low text-light-on-surface-variant'
                  : isDelayed
                    ? 'bg-light-error-container/60 text-light-error'
                    : tr.liveStatus === 'RUNNING' || tr.liveStatus === 'DEPARTED'
                      ? 'bg-light-emerald-container text-light-on-emerald-container'
                      : 'bg-light-primary-container/40 text-light-primary';

                const displayStatus = isPastDeparture ? 'Departed' : tr.statusMessage;

                const badgeLabel =
                  tr.speedBadge === 'S'
                    ? 'Slow'
                    : tr.speedBadge === 'F'
                      ? 'Fast'
                      : tr.speedBadge === 'PRM'
                        ? 'Premium'
                        : tr.speedBadge === 'VB'
                          ? 'Vande Bharat'
                          : tr.speedBadge;

                return (
                  <article
                    key={tr.trainNo}
                    className={`rounded-2xl border shadow-sm overflow-hidden flex flex-col transition-colors ${
                      isUnavailable
                        ? 'bg-light-surface-container-low/60 border-light-outline-variant/60 opacity-70'
                        : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary/60'
                    }`}
                  >
                    <div className="p-gutter-lg flex flex-col gap-gutter-md">
                      {/* Header: Number + Badge + Name | Running Days */}
                      <header className="flex items-start justify-between gap-gutter-sm">
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md font-mono text-[12px] font-semibold tabular-nums ${
                                isUnavailable
                                  ? 'bg-light-outline-variant/60 text-light-on-surface-variant'
                                  : 'bg-light-primary text-light-on-primary'
                              }`}
                            >
                              {tr.trainNo}
                            </span>
                            {badgeLabel && (
                              <span className="px-2 py-0.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant font-label text-[11px] font-medium">
                                {badgeLabel}
                              </span>
                            )}
                          </div>
                          <h3
                            className={`font-headline text-title-md leading-snug break-words ${
                              isUnavailable ? 'text-light-on-surface-variant' : 'text-light-on-surface'
                            }`}
                          >
                            {tr.trainName}
                          </h3>
                        </div>

                        <div className="shrink-0 text-right pt-0.5">
                          {tr.runsDaily ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary-container/40 text-light-primary font-label text-[11px] font-medium">
                              Daily
                            </span>
                          ) : (
                            <div className="flex items-center gap-0.5" aria-label="Running days">
                              {WEEKDAYS.map((d, idx) => {
                                const active = tr.runningDays.includes(d);
                                return (
                                  <span
                                    key={d}
                                    className={`w-4 h-4 rounded-full inline-flex items-center justify-center font-mono text-[10px] ${
                                      active
                                        ? 'bg-light-primary text-light-on-primary font-semibold'
                                        : 'bg-light-surface-container-low text-light-outline'
                                    }`}
                                  >
                                    {WEEKDAY_LETTERS[idx]}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </header>

                      {/* Route & Time Strip */}
                      <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
                        <div className="flex flex-col min-w-0">
                          <span className="font-mono text-mono-md font-semibold text-light-on-surface tabular-nums whitespace-nowrap">
                            {toAmPm(tr.departureTime)}
                          </span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
                            {tr.fromCode}
                          </span>
                        </div>

                        <div className="flex-1 flex flex-col items-center gap-1 px-2 min-w-[70px]">
                          <span className="font-label text-[11px] text-light-on-surface-variant whitespace-nowrap tabular-nums">
                            {tr.durationLabel}
                          </span>
                          <span className="w-full border-t border-light-outline-variant" aria-hidden="true" />
                        </div>

                        <div className="flex flex-col items-end min-w-0">
                          <span className="font-mono text-mono-md font-semibold text-light-on-surface tabular-nums whitespace-nowrap">
                            {toAmPm(tr.arrivalTime)}
                          </span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
                            {tr.toCode}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Footer: Status Pill + Platform | View Status Button */}
                    <footer className="px-gutter-lg py-gutter-sm bg-light-surface-container-low/50 border-t border-light-outline-variant/70 flex items-center justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-xs flex-wrap min-w-0">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-[11px] font-medium ${statusTone}`}
                        >
                          {displayStatus}
                        </span>
                        {tr.platform && (
                          <span className="px-2 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-mono text-[11px] text-light-on-surface-variant shrink-0">
                            PF {tr.platform}
                          </span>
                        )}
                      </div>

                      <Link
                        href={`${APP_ROUTES.SEARCH_TRAIN_DETAIL(tr.trainNo)}?name=${encodeURIComponent(
                          tr.trainName,
                        )}&from=${encodeURIComponent(`${tr.fromName} (${tr.fromCode})`)}&to=${encodeURIComponent(
                          `${tr.toName} (${tr.toCode})`,
                        )}`}
                        className="inline-flex items-center gap-1 px-gutter-md py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-primary hover:bg-light-primary-container/30 transition-colors shrink-0 whitespace-nowrap"
                      >
                        <span>View Status</span>
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          chevron_right
                        </span>
                      </Link>
                    </footer>
                  </article>
                );
              })}
              </div>
            )}
          </section>
        )}
      </main>

      <BottomTabBar />
    </>
  );
}

export default function SearchTrainPage() {
  return (
    <Suspense fallback={null}>
      <SearchTrainContent />
    </Suspense>
  );
}
