export interface KillzoneDefinition {
  id: 'asian' | 'london' | 'ny_am' | 'silver_bullet' | 'ny_pm';
  label: string;
  shortLabel: string;
  /** Start hour in America/New_York (0-23) */
  nyStartHour: number;
  /** End hour in America/New_York (0-24) */
  nyEndHour: number;
  accentClass: string;
}

export interface FormattedKillzoneWindow extends KillzoneDefinition {
  nyRange: string;
  harareRange: string;
  isActive: boolean;
}

export interface KillzoneStatusSnapshot {
  harareClock: string;
  nyClock: string;
  utcClock: string;
  nyTzAbbrev: string; // EST or EDT
  activeSession: FormattedKillzoneWindow | null;
  nextSession: FormattedKillzoneWindow;
  countdownLabel: string;
  countdownSeconds: number;
  windows: FormattedKillzoneWindow[];
}

/**
 * Standard ICT Killzones anchored in America/New_York time so US Daylight Saving Time
 * automatically shifts the Africa/Harare (CAT, UTC+2, no DST) display times.
 */
export const ICT_KILLZONES: KillzoneDefinition[] = [
  {
    id: 'asian',
    label: 'Asian Range',
    shortLabel: 'Asian Range',
    nyStartHour: 20,
    nyEndHour: 24,
    accentClass: 'text-indigo-300',
  },
  {
    id: 'london',
    label: 'London Open KZ',
    shortLabel: 'London Open',
    nyStartHour: 2,
    nyEndHour: 5,
    accentClass: 'text-emerald-300',
  },
  {
    id: 'ny_am',
    label: 'NY AM Killzone',
    shortLabel: 'NY AM KZ',
    nyStartHour: 7,
    nyEndHour: 10,
    accentClass: 'text-blue-300',
  },
  {
    id: 'silver_bullet',
    label: 'NY Silver Bullet',
    shortLabel: 'Silver Bullet',
    nyStartHour: 10,
    nyEndHour: 11,
    accentClass: 'text-cyan-300',
  },
  {
    id: 'ny_pm',
    label: 'NY PM Killzone',
    shortLabel: 'NY PM KZ',
    nyStartHour: 13,
    nyEndHour: 16,
    accentClass: 'text-amber-300',
  },
];

function getZoneParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  });
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const hourNum = Number(get('hour')) % 24;
  return {
    hour: hourNum,
    minute: Number(get('minute')),
    second: Number(get('second')),
    tzName: get('timeZoneName'),
    hms: `${String(hourNum).padStart(2, '0')}:${get('minute')}:${get('second')}`,
    hm: `${String(hourNum).padStart(2, '0')}:${get('minute')}`,
  };
}

/**
 * Returns the offset in hours between Africa/Harare (always UTC+2) and America/New_York
 * (UTC-4 during EDT, UTC-5 during EST). Thus Harare is +6h ahead in EDT and +7h ahead in EST.
 */
export function getNyToHarareHourDelta(date: Date): number {
  const ny = getZoneParts(date, 'America/New_York');
  const harare = getZoneParts(date, 'Africa/Harare');
  const nyMins = ny.hour * 60 + ny.minute;
  const harareMins = harare.hour * 60 + harare.minute;
  let diffMins = harareMins - nyMins;
  if (diffMins < 0) diffMins += 24 * 60;
  return Math.round(diffMins / 60);
}

function fmtHour(h: number): string {
  const normalized = ((h % 24) + 24) % 24;
  return `${String(normalized).padStart(2, '0')}:00`;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function getKillzoneStatus(now: Date = new Date()): KillzoneStatusSnapshot {
  const ny = getZoneParts(now, 'America/New_York');
  const harare = getZoneParts(now, 'Africa/Harare');
  const utc = getZoneParts(now, 'UTC');
  const deltaHours = getNyToHarareHourDelta(now);
  const nySecondsOfDay = ny.hour * 3600 + ny.minute * 60 + ny.second;

  const windows: FormattedKillzoneWindow[] = ICT_KILLZONES.map((kz) => {
    const startSec = kz.nyStartHour * 3600;
    const endSec = kz.nyEndHour * 3600;
    const isActive = nySecondsOfDay >= startSec && nySecondsOfDay < endSec;
    return {
      ...kz,
      nyRange: `${fmtHour(kz.nyStartHour)}–${fmtHour(kz.nyEndHour)} NY`,
      harareRange: `${fmtHour(kz.nyStartHour + deltaHours)}–${fmtHour(kz.nyEndHour + deltaHours)} CAT`,
      isActive,
    };
  });

  const activeSession = windows.find((w) => w.isActive) ?? null;

  // Compute next upcoming session (or remaining time in active session)
  let nextSession = windows[0];
  let bestWaitSec = Number.POSITIVE_INFINITY;
  for (const w of windows) {
    let wait = w.nyStartHour * 3600 - nySecondsOfDay;
    if (wait <= 0) wait += 24 * 3600;
    if (wait < bestWaitSec) {
      bestWaitSec = wait;
      nextSession = w;
    }
  }

  let countdownSeconds: number;
  let countdownLabel: string;
  if (activeSession) {
    countdownSeconds = activeSession.nyEndHour * 3600 - nySecondsOfDay;
    countdownLabel = `Ends in ${formatCountdown(countdownSeconds)}`;
  } else {
    countdownSeconds = bestWaitSec;
    countdownLabel = `${nextSession.shortLabel} in ${formatCountdown(countdownSeconds)}`;
  }

  return {
    harareClock: `${harare.hms} CAT`,
    nyClock: `${ny.hm} ${ny.tzName}`,
    utcClock: `${utc.hm} UTC`,
    nyTzAbbrev: ny.tzName,
    activeSession,
    nextSession,
    countdownLabel,
    countdownSeconds,
    windows,
  };
}

export type CandleKillzoneBand = 'london' | 'ny_am' | 'ny_pm' | null;

/**
 * Classifies a historical candle UNIX timestamp (seconds) into London Open (02:00-05:00 NY),
 * NY AM (07:00-10:00 NY), or NY PM (13:00-16:00 NY) anchored in America/New_York
 * so US Daylight Saving Time transitions are handled accurately on every historical bar.
 */
export function getCandleKillzoneBand(unixSeconds: number): CandleKillzoneBand {
  const ny = getZoneParts(new Date(unixSeconds * 1000), 'America/New_York');
  if (ny.hour >= 2 && ny.hour < 5) return 'london';
  if (ny.hour >= 7 && ny.hour < 10) return 'ny_am';
  if (ny.hour >= 13 && ny.hour < 16) return 'ny_pm';
  return null;
}

export interface KillzoneShadePoint {
  time: number;
  value: number;
  color: string;
}

export function buildKillzoneShadingData(
  candles: Array<{ time: number }>
): KillzoneShadePoint[] {
  return candles.map((c) => {
    const band = getCandleKillzoneBand(c.time);
    if (band === 'london') {
      return { time: c.time, value: 1, color: 'rgba(16, 185, 129, 0.10)' };
    }
    if (band === 'ny_am') {
      return { time: c.time, value: 1, color: 'rgba(59, 130, 246, 0.12)' };
    }
    if (band === 'ny_pm') {
      return { time: c.time, value: 1, color: 'rgba(245, 158, 11, 0.09)' };
    }
    return { time: c.time, value: 0, color: 'rgba(0, 0, 0, 0)' };
  });
}

export function formatHarareTimestamp(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Harare',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `${formatter.format(d)} CAT`;
}

