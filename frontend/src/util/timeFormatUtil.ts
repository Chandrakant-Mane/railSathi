import { envConfig } from '@/config/envConfig';

export function formatCountdownMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTdrRemaining(totalMinutes: number): string {
  const clamped = Math.max(0, Math.floor(totalMinutes));
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m left`;
}

export function formatEtaDuration(totalMinutes: number): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  if (clamped < 60) {
    return `${clamped} min`;
  }
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatIstTime(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: envConfig.appTimezone,
  }).format(date);
}

export function buildCabDeepLink(
  template: string,
  params: {
    pickupLat: number;
    pickupLon: number;
    pickupName: string;
    dropoffName: string;
  },
): string {
  return template
    .replace('{pickupLat}', encodeURIComponent(String(params.pickupLat)))
    .replace('{pickupLon}', encodeURIComponent(String(params.pickupLon)))
    .replace('{pickupName}', encodeURIComponent(params.pickupName))
    .replace('{dropoffName}', encodeURIComponent(params.dropoffName));
}
