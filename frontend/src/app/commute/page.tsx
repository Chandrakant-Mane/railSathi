'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { APP_ROUTES } from '@/constant/appConstants';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppHeader } from '@/components/nav/AppHeader';
import { BottomTabBar } from '@/components/nav/BottomTabBar';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';
import { useAuthStore } from '@/services/hooks/useAuthStore';

const CommuteTrainSchema = z.object({
  commuteId: z.string(),
  trainNumber: z.string(),
  trainName: z.string(),
  fromStation: z.string(),
  toStation: z.string(),
  departureTime: z.string(),
  notifyStopsBefore: z.array(z.number()),
  createdAtIst: z.string(),
  userEmail: z.string().nullable().optional(),
});
type CommuteTrain = z.infer<typeof CommuteTrainSchema>;

const LiveCheckSchema = z.object({
  commuteId: z.string(),
  emailAlertSent: z.boolean().optional(),
});

function formatStopsLabel(stops: number[]): string {
  const sorted = [...stops].sort((a, b) => b - a);
  if (sorted.length === 0) return 'Not set';
  if (sorted.length === 1) {
    return sorted[0] === 1 ? '1 station before' : `${sorted[0]} stations before`;
  }
  return `${sorted.join(' & ')} stations before`;
}

export default function DailyCommutePage() {
  const { hydrated, user } = useAuthStore();
  const [trains, setTrains] = useState<CommuteTrain[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [trainNumber, setTrainNumber] = useState('');
  const [trainName, setTrainName] = useState('');
  const [fromStation, setFromStation] = useState('');
  const [toStation, setToStation] = useState('');
  const [departureTime, setDepartureTime] = useState('');
  const [notify2Stops, setNotify2Stops] = useState(true);
  const [notify1Stop, setNotify1Stop] = useState(true);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setTrainNumber('');
    setTrainName('');
    setFromStation('');
    setToStation('');
    setDepartureTime('');
    setNotify2Stops(true);
    setNotify1Stop(true);
  }, []);

  const triggerQuietEmailCheck = useCallback(async (commuteId: string) => {
    try {
      await ApiHttpClient.request(
        ApiEndpoints.COMMUTE_TRAIN_LIVE(commuteId),
        LiveCheckSchema,
        { timeoutMs: 15000 },
      );
    } catch {
      // Quiet background check for email reminders; keep the saved-trains UI clean.
    }
  }, []);

  const loadTrains = useCallback(async () => {
    if (!ApiHttpClient.isBackendConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await ApiHttpClient.request(
        ApiEndpoints.COMMUTE_TRAINS(),
        z.array(CommuteTrainSchema),
      );
      setTrains(list);
      if (list.length === 0) setShowForm(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load commute trains');
    } finally {
      setLoading(false);
    }
  }, []);

  // Wait until auth store finishes hydrating so the Cognito JWT is attached on refresh.
  useEffect(() => {
    if (!hydrated || !user) return;
    void loadTrains();
  }, [hydrated, user, loadTrains]);

  // Quietly check live train positions every 30s so email reminders fire on time.
  useEffect(() => {
    if (!hydrated || !user || trains.length === 0) return;
    trains.forEach((t) => {
      void triggerQuietEmailCheck(t.commuteId);
    });
    const timer = setInterval(() => {
      trains.forEach((t) => {
        void triggerQuietEmailCheck(t.commuteId);
      });
    }, 30000);
    return () => clearInterval(timer);
  }, [hydrated, user, trains, triggerQuietEmailCheck]);

  const handleOpenAdd = () => {
    if (showForm && !editingId) {
      setShowForm(false);
      return;
    }
    resetForm();
    setShowForm(true);
  };

  const handleStartEdit = (train: CommuteTrain) => {
    setErrorMsg(null);
    setEditingId(train.commuteId);
    setTrainNumber(train.trainNumber);
    setTrainName(train.trainName);
    setFromStation(train.fromStation);
    setToStation(train.toStation);
    setDepartureTime(train.departureTime);
    setNotify2Stops(train.notifyStopsBefore.includes(2));
    setNotify1Stop(train.notifyStopsBefore.includes(1));
    setShowForm(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    const stops: number[] = [];
    if (notify2Stops) stops.push(2);
    if (notify1Stop) stops.push(1);
    if (stops.length === 0) stops.push(2, 1);

    const payload = {
      trainNumber,
      trainName: trainName.trim() || undefined,
      fromStation,
      toStation,
      departureTime,
      notifyStopsBefore: stops,
    };

    try {
      if (editingId) {
        const updated = await ApiHttpClient.request(
          ApiEndpoints.COMMUTE_TRAIN_BY_ID(editingId),
          CommuteTrainSchema,
          { method: 'PUT', body: payload },
        );
        setTrains((prev) => prev.map((t) => (t.commuteId === editingId ? updated : t)));
      } else {
        const created = await ApiHttpClient.request(
          ApiEndpoints.COMMUTE_TRAINS(),
          CommuteTrainSchema,
          { method: 'POST', body: payload },
        );
        setTrains((prev) => [created, ...prev]);
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save train');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (commuteId: string) => {
    setErrorMsg(null);
    try {
      await ApiHttpClient.request(
        ApiEndpoints.COMMUTE_TRAIN_BY_ID(commuteId),
        z.unknown(),
        { method: 'DELETE' },
      );
      setTrains((prev) => prev.filter((t) => t.commuteId !== commuteId));
      if (editingId === commuteId) {
        resetForm();
        setShowForm(false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove train');
    }
  };

  return (
    <>
      <AppHeader title="Daily Commute" backHref={APP_ROUTES.PASSES} />

      <AuthGuard>
        <main className="flex-1 px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="flex flex-col">
              <h2 className="font-title text-title-md text-light-on-surface">
                Saved Trains
              </h2>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {trains.length} {trains.length === 1 ? 'train' : 'trains'} saved
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-gutter-lg py-gutter-sm rounded-lg bg-light-primary text-light-on-primary font-label text-label-md shrink-0 hover:opacity-95"
            >
              {showForm && !editingId ? 'Close' : 'Add Train'}
            </button>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-lg bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container"
            >
              {errorMsg}
            </p>
          )}

          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h3 className="font-title text-title-md text-light-on-surface">
                  {editingId ? 'Edit Train Details' : 'Add Daily Commute Train'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowForm(false);
                  }}
                  className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Train Number
                  </span>
                  <input
                    type="text"
                    value={trainNumber}
                    onChange={(e) => setTrainNumber(e.target.value)}
                    placeholder="e.g. 12627"
                    required
                    className="w-full rounded-lg border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Train Name (Optional)
                  </span>
                  <input
                    type="text"
                    value={trainName}
                    onChange={(e) => setTrainName(e.target.value)}
                    placeholder="e.g. Karnataka Express"
                    className="w-full rounded-lg border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    From Station
                  </span>
                  <input
                    type="text"
                    value={fromStation}
                    onChange={(e) => setFromStation(e.target.value)}
                    placeholder="e.g. Bina Jn (BINA)"
                    required
                    className="w-full rounded-lg border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    To Station
                  </span>
                  <input
                    type="text"
                    value={toStation}
                    onChange={(e) => setToStation(e.target.value)}
                    placeholder="e.g. New Delhi (NDLS)"
                    required
                    className="w-full rounded-lg border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs sm:col-span-2">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Departure Time
                  </span>
                  <input
                    type="time"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    required
                    className="w-full rounded-lg border border-light-outline-variant bg-light-background px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Email Reminder Before Boarding
                </span>
                <div className="flex flex-wrap gap-gutter-sm">
                  <button
                    type="button"
                    aria-pressed={notify2Stops}
                    onClick={() => setNotify2Stops((p) => !p)}
                    className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors ${
                      notify2Stops
                        ? 'bg-light-primary text-light-on-primary'
                        : 'border border-light-outline-variant bg-light-background text-light-on-surface-variant'
                    }`}
                  >
                    2 stations before
                  </button>
                  <button
                    type="button"
                    aria-pressed={notify1Stop}
                    onClick={() => setNotify1Stop((p) => !p)}
                    className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors ${
                      notify1Stop
                        ? 'bg-light-primary text-light-on-primary'
                        : 'border border-light-outline-variant bg-light-background text-light-on-surface-variant'
                    }`}
                  >
                    1 station before
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg py-gutter-md px-gutter-lg bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Train'}
              </button>
            </form>
          )}

          {loading ? (
            <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              Loading saved trains...
            </div>
          ) : trains.length === 0 ? (
            <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              No daily commute trains saved yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {trains.map((train) => (
                <article
                  key={train.commuteId}
                  className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
                >
                  <header className="flex items-start justify-between gap-gutter-md">
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="font-mono text-label-sm text-light-primary tracking-wide">
                        TRAIN {train.trainNumber}
                      </span>
                      <h3 className="font-headline text-title-md text-light-on-surface leading-snug">
                        {train.trainName}
                      </h3>
                    </div>
                    <span className="rounded-md bg-light-surface-container-low px-gutter-sm py-1 font-mono text-label-sm text-light-on-surface shrink-0">
                      Dep {train.departureTime}
                    </span>
                  </header>

                  <dl className="grid grid-cols-2 gap-gutter-md rounded-xl bg-light-surface-container-low p-gutter-md">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <dt className="font-label text-label-sm text-light-on-surface-variant">
                        From Station
                      </dt>
                      <dd className="font-body text-body-md text-light-on-surface font-medium break-words">
                        {train.fromStation}
                      </dd>
                    </div>

                    <div className="flex flex-col gap-0.5 min-w-0">
                      <dt className="font-label text-label-sm text-light-on-surface-variant">
                        To Station
                      </dt>
                      <dd className="font-body text-body-md text-light-on-surface font-medium break-words">
                        {train.toStation}
                      </dd>
                    </div>

                    <div className="flex flex-col gap-0.5 col-span-2 pt-gutter-xs border-t border-light-outline-variant/60">
                      <dt className="font-label text-label-sm text-light-on-surface-variant">
                        Email Reminder
                      </dt>
                      <dd className="font-body text-body-sm text-light-on-surface break-words">
                        {formatStopsLabel(train.notifyStopsBefore)}
                        {train.userEmail ? ` — ${train.userEmail}` : ''}
                      </dd>
                    </div>
                  </dl>

                  <footer className="flex items-center justify-end gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(train)}
                      className="px-gutter-md py-gutter-xs rounded-lg border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(train.commuteId)}
                      className="px-gutter-md py-gutter-xs rounded-lg border border-light-outline-variant font-label text-label-md text-light-error hover:bg-light-error-container/30"
                    >
                      Remove
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </main>
      </AuthGuard>

      <BottomTabBar activeTab="availability" />
    </>
  );
}
