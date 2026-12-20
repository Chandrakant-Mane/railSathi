import { envConfig } from '@/config/envConfig';

function buildUrl(path: string): string {
  return `${envConfig.apiBaseUrl}${path}`;
}

export const ApiEndpoints = {
  AUTH_OTP_REQUEST: () => buildUrl('/api/v1/auth/otp/request'),
  AUTH_OTP_VERIFY: () => buildUrl('/api/v1/auth/otp/verify'),
  TRANSLATE: () => buildUrl('/api/v1/translate'),

  PRESIGNED_UPLOAD: () => buildUrl('/api/v1/documents/presigned-urls'),
  SCAN_TICKET: () => buildUrl('/api/v1/documents/tickets/scan'),
  SCAN_PASS: () => buildUrl('/api/v1/documents/passes/scan'),

  TRAIN_LIVE: (trainNo: string, date: string, simMode?: string) =>
    buildUrl(
      `/api/v1/rail/trains/${encodeURIComponent(trainNo)}/live?date=${encodeURIComponent(date)}${
        simMode ? `&simMode=${encodeURIComponent(simMode)}` : ''
      }`,
    ),
  TRAIN_GEOMETRY: (trainNo: string, to?: string) =>
    buildUrl(
      `/api/v1/rail/trains/${encodeURIComponent(trainNo)}/geometry${
        to ? `?to=${encodeURIComponent(to)}` : ''
      }`,
    ),
  TRAIN_SCHEDULE: (trainNo: string) =>
    buildUrl(`/api/v1/rail/trains/${encodeURIComponent(trainNo)}/schedule`),
  SEARCH_STATIONS: (q: string, category: 'EXPRESS' | 'LOCAL' = 'EXPRESS') =>
    buildUrl(`/api/v1/search/stations?q=${encodeURIComponent(q)}&category=${category}`),
  SEARCH_TRAINS: (from: string, to: string, category: 'EXPRESS' | 'LOCAL', date?: string) =>
    buildUrl(
      `/api/v1/search/trains?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&category=${category}${
        date ? `&date=${encodeURIComponent(date)}` : ''
      }`,
    ),
  SEARCH_STATION_BOARD: (station: string, category: 'LOCAL' | 'ALL' = 'LOCAL') =>
    buildUrl(`/api/v1/search/stations/${encodeURIComponent(station)}/board?category=${category}`),
  SEARCH_TRAIN_STOPS: (trainNo: string) =>
    buildUrl(`/api/v1/search/trains/${encodeURIComponent(trainNo)}/stops`),
  TRAINS_BETWEEN: (from: string, to: string, afterEpoch: number, filter = 'ALL') =>
    buildUrl(
      `/api/v1/rail/trains/between?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&afterEpoch=${afterEpoch}&filter=${encodeURIComponent(filter)}`,
    ),
  DEMO_OVERRIDES: () => buildUrl('/api/v1/rail/demo-overrides'),

  TRIPS: () => buildUrl('/api/v1/trips'),
  TRIP_DETAIL: (tripId: string) => buildUrl(`/api/v1/trips/${encodeURIComponent(tripId)}`),
  TRIP_ALARM: (tripId: string) => buildUrl(`/api/v1/trips/${encodeURIComponent(tripId)}/alarm`),
  TRIP_EVALUATE: (tripId: string) => buildUrl(`/api/v1/trips/${encodeURIComponent(tripId)}/evaluate`),
  TRIP_TDR: (tripId: string) => buildUrl(`/api/v1/trips/${encodeURIComponent(tripId)}/tdr`),

  TRACKING_SESSIONS: () => buildUrl('/api/v1/tracking/sessions'),
  TRACKING_TELEMETRY: (tripId: string) =>
    buildUrl(`/api/v1/tracking/${encodeURIComponent(tripId)}/telemetry`),
  TRACKING_STATUS: (tripId: string) =>
    buildUrl(`/api/v1/tracking/${encodeURIComponent(tripId)}/status`),
  TRACKING_ACK: (tripId: string) =>
    buildUrl(`/api/v1/tracking/${encodeURIComponent(tripId)}/acknowledgements`),

  CAB_PREFILLS: () => buildUrl('/api/v1/cabs/prefills'),
  CAB_PREFILL_UPDATE: (tripId: string) =>
    buildUrl(`/api/v1/cabs/prefills/${encodeURIComponent(tripId)}`),

  USER_PROFILE: () => buildUrl('/api/v1/users/me'),
  USER_PASSES: () => buildUrl('/api/v1/users/me/passes'),
  USER_PASS_BY_ID: (passId: string) =>
    buildUrl(`/api/v1/users/me/passes/${encodeURIComponent(passId)}`),
  COMMUTE_TRAINS: () => buildUrl('/api/v1/users/me/commute-trains'),
  COMMUTE_TRAIN_BY_ID: (commuteId: string) =>
    buildUrl(`/api/v1/users/me/commute-trains/${encodeURIComponent(commuteId)}`),
  COMMUTE_TRAIN_LIVE: (commuteId: string) =>
    buildUrl(`/api/v1/users/me/commute-trains/${encodeURIComponent(commuteId)}/live`),

  NOTIFICATIONS: () => buildUrl('/api/v1/notifications'),
  NOTIFICATIONS_READ: () => buildUrl('/api/v1/notifications/read'),
} as const;
