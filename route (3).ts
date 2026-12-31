import { NextResponse } from 'next/server';
import {
  evaluateNewsWarnings,
  normalizeFinnhubEvents,
  normalizeForexFactoryEvents,
  type EconomicCalendarEvent,
  type EconomicCalendarResponse,
} from '@/lib/calendar/events';
import { TTLCache } from '@/lib/market/cache';

const calendarCache = new TTLCache<{
  events: EconomicCalendarEvent[];
  source: 'finnhub' | 'forexfactory';
  fetchedAt: string;
}>();

const CALENDAR_TTL_MS = 15 * 60 * 1000; // 15 minutes
const CACHE_KEY = 'weekly_calendar';

// Fixed allowlisted upstream URLs — never accept user-supplied URLs
const FINNHUB_CALENDAR_URL = 'https://finnhub.io/api/v1/calendar/economic';
const FOREXFACTORY_WEEKLY_URL =
  'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

async function fetchFinnhubCalendar(apiKey: string): Promise<EconomicCalendarEvent[]> {
  const now = new Date();
  const from = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const to = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const url = `${FINNHUB_CALENDAR_URL}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&token=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Finnhub calendar HTTP ${res.status}`);
  }
  const payload = (await res.json()) as unknown;
  return normalizeFinnhubEvents(payload);
}

async function fetchForexFactoryCalendar(): Promise<EconomicCalendarEvent[]> {
  const res = await fetch(FOREXFACTORY_WEEKLY_URL, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`ForexFactory weekly feed HTTP ${res.status}`);
  }
  const payload = (await res.json()) as unknown;
  return normalizeForexFactoryEvents(payload);
}

export async function GET() {
  const now = new Date();
  const cached = calendarCache.get(CACHE_KEY);

  if (cached) {
    const response: EconomicCalendarResponse = {
      events: cached.value.events,
      source: cached.value.source,
      cached: true,
      fetchedAt: cached.value.fetchedAt,
      warning: evaluateNewsWarnings(cached.value.events, now, 30),
    };
    return NextResponse.json(response);
  }

  const finnhubKey = process.env.FINNHUB_API_KEY?.trim();

  if (finnhubKey) {
    try {
      const events = await fetchFinnhubCalendar(finnhubKey);
      if (events.length > 0) {
        const fetchedAt = now.toISOString();
        calendarCache.set(
          CACHE_KEY,
          { events, source: 'finnhub', fetchedAt },
          CALENDAR_TTL_MS
        );
        const response: EconomicCalendarResponse = {
          events,
          source: 'finnhub',
          cached: false,
          fetchedAt,
          warning: evaluateNewsWarnings(events, now, 30),
        };
        return NextResponse.json(response);
      }
    } catch {
      // Fall back to ForexFactory weekly feed
    }
  }

  try {
    const events = await fetchForexFactoryCalendar();
    const fetchedAt = now.toISOString();
    calendarCache.set(
      CACHE_KEY,
      { events, source: 'forexfactory', fetchedAt },
      CALENDAR_TTL_MS
    );
    const response: EconomicCalendarResponse = {
      events,
      source: 'forexfactory',
      cached: false,
      fetchedAt,
      warning: evaluateNewsWarnings(events, now, 30),
      notice: finnhubKey
        ? 'Finnhub returned no events; using ForexFactory weekly feed fallback.'
        : 'Using ForexFactory weekly JSON feed (add FINNHUB_API_KEY for primary Finnhub calendar).',
    };
    return NextResponse.json(response);
  } catch {
    const stale = calendarCache.getStale(CACHE_KEY);
    if (stale) {
      const response: EconomicCalendarResponse = {
        events: stale.value.events,
        source: stale.value.source,
        cached: true,
        fetchedAt: stale.value.fetchedAt,
        warning: evaluateNewsWarnings(stale.value.events, now, 30),
        notice: 'Upstream economic calendar temporarily unreachable — showing last cached events.',
      };
      return NextResponse.json(response);
    }

    const empty: EconomicCalendarResponse = {
      events: [],
      source: 'unavailable',
      cached: false,
      fetchedAt: now.toISOString(),
      warning: evaluateNewsWarnings([], now, 30),
      notice:
        'Economic calendar feed is currently unreachable. No placeholder news events are fabricated.',
    };
    return NextResponse.json(empty);
  }
}
