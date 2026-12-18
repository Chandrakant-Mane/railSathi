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
  });

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    let cancelled = false;

    const sampleOnce = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const speedKmh = pos.coords.speed != null ? Math.round(pos.coords.speed * 3.6) : 0;
          const accuracyMeters = pos.coords.accuracy ?? 0;
          const distKm = targetCoords
            ? haversineKm(lat, lon, targetCoords[0], targetCoords[1])
            : 0;
          const signalMode = sensorAlarmService.determineSignalMode(
            accuracyMeters,
            speedKmh,
            distKm,
          );

          setState({
            coords: [lat, lon],
            speedKmh,
            accuracyMeters,
            signalMode,
            distanceToTargetKm: targetCoords ? Number(distKm.toFixed(1)) : null,
          });

          if (tripId) {
            void sensorAlarmService.queueOrSendTelemetry(tripId, {
              lat,
              lon,
              speedKmh,
              accuracyMeters,
              capturedAtEpoch: Date.now(),
              signalMode,
            });
          }
        },
        () => {
          if (cancelled) return;
          setState((prev) => ({
            ...prev,
            signalMode: fallbackSignalMode,
          }));
        },
        { enableHighAccuracy: true, timeout: envConfig.httpTimeoutMs, maximumAge: 15000 },
      );
    };

    sampleOnce();
    const intervalMs =
      state.distanceToTargetKm !== null &&
      state.distanceToTargetKm <= envConfig.gpsCoarseDistanceKm
        ? envConfig.gpsFineIntervalMs
        : envConfig.gpsCoarseIntervalMs;

    const timer = setInterval(sampleOnce, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tripId, targetCoords, fallbackSignalMode, state.distanceToTargetKm]);

  return state;
}
