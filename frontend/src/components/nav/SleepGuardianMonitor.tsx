'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { z } from 'zod';
import { APP_ROUTES } from '@/constant/appConstants';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';
import { useAdaptiveGps } from '@/services/hooks/useAdaptiveGps';
import { useRailStore } from '@/services/hooks/useRailStore';
import { useWakeAlarm } from '@/services/hooks/useWakeAlarm';

const TrackingStatusSchema = z.object({
  tripId: z.string(),
  destStation: z.string().optional(),
  wakeLeadMin: z.number(),
  alarmMode: z.enum(['TIME', 'STATION']).optional(),
  wakeStopsBefore: z.number().optional(),
  stopsBeforeDest: z.number().nullable().optional(),
  currentStationName: z.string().nullable().optional(),
  isAwake: z.boolean(),
  triggerAlarm: z.boolean(),
  etaMins: z.number().nullable().optional(),
});

export function SleepGuardianMonitor() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    trips,
    activeTripId,
    sleepSession,
    alarmArmed,
    alarmTripId,
    alarmMode,
    alarmRinging,
    setAlarmTriggerState,
  } = useRailStore();

  const validAlarmTripId =
    alarmTripId && trips.some((t) => t.tripId === alarmTripId) ? alarmTripId : null;
  const tripId = validAlarmTripId ?? activeTripId ?? trips[0]?.tripId ?? sleepSession?.tripId ?? '';

  const gps = useAdaptiveGps(
    alarmArmed && tripId ? tripId : null,
    sleepSession ? [sleepSession.targetLat, sleepSession.targetLon] : null,
    sleepSession?.signalMode ?? 'GPS_STRONG',
  );

  // Global backend polling while alarm is armed across any page
  useEffect(() => {
    if (!ApiHttpClient.isBackendConfigured() || !alarmArmed || !tripId) {
      return;
    }
    let cancelled = false;
    const checkStatus = async () => {
      try {
        const status = await ApiHttpClient.request(
          ApiEndpoints.TRACKING_STATUS(tripId),
          TrackingStatusSchema,
        );
        if (cancelled) return;
        setAlarmTriggerState({
          ...(status.destStation ? { alarmDestStation: status.destStation } : {}),
          ...(status.stopsBeforeDest !== undefined
            ? { alarmStopsLeft: status.stopsBeforeDest }
            : {}),
          ...(status.etaMins !== undefined && status.etaMins !== null
            ? { alarmEtaMin: Math.max(1, Math.round(status.etaMins)) }
            : {}),
          ...(status.triggerAlarm && !status.isAwake ? { alarmRinging: true } : {}),
        });
      } catch {
        // Ignore transient polling errors
      }
    };
    void checkStatus();
    const timer = setInterval(() => void checkStatus(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [alarmArmed, tripId, setAlarmTriggerState]);

  // Global TIME-mode GPS trigger across any page
  useEffect(() => {
    if (alarmMode !== 'TIME' || !alarmArmed || sleepSession?.acknowledged) return;
    if (gps.triggerAlarm) {
      setAlarmTriggerState({
        alarmRinging: true,
        ...(gps.etaMins !== null
          ? { alarmEtaMin: Math.max(1, Math.round(gps.etaMins)) }
          : {}),
      });
    }
  }, [
    alarmMode,
    alarmArmed,
    sleepSession?.acknowledged,
    gps.triggerAlarm,
    gps.etaMins,
    setAlarmTriggerState,
  ]);

  // Navigate to /wake-up automatically when the alarm starts ringing on another page
  useEffect(() => {
    if (alarmRinging && pathname !== APP_ROUTES.WAKE_UP) {
      router.push(APP_ROUTES.WAKE_UP);
    }
  }, [alarmRinging, pathname, router]);

  useWakeAlarm(alarmRinging, !alarmRinging);

  return null;
}
