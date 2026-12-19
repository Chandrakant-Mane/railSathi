'use client';

import { useEffect, useState } from 'react';
import { envConfig } from '@/config/envConfig';
import type { SignalMode } from '@/schemas/railSchemas';
import { sensorAlarmService } from '@/services/impl/SensorAlarmServiceImpl';
import { haversineKm } from '@/util/geoSnapUtil';

export interface AdaptiveGpsState {
  coords: [number, number] | null;
  speedKmh: number;
  accuracyMeters: number;
  signalMode: SignalMode;
  distanceToTargetKm: number | null;
  etaMins: number | null;
  triggerAlarm: boolean;
}

export function useAdaptiveGps(
  tripId: string | null,
  targetCoords?: [number, number] | null,
  fallbackSignalMode: SignalMode = 'GPS_STRONG',
): AdaptiveGpsState {
  const [state, setState] = useState<AdaptiveGpsState>({
    coords: null,
    speedKmh: 0,
    accuracyMeters: 0,
    signalMode: fallbackSignalMode,
    distanceToTargetKm: null,
    etaMins: null,
    triggerAlarm: false,
  });

  const targetLat = targetCoords?.[0] ?? null;
  const targetLon = targetCoords?.[1] ?? null;

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    let cancelled = false;

    const handlePosition = (pos: GeolocationPosition) => {
      if (cancelled) return;
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const speedKmh = pos.coords.speed != null ? Math.round(pos.coords.speed * 3.6) : 0;
      const accuracyMeters = pos.coords.accuracy ?? 0;
      const distKm =
        targetLat !== null && targetLon !== null
          ? haversineKm(lat, lon, targetLat, targetLon)
          : 0;
      const signalMode = sensorAlarmService.determineSignalMode(
        accuracyMeters,
        speedKmh,
        distKm,
      );

      setState((prev) => ({
        ...prev,
        coords: [lat, lon],
        speedKmh,
        accuracyMeters,
        signalMode,
        distanceToTargetKm: targetLat !== null ? Number(distKm.toFixed(1)) : null,
      }));

      if (tripId) {
        void sensorAlarmService
          .queueOrSendTelemetry(tripId, {
            lat,
            lon,
            speedKmh,
            accuracyMeters,
            capturedAtEpoch: Date.now(),
            signalMode,
          })
          .then((res) => {
            if (cancelled || !res) return;
            setState((prev) => ({
              ...prev,
              distanceToTargetKm: res.distanceKm,
              etaMins: res.etaMins,
              triggerAlarm: res.triggerAlarm,
              signalMode:
                res.mode === 'DEAD_RECKONING' ? 'DEAD_RECKONING' : prev.signalMode,
            }));
          });
      }
    };

    const sampleOnce = () => {
      navigator.geolocation.getCurrentPosition(
        handlePosition,
        () => {
          if (cancelled) return;
          setState((prev) => ({
            ...prev,
            signalMode: fallbackSignalMode,
          }));
        },
        { enableHighAccuracy: true, timeout: envConfig.httpTimeoutMs, maximumAge: 5000 },
      );
    };

    sampleOnce();
    const watchId = navigator.geolocation.watchPosition(
      handlePosition,
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    const intervalMs =
      state.distanceToTargetKm !== null &&
      state.distanceToTargetKm <= envConfig.gpsCoarseDistanceKm
        ? envConfig.gpsFineIntervalMs
        : envConfig.gpsCoarseIntervalMs;

    const timer = setInterval(sampleOnce, intervalMs);
    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
    };
  }, [tripId, targetLat, targetLon, fallbackSignalMode, state.distanceToTargetKm]);

  return state;
}
