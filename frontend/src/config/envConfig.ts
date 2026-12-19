import { z } from 'zod';

const envSchema = z.object({
  appName: z.string().min(1),
  appTimezone: z.string().min(1),
  apiBaseUrl: z.string(),
  cognitoUserPoolId: z.string(),
  cognitoClientId: z.string(),
  baseMapTileUrl: z.string().min(1),
  baseMapAttribution: z.string().min(1),
  railwayTileUrl: z.string().min(1),
  railwayAttribution: z.string().min(1),
  mapDefaultCenter: z.tuple([z.number(), z.number()]),
  mapDefaultZoom: z.number().int().min(1).max(18),
  gpsCoarseIntervalMs: z.number().int().positive(),
  gpsFineIntervalMs: z.number().int().positive(),
  gpsCoarseDistanceKm: z.number().positive(),
  gpsPoorAccuracyM: z.number().positive(),
  httpTimeoutMs: z.number().int().positive(),
  alarmAudioUrl: z.string().min(1),
  buddyEscalationSec: z.number().int().positive(),
  defaultWakeLeadMin: z.number().int().positive(),
  walkBufferSoloMin: z.number().int().nonnegative(),
  walkBufferStandardMin: z.number().int().nonnegative(),
  walkBufferFamilyMin: z.number().int().nonnegative(),
  safeMarginMin: z.number().int().nonnegative(),
  criticalMarginMin: z.number().int().nonnegative(),
  tdrFilingWindowMin: z.number().int().positive(),
  irctcTdrPortalUrl: z.string().url(),
  cabUberDeeplinkTpl: z.string().min(1),
  cabOlaDeeplinkTpl: z.string().min(1),
  cabRapidoDeeplinkTpl: z.string().min(1),
  docMaxFileBytes: z.number().int().positive(),
  docAllowedMimeTypes: z.array(z.string().min(1)).min(1),
  passReminderOptions: z.array(z.string().min(1)).min(1),
  demoModeDefault: z.boolean(),
  demoSeedUrl: z.string().min(1),
});

export type AppEnvConfig = z.infer<typeof envSchema>;

function parseCenter(raw: string | undefined): [number, number] {
  const parts = (raw ?? '').split(',').map((v) => Number(v.trim()));
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return [parts[0], parts[1]];
  }
  throw new Error('NEXT_PUBLIC_MAP_DEFAULT_CENTER must be "lat,lon"');
}

function parseIntEnv(raw: string | undefined, name: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Missing or invalid numeric environment variable: ${name}`);
  }
  return parsed;
}

function parseBoolEnv(raw: string | undefined, name: string): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new Error(`Missing or invalid boolean environment variable: ${name}`);
}

function requireStrEnv(raw: string | undefined, name: string): string {
  if (!raw || raw.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return raw.trim();
}

export const envConfig: AppEnvConfig = envSchema.parse({
  appName: requireStrEnv(process.env.NEXT_PUBLIC_APP_NAME, 'NEXT_PUBLIC_APP_NAME'),
  appTimezone: requireStrEnv(process.env.NEXT_PUBLIC_APP_TIMEZONE, 'NEXT_PUBLIC_APP_TIMEZONE'),
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, ''),
  cognitoUserPoolId: (process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID ?? '').trim(),
  cognitoClientId: (process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ?? '').trim(),
  baseMapTileUrl: requireStrEnv(process.env.NEXT_PUBLIC_BASE_MAP_TILE_URL, 'NEXT_PUBLIC_BASE_MAP_TILE_URL'),
  baseMapAttribution: requireStrEnv(process.env.NEXT_PUBLIC_BASE_MAP_ATTRIBUTION, 'NEXT_PUBLIC_BASE_MAP_ATTRIBUTION'),
  railwayTileUrl: requireStrEnv(process.env.NEXT_PUBLIC_RAILWAY_TILE_URL, 'NEXT_PUBLIC_RAILWAY_TILE_URL'),
  railwayAttribution: requireStrEnv(process.env.NEXT_PUBLIC_RAILWAY_ATTRIBUTION, 'NEXT_PUBLIC_RAILWAY_ATTRIBUTION'),
  mapDefaultCenter: parseCenter(process.env.NEXT_PUBLIC_MAP_DEFAULT_CENTER),
  mapDefaultZoom: parseIntEnv(process.env.NEXT_PUBLIC_MAP_DEFAULT_ZOOM, 'NEXT_PUBLIC_MAP_DEFAULT_ZOOM'),
  gpsCoarseIntervalMs: parseIntEnv(process.env.NEXT_PUBLIC_GPS_COARSE_INTERVAL_MS, 'NEXT_PUBLIC_GPS_COARSE_INTERVAL_MS'),
  gpsFineIntervalMs: parseIntEnv(process.env.NEXT_PUBLIC_GPS_FINE_INTERVAL_MS, 'NEXT_PUBLIC_GPS_FINE_INTERVAL_MS'),
  gpsCoarseDistanceKm: parseIntEnv(process.env.NEXT_PUBLIC_GPS_COARSE_DISTANCE_KM, 'NEXT_PUBLIC_GPS_COARSE_DISTANCE_KM'),
  gpsPoorAccuracyM: parseIntEnv(process.env.NEXT_PUBLIC_GPS_POOR_ACCURACY_M, 'NEXT_PUBLIC_GPS_POOR_ACCURACY_M'),
  httpTimeoutMs: parseIntEnv(process.env.NEXT_PUBLIC_HTTP_TIMEOUT_MS, 'NEXT_PUBLIC_HTTP_TIMEOUT_MS'),
  alarmAudioUrl: requireStrEnv(process.env.NEXT_PUBLIC_ALARM_AUDIO_URL, 'NEXT_PUBLIC_ALARM_AUDIO_URL'),
  buddyEscalationSec: parseIntEnv(process.env.NEXT_PUBLIC_BUDDY_ESCALATION_SEC, 'NEXT_PUBLIC_BUDDY_ESCALATION_SEC'),
  defaultWakeLeadMin: parseIntEnv(process.env.NEXT_PUBLIC_DEFAULT_WAKE_LEAD_MIN, 'NEXT_PUBLIC_DEFAULT_WAKE_LEAD_MIN'),
  walkBufferSoloMin: parseIntEnv(process.env.NEXT_PUBLIC_WALK_BUFFER_SOLO_MIN, 'NEXT_PUBLIC_WALK_BUFFER_SOLO_MIN'),
  walkBufferStandardMin: parseIntEnv(process.env.NEXT_PUBLIC_WALK_BUFFER_STANDARD_MIN, 'NEXT_PUBLIC_WALK_BUFFER_STANDARD_MIN'),
  walkBufferFamilyMin: parseIntEnv(process.env.NEXT_PUBLIC_WALK_BUFFER_FAMILY_MIN, 'NEXT_PUBLIC_WALK_BUFFER_FAMILY_MIN'),
  safeMarginMin: parseIntEnv(process.env.NEXT_PUBLIC_SAFE_MARGIN_MIN, 'NEXT_PUBLIC_SAFE_MARGIN_MIN'),
  criticalMarginMin: parseIntEnv(process.env.NEXT_PUBLIC_CRITICAL_MARGIN_MIN, 'NEXT_PUBLIC_CRITICAL_MARGIN_MIN'),
  tdrFilingWindowMin: parseIntEnv(process.env.NEXT_PUBLIC_TDR_FILING_WINDOW_MIN, 'NEXT_PUBLIC_TDR_FILING_WINDOW_MIN'),
  irctcTdrPortalUrl: requireStrEnv(process.env.NEXT_PUBLIC_IRCTC_TDR_PORTAL_URL, 'NEXT_PUBLIC_IRCTC_TDR_PORTAL_URL'),
  cabUberDeeplinkTpl: requireStrEnv(process.env.NEXT_PUBLIC_CAB_UBER_DEEPLINK_TPL, 'NEXT_PUBLIC_CAB_UBER_DEEPLINK_TPL'),
  cabOlaDeeplinkTpl: requireStrEnv(process.env.NEXT_PUBLIC_CAB_OLA_DEEPLINK_TPL, 'NEXT_PUBLIC_CAB_OLA_DEEPLINK_TPL'),
  cabRapidoDeeplinkTpl: requireStrEnv(process.env.NEXT_PUBLIC_CAB_RAPIDO_DEEPLINK_TPL, 'NEXT_PUBLIC_CAB_RAPIDO_DEEPLINK_TPL'),
  docMaxFileBytes: parseIntEnv(process.env.NEXT_PUBLIC_DOC_MAX_FILE_BYTES, 'NEXT_PUBLIC_DOC_MAX_FILE_BYTES'),
  docAllowedMimeTypes: requireStrEnv(process.env.NEXT_PUBLIC_DOC_ALLOWED_MIME_TYPES, 'NEXT_PUBLIC_DOC_ALLOWED_MIME_TYPES')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  passReminderOptions: requireStrEnv(process.env.NEXT_PUBLIC_PASS_REMINDER_OPTIONS, 'NEXT_PUBLIC_PASS_REMINDER_OPTIONS')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  demoModeDefault: parseBoolEnv(process.env.NEXT_PUBLIC_DEMO_MODE_DEFAULT, 'NEXT_PUBLIC_DEMO_MODE_DEFAULT'),
  demoSeedUrl: requireStrEnv(process.env.NEXT_PUBLIC_DEMO_SEED_URL, 'NEXT_PUBLIC_DEMO_SEED_URL'),
});
