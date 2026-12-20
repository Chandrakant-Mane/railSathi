import { z } from 'zod';
import { envConfig } from '@/config/envConfig';
import { ApiEndpoints } from '@/http/ApiEndpoints';
import { ApiHttpClient } from '@/http/ApiHttpClient';
import { offlineStoreRepo } from '@/repository/impl/IndexedDbStoreRepositoryImpl';
import type { SignalMode } from '@/schemas/railSchemas';
import type { GpsReading, SensorAlarmService, TelemetryResult } from '@/services/interfaces/SensorAlarmService';

const TelemetryResultSchema = z.object({
  etaMins: z.number().nullable(),
  distanceKm: z.number(),
  mode: z.string(),
  triggerAlarm: z.boolean(),
});

export class SensorAlarmServiceImpl implements SensorAlarmService {
  private wakeLockSentinel: WakeLockSentinel | null = null;
  private alarmAudio: HTMLAudioElement | null = null;
  private vibrationTimer: ReturnType<typeof setInterval> | null = null;

  public determineSignalMode(
    accuracyMeters: number,
    speedKmh: number,
    distanceToTargetKm: number,
  ): SignalMode {
    if (accuracyMeters > envConfig.gpsPoorAccuracyM) {
      return 'DEAD_RECKONING';
    }
    if (distanceToTargetKm >= 1.5 && distanceToTargetKm <= 4.0 && speedKmh <= 2) {
      return 'OUTER_SIGNAL_HOLD';
    }
    return 'GPS_STRONG';
  }

  public async queueOrSendTelemetry(
    tripId: string,
    reading: GpsReading,
  ): Promise<TelemetryResult | null> {
    if (ApiHttpClient.isBackendConfigured() && typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        return await ApiHttpClient.request(
          ApiEndpoints.TRACKING_TELEMETRY(tripId),
          TelemetryResultSchema,
          {
            method: 'POST',
            body: {
              lat: reading.lat,
              lon: reading.lon,
              speedKmh: reading.speedKmh,
              accuracyMeters: reading.accuracyMeters,
              capturedAtEpoch: reading.capturedAtEpoch,
            },
          },
        );
      } catch {
        // Queue below if network request fails
      }
    }

    await offlineStoreRepo.enqueueGpsPing({
      id: `${tripId}-${reading.capturedAtEpoch}`,
      tripId,
      lat: reading.lat,
      lon: reading.lon,
      speedKmh: reading.speedKmh,
      accuracyMeters: reading.accuracyMeters,
      capturedAtEpoch: reading.capturedAtEpoch,
    });
    return null;
  }

  public async requestWakeLock(): Promise<void> {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        this.wakeLockSentinel = await navigator.wakeLock.request('screen');
      } catch {
        // WakeLock may be unavailable or denied without user gesture
      }
    }
  }

  public async releaseWakeLock(): Promise<void> {
    if (this.wakeLockSentinel) {
      try {
        await this.wakeLockSentinel.release();
      } catch {
        // Ignore release errors
      }
      this.wakeLockSentinel = null;
    }
  }

  /** Unlock HTMLAudioElement during a user gesture (Set Alarm) so background triggers can play later. */
  public primeAlarmAudio(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.alarmAudio) {
        this.alarmAudio = new Audio(envConfig.alarmAudioUrl);
      }
      this.alarmAudio.loop = true;
      this.alarmAudio.muted = true;
      const p = this.alarmAudio.play();
      if (p) {
        void p
          .then(() => {
            if (this.alarmAudio) {
              this.alarmAudio.pause();
              this.alarmAudio.currentTime = 0;
              this.alarmAudio.muted = false;
            }
          })
          .catch(() => {
            if (this.alarmAudio) {
              this.alarmAudio.muted = false;
            }
          });
      } else {
        this.alarmAudio.muted = false;
      }
    } catch {
      // Ignore audio prime errors
    }
  }

  public triggerAlarmVibrationAndSound(): void {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([400, 200, 400]);
      if (!this.vibrationTimer) {
        this.vibrationTimer = setInterval(() => {
          navigator.vibrate([500, 250, 500]);
        }, 2500);
      }
    }

    if (typeof window !== 'undefined') {
      try {
        if (!this.alarmAudio) {
          this.alarmAudio = new Audio(envConfig.alarmAudioUrl);
        }
        this.alarmAudio.muted = false;
        this.alarmAudio.loop = true;
        void this.alarmAudio.play().catch(() => {
          const unlock = () => {
            if (this.alarmAudio) {
              void this.alarmAudio.play().catch(() => {});
            }
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
          };
          window.addEventListener('pointerdown', unlock, { once: true });
          window.addEventListener('keydown', unlock, { once: true });
        });
      } catch {
        // Ignore audio setup errors
      }
    }
  }

  public stopAlarmEffects(): void {
    if (this.vibrationTimer) {
      clearInterval(this.vibrationTimer);
      this.vibrationTimer = null;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(0);
    }
    if (this.alarmAudio) {
      this.alarmAudio.pause();
      this.alarmAudio.currentTime = 0;
      this.alarmAudio = null;
    }
  }
}

export const sensorAlarmService: SensorAlarmService = new SensorAlarmServiceImpl();
