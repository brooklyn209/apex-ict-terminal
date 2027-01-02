export type EconomicImpact = 'High' | 'Medium' | 'Low' | 'Holiday';

export interface EconomicCalendarEvent {
  id: string;
  title: string;
  country: string; // e.g. USD, EUR, GBP, JPY
  impact: EconomicImpact;
  timestampIso: string; // UTC ISO string
  harareTimeLabel: string; // e.g. "Tue 30 Dec · 15:30 CAT"
  forecast: string;
  previous: string;
  actual: string;
  source: 'finnhub' | 'forexfactory';
}

export interface NewsWarningSummary {
  hasImminentHighImpact: boolean;
  windowMinutes: number;
  imminentEvents: EconomicCalendarEvent[];
  nextHighImpact: EconomicCalendarEvent | null;
}

export interface EconomicCalendarResponse {
  events: EconomicCalendarEvent[];
  source: 'finnhub' | 'forexfactory' | 'unavailable';
  cached: boolean;
  fetchedAt: string;
  warning: NewsWarningSummary;
  notice?: string;
}

const HARARE_EVENT_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Harare',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatHarareEventTime(isoString: string): string {
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return '--';
  const formatted = HARARE_EVENT_FORMATTER.format(new Date(ms));
  return `${formatted.replace(',', '')} CAT`;
}

export function normalizeImpact(raw: unknown): EconomicImpact {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'high' || s === '3' || s === 'red') return 'High';
  if (s === 'medium' || s === '2' || s === 'orange') return 'Medium';
  if (s === 'holiday' || s === 'non-economic') return 'Holiday';
  return 'Low';
}

export function normalizeForexFactoryEvents(rawList: unknown): EconomicCalendarEvent[] {
  if (!Array.isArray(rawList)) return [];
  const out: EconomicCalendarEvent[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title ?? '').trim();
    const country = String(item.country ?? '').trim().toUpperCase();
    const dateRaw = String(item.date ?? '').trim();
    if (!title || !dateRaw) continue;

    const ms = Date.parse(dateRaw);
    if (!Number.isFinite(ms)) continue;
    const iso = new Date(ms).toISOString();

    out.push({
      id: `ff_${country}_${ms}_${i}`,
      title,
      country: country || 'ALL',
      impact: normalizeImpact(item.impact),
      timestampIso: iso,
      harareTimeLabel: formatHarareEventTime(iso),
      forecast: String(item.forecast ?? '').trim() || '—',
      previous: String(item.previous ?? '').trim() || '—',
      actual: String(item.actual ?? '').trim() || '—',
      source: 'forexfactory',
    });
  }

  return out.sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));
}

export function normalizeFinnhubEvents(rawPayload: unknown): EconomicCalendarEvent[] {
  const obj = rawPayload as { economicCalendar?: unknown[] } | null;
  const rows = Array.isArray(obj?.economicCalendar) ? obj.economicCalendar : [];
  const out: EconomicCalendarEvent[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const item = rows[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const title = String(item.event ?? '').trim();
    const countryRaw = String(item.country ?? '').trim().toUpperCase();
    const timeRaw = String(item.time ?? '').trim();
    if (!title || !timeRaw) continue;

    const isoCandidate = timeRaw.includes('T')
      ? timeRaw
      : `${timeRaw.replace(' ', 'T')}Z`;
    const ms = Date.parse(isoCandidate);
    if (!Number.isFinite(ms)) continue;
    const iso = new Date(ms).toISOString();

    const countryMap: Record<string, string> = {
      US: 'USD',
      EU: 'EUR',
      GB: 'GBP',
      UK: 'GBP',
      JP: 'JPY',
      CA: 'CAD',
      AU: 'AUD',
      NZ: 'NZD',
      CH: 'CHF',
    };

    const country = countryMap[countryRaw] || countryRaw || 'ALL';
    const unit = String(item.unit ?? '').trim();
    const fmtVal = (v: unknown) =>
      v === null || v === undefined || v === '' ? '—' : `${v}${unit}`;

    out.push({
      id: `fh_${country}_${ms}_${i}`,
      title,
      country,
      impact: normalizeImpact(item.impact),
      timestampIso: iso,
      harareTimeLabel: formatHarareEventTime(iso),
      forecast: fmtVal(item.estimate),
      previous: fmtVal(item.prev),
      actual: fmtVal(item.actual),
      source: 'finnhub',
    });
  }

  return out.sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));
}

export function evaluateNewsWarnings(
  events: EconomicCalendarEvent[],
  now: Date = new Date(),
  windowMinutes = 30
): NewsWarningSummary {
  const nowMs = now.getTime();
  const windowMs = windowMinutes * 60 * 1000;
  const relevantCurrencies = new Set(['USD', 'EUR', 'GBP']);

  const highImpact = events.filter(
    (e) => e.impact === 'High' && relevantCurrencies.has(e.country)
  );

  const imminentEvents = highImpact.filter((e) => {
    const ms = Date.parse(e.timestampIso);
    return Number.isFinite(ms) && Math.abs(ms - nowMs) <= windowMs;
  });

  const nextHighImpact =
    highImpact.find((e) => {
      const ms = Date.parse(e.timestampIso);
      return Number.isFinite(ms) && ms >= nowMs;
    }) ?? null;

  return {
    hasImminentHighImpact: imminentEvents.length > 0,
    windowMinutes,
    imminentEvents,
    nextHighImpact,
  };
}
