export const APP_ROUTES = {
  HOME: '/',
  SEARCH: '/search',
  SEARCH_TRAIN_DETAIL: (trainNo: string) => `/search/${encodeURIComponent(trainNo)}`,
  SCAN: '/scan',
  SCAN_REVIEW: '/scan/review',
  TRACK: '/track',
  TRACK_DETAIL: (tripId: string) => `/track/${encodeURIComponent(tripId)}`,
  WAKE_UP: '/wake-up',
  CABS: '/cabs',
  PASSES: '/passes',
  COMMUTE: '/commute',
  ALERTS: '/alerts',
  NEXT_TRAINS: '/alerts/next-trains',
  TDR: '/alerts/tdr',
} as const;

export const IDB_CONFIG = {
  DB_NAME: 'railsaathi-offline-db',
  DB_VERSION: 1,
  STORES: {
    TRIPS: 'trips',
    GEOMETRIES: 'geometries',
    SLEEP_SESSIONS: 'sleepSessions',
    PASSES: 'passes',
    PROFILE: 'profile',
    ALERTS: 'alerts',
    NEXT_TRAINS: 'nextTrains',
    TDR_PACKETS: 'tdrPackets',
    GPS_QUEUE: 'gpsQueue',
    META: 'meta',
  },
} as const;

export const PASS_TYPE_OPTIONS = [
  'Monthly UTS Season',
  'Quarterly UTS Season',
  'IRCTC Reserved E-Ticket',
  'Platform Ticket',
] as const;

export const WALK_PACE_OPTIONS = [
  { id: 'SOLO_LIGHT', label: 'Solo Light' },
  { id: 'STANDARD', label: 'Standard' },
  { id: 'FAMILY_HEAVY', label: 'Family + Luggage' },
] as const;
