import type { SignalMode } from '@/schemas/railSchemas';

export interface GpsReading {
  lat: number;
  lon: number;
  speedKmh: number;
  accuracyMeters: number;
  capturedAtEpoch: number;
  signalMode: SignalMode;
}

export interface TelemetryResult {
  etaMins: number | null;
  distanceKm: number;
  mode: string;
  triggerAlarm: boolean;
}

export interface SensorAlarmService {
  determineSignalMode(accuracyMeters: number, speedKmh: number, distanceToTargetKm: number): SignalMode;
  queueOrSendTelemetry(tripId: string, reading: GpsReading): Promise<TelemetryResult | null>;
  requestWakeLock(): Promise<void>;
  releaseWakeLock(): Promise<void>;
  primeAlarmAudio(): void;
  triggerAlarmVibrationAndSound(): void;
  stopAlarmEffects(): void;
}
