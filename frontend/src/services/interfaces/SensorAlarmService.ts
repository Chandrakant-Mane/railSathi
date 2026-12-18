import type { SignalMode } from '@/schemas/railSchemas';

export interface GpsReading {
  lat: number;
  lon: number;
  speedKmh: number;
  accuracyMeters: number;
  capturedAtEpoch: number;
  signalMode: SignalMode;
}

export interface SensorAlarmService {
  determineSignalMode(accuracyMeters: number, speedKmh: number, distanceToTargetKm: number): SignalMode;
  queueOrSendTelemetry(tripId: string, reading: GpsReading): Promise<void>;
  requestWakeLock(): Promise<void>;
  releaseWakeLock(): Promise<void>;
  triggerAlarmVibrationAndSound(): void;
  stopAlarmEffects(): void;
}
