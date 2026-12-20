'use client';

import { useEffect, useState } from 'react';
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

interface StationBoardItem {
  trainNo: string;
  trainName: string;
  speedBadge: string;
  platform: string;
  scheduledTime: string;
  destinationName: string;
  originName: string;
  delayMinutes: number;
  statusLabel: string;
}

interface IntermediateStop {
  sequence: number;
  code: string;
  name: string;
  arrivalTime: string;
  departureTime: string;
  platform: string;
  distanceKm: number;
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

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function SearchTrainPage() {
  const [category, setCategory] = useState<TrainCategory>('EXPRESS');
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [fromCode, setFromCode] = useState('');
  const [toCode, setToCode] = useState('');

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

  // Local Station-Indicator state
  const [boardStation, setBoardStation] = useState('');
  const [boardSuggestions, setBoardSuggestions] = useState<StationSuggestion[]>([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardData, setBoardData] = useState<{
    stationCode: string;
    stationName: string;
    trains: StationBoardItem[];
  } | null>(null);

  // Intermediate stops expansion
  const [expandedTrainNo, setExpandedTrainNo] = useState<string | null>(null);
  const [stopsMap, setStopsMap] = useState<Record<string, IntermediateStop[]>>({});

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

  useEffect(() => {
    const q = boardStation.trim();
    if (q.length < 2) {
      setBoardSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(ApiEndpoints.SEARCH_STATIONS(q, 'LOCAL'));
        if (res.ok) setBoardSuggestions(await res.json());
      } catch {
        setBoardSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [boardStation]);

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
    setErrorMsg(null);
    const src = (fromCode || fromQuery).trim();
    const dst = (toCode || toQuery).trim();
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
      const res = await fetch(ApiEndpoints.SEARCH_TRAINS(src, dst, category), {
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
  };

  const loadStationBoard = async (stationCodeOrName: string) => {
    setBoardLoading(true);
    try {
      const res = await fetch(ApiEndpoints.SEARCH_STATION_BOARD(stationCodeOrName, 'LOCAL'), {
        cache: 'no-store',
      });
      if (res.ok) {
        setBoardData(await res.json());
      }
    } finally {
      setBoardLoading(false);
    }
  };

  const toggleStops = async (trainNo: string) => {
    if (expandedTrainNo === trainNo) {
      setExpandedTrainNo(null);
      return;
    }
    setExpandedTrainNo(trainNo);
    if (!stopsMap[trainNo]) {
      try {
        const res = await fetch(ApiEndpoints.SEARCH_TRAIN_STOPS(trainNo));
        if (res.ok) {
          const data = await res.json();
          setStopsMap((prev) => ({ ...prev, [trainNo]: data.stops ?? [] }));
        }
      } catch {
        // Ignore transient error
      }
    }
  };

  return (
    <>
      <AppHeader title="Search Train" backHref={APP_ROUTES.HOME} />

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
                  setErrorMsg(null);
                }}
                className={`py-2.5 rounded-lg font-label text-label-md transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {cat === 'EXPRESS' ? 'Express Trains' : 'Mumbai Locals'}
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
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">
                {routeMeta.fromCode} → {routeMeta.toCode} ({results.length})
              </h2>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {category === 'EXPRESS' ? 'Express' : 'Mumbai Local'}
              </span>
            </div>

            {results.length === 0 ? (
              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
                No {category.toLowerCase()} trains found on this route today.
              </div>
            ) : (
              results.map((tr) => {
                const isDelayed = tr.delayMinutes > 0;
                const isNotRunning = tr.liveStatus === 'NOT-RUNNING';
                const isExpanded = expandedTrainNo === tr.trainNo;
                const stops = stopsMap[tr.trainNo] ?? [];

                return (
                  <article
                    key={tr.trainNo}
                    className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-mono-sm font-semibold ${
                            isNotRunning
                              ? 'bg-light-surface-container-low text-light-on-surface-variant'
                              : 'bg-light-primary text-light-on-primary'
                          }`}
                        >
                          {tr.trainNo}
                        </span>
                        {tr.speedBadge && (
                          <span className="px-2 py-0.5 rounded bg-light-amber-container text-light-on-amber-container font-label text-label-sm">
                            {tr.speedBadge}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                        {toAmPm(tr.departureTime)} — {tr.durationLabel} — {toAmPm(tr.arrivalTime)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-title text-title-md text-light-on-surface">
                        {tr.trainName}
                      </h3>
                      {tr.runsDaily ? (
                        <span className="font-label text-label-sm text-light-primary shrink-0">
                          Runs Daily
                        </span>
                      ) : (
                        <div className="flex items-center gap-1 font-mono text-mono-sm shrink-0">
                          {WEEKDAYS.map((d, idx) => {
                            const active = tr.runningDays.includes(d);
                            return (
                              <span
                                key={d}
                                className={
                                  active
                                    ? 'text-light-primary font-semibold underline'
                                    : 'text-light-on-surface-variant/50'
                                }
                              >
                                {WEEKDAY_LETTERS[idx]}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-light-outline-variant">
                      <span
                        className={`font-label text-label-sm ${
                          isDelayed
                            ? 'text-light-error'
                            : isNotRunning
                              ? 'text-light-on-surface-variant'
                              : 'text-light-emerald'
                        }`}
                      >
                        {tr.statusMessage}
                        {tr.platform ? ` • Platform ${tr.platform}` : ''}
                      </span>

                      <button
                        type="button"
                        onClick={() => void toggleStops(tr.trainNo)}
                        className="font-label text-label-sm text-light-primary hover:underline"
                      >
                        {isExpanded ? 'Hide Stops' : 'View Stops'}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-1 pt-2 border-t border-light-outline-variant max-h-44 overflow-y-auto flex flex-col gap-1">
                        {stops.length === 0 ? (
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Loading stops…
                          </span>
                        ) : (
                          stops.map((st) => (
                            <div
                              key={`${tr.trainNo}-${st.sequence}`}
                              className="flex items-center justify-between text-body-sm font-body"
                            >
                              <span className="text-light-on-surface truncate">
                                {st.name} ({st.code})
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                                {toAmPm(st.departureTime || st.arrivalTime)}
                                {st.platform ? ` • PF ${st.platform}` : ''}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* Mumbai Local Station-Indicator */}
        {category === 'LOCAL' && (
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-light-on-surface">
              Station-Indicator (Live Local Board)
            </h2>
            <div className="relative flex gap-2">
              <input
                type="text"
                value={boardStation}
                onChange={(e) => setBoardStation(e.target.value)}
                placeholder="Enter station e.g. Ghatkopar (GC)"
                className="flex-1 px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface"
              />
              <button
                type="button"
                onClick={() => boardStation.trim() && void loadStationBoard(boardStation.trim())}
                disabled={boardLoading}
                className="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary font-label text-label-md"
              >
                {boardLoading ? 'Loading…' : 'Check'}
              </button>
              {boardSuggestions.length > 0 && (
                <ul className="absolute z-20 left-0 right-20 top-11 max-h-40 overflow-y-auto rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-md">
                  {boardSuggestions.map((s) => (
                    <li key={s.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setBoardStation(`${s.name} (${s.code})`);
                          setBoardSuggestions([]);
                          void loadStationBoard(s.code);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-light-surface-container-low flex justify-between"
                      >
                        <span className="font-body text-body-sm">{s.name}</span>
                        <span className="font-mono text-mono-sm text-light-primary">{s.code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {boardData && (
              <div className="flex flex-col divide-y divide-light-outline-variant">
                {boardData.trains.length === 0 ? (
                  <p className="py-3 font-body text-body-sm text-light-on-surface-variant">
                    No live local trains found at {boardData.stationName}.
                  </p>
                ) : (
                  boardData.trains.map((item) => (
                    <div
                      key={`${item.trainNo}-${item.scheduledTime}`}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="px-2 py-1 rounded bg-light-surface-container-low font-mono text-mono-sm text-light-on-surface shrink-0">
                          {item.platform ? `PF ${item.platform}` : 'PF —'}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="font-title text-title-sm text-light-on-surface truncate">
                            {toAmPm(item.scheduledTime)} • {item.destinationName}{' '}
                            {item.speedBadge && (
                              <span className="ml-1 px-1.5 py-0.5 rounded bg-light-amber-container text-light-on-amber-container text-label-sm">
                                {item.speedBadge}
                              </span>
                            )}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {item.trainNo}: From {item.originName}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`font-label text-label-sm shrink-0 ${
                          item.delayMinutes > 0 ? 'text-light-error' : 'text-light-emerald'
                        }`}
                      >
                        {item.statusLabel}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        )}
      </main>

      <BottomTabBar />
    </>
  );
}
