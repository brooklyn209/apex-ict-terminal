import type { ChartTimeframe, CoreSymbol } from '@/types/terminal';
import {
  CORE_SYMBOLS,
  SYMBOL_META,
  type Candle,
  type CandlesResponse,
  type DataFreshnessStatus,
  type WatchlistQuote,
  type WatchlistResponse,
} from '@/types/market';
import { TTLCache, WATCHLIST_TTL_MS, getTimeframeTtlMs } from './cache';

const CAPITAL_EPICS: Record<CoreSymbol, string> = {
  XAUUSD: 'GOLD',
  US100: 'US100',
  EURUSD: 'EURUSD',
  GBPUSD: 'GBPUSD',
};

const CAPITAL_RESOLUTIONS: Record<ChartTimeframe, string> = {
  '1m': 'MINUTE',
  '5m': 'MINUTE_5',
  '15m': 'MINUTE_15',
  '1H': 'HOUR',
  '4H': 'HOUR_4',
  '1D': 'DAY',
};

const TWELVEDATA_SYMBOLS: Record<CoreSymbol, string> = {
  XAUUSD: 'XAU/USD',
  US100: 'NDX',
  EURUSD: 'EUR/USD',
  GBPUSD: 'GBP/USD',
};

const TWELVEDATA_INTERVALS: Record<ChartTimeframe, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1H': '1h',
  '4H': '4h',
  '1D': '1day',
};

// Module-level server caches (preserved across warm serverless invocations)
const candleCache = new TTLCache<CandlesResponse>(80);
const watchlistCache = new TTLCache<WatchlistResponse>(4);

interface CapitalSession {
  cst: string;
  securityToken: string;
  expiresAt: number;
}
let capitalSession: CapitalSession | null = null;

export function getProviderConfigStatus() {
  const capitalDemo = Boolean(
    process.env.CAPITAL_API_KEY?.trim() &&
      process.env.CAPITAL_IDENTIFIER?.trim() &&
      process.env.CAPITAL_PASSWORD?.trim()
  );
  const twelveData = Boolean(process.env.TWELVEDATA_API_KEY?.trim());
  return { capitalDemo, twelveData };
}

export function clearMarketCaches(): void {
  candleCache.clear();
  watchlistCache.clear();
  capitalSession = null;
}

export function computeSpread(
  symbol: CoreSymbol,
  bid: number | null,
  ask: number | null
): number | null {
  if (
    bid === null ||
    ask === null ||
    !Number.isFinite(bid) ||
    !Number.isFinite(ask) ||
    ask < bid
  ) {
    return null;
  }
  const raw = (ask - bid) * SYMBOL_META[symbol].pipFactor;
  return Number(raw.toFixed(1));
}

function parseUtcTimestampSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let iso = trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    iso = `${iso}T00:00:00Z`;
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(iso)) {
    iso = `${iso.replace(' ', 'T')}Z`;
  } else if (!iso.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(iso)) {
    iso = `${iso}Z`;
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

export interface TwelveDataBarRaw {
  datetime?: string;
  open?: string | number;
  high?: string | number;
  low?: string | number;
  close?: string | number;
  volume?: string | number;
}

export function normalizeTwelveDataCandles(values: TwelveDataBarRaw[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const row of values) {
    if (!row || typeof row.datetime !== 'string') continue;
    const time = parseUtcTimestampSeconds(row.datetime);
    const open = Number(row.open);
    const high = Number(row.high);
    const low = Number(row.low);
    const close = Number(row.close);
    if (
      time === null ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close)
    ) {
      continue;
    }
    const vol = row.volume !== undefined ? Number(row.volume) : undefined;
    byTime.set(time, {
      time,
      open,
      high,
      low,
      close,
      volume: vol !== undefined && Number.isFinite(vol) ? vol : undefined,
    });
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export interface CapitalBarRaw {
  snapshotTimeUTC?: string;
  snapshotTime?: string;
  openPrice?: { bid?: number; ask?: number };
  highPrice?: { bid?: number; ask?: number };
  lowPrice?: { bid?: number; ask?: number };
  closePrice?: { bid?: number; ask?: number };
  lastTradedVolume?: number;
}

function midPrice(pair?: { bid?: number; ask?: number }): number | null {
  if (!pair) return null;
  const b = typeof pair.bid === 'number' && Number.isFinite(pair.bid) ? pair.bid : null;
  const a = typeof pair.ask === 'number' && Number.isFinite(pair.ask) ? pair.ask : null;
  if (b !== null && a !== null) return (b + a) / 2;
  return b ?? a;
}

export function normalizeCapitalCandles(prices: CapitalBarRaw[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const row of prices) {
    const tsRaw = row.snapshotTimeUTC || row.snapshotTime;
    if (!tsRaw) continue;
    const time = parseUtcTimestampSeconds(tsRaw);
    const open = midPrice(row.openPrice);
    const high = midPrice(row.highPrice);
    const low = midPrice(row.lowPrice);
    const close = midPrice(row.closePrice);
    if (
      time === null ||
      open === null ||
      high === null ||
      low === null ||
      close === null
    ) {
      continue;
    }
    byTime.set(time, {
      time,
      open,
      high,
      low,
      close,
      volume:
        typeof row.lastTradedVolume === 'number' && Number.isFinite(row.lastTradedVolume)
          ? row.lastTradedVolume
          : undefined,
    });
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

export interface CapitalMarketRaw {
  instrument?: { epic?: string };
  snapshot?: {
    bid?: number;
    offer?: number;
    netChange?: number;
    percentageChange?: number;
    high?: number;
    low?: number;
    updateTimeUTC?: string;
    marketStatus?: string;
  };
}

export function normalizeCapitalQuote(
  symbol: CoreSymbol,
  raw: CapitalMarketRaw | undefined
): WatchlistQuote {
  const meta = SYMBOL_META[symbol];
  const epic = CAPITAL_EPICS[symbol];
  const snap = raw?.snapshot;
  const bid = typeof snap?.bid === 'number' && Number.isFinite(snap.bid) ? snap.bid : null;
  const ask =
    typeof snap?.offer === 'number' && Number.isFinite(snap.offer) ? snap.offer : null;
  const price =
    bid !== null && ask !== null ? Number(((bid + ask) / 2).toFixed(meta.decimals)) : bid ?? ask;

  if (price === null) {
    return buildUnavailableQuote(symbol, 'Capital.com Demo returned no active quote.');
  }

  const isClosed = snap?.marketStatus && snap.marketStatus !== 'TRADEABLE';

  return {
    symbol,
    name: meta.name,
    provider: 'capital_demo',
    providerSymbol: epic,
    status: isClosed ? 'delayed' : 'live',
    price,
    bid,
    ask,
    spread: computeSpread(symbol, bid, ask),
    spreadUnit: meta.spreadUnit,
    dailyChange:
      typeof snap?.netChange === 'number' && Number.isFinite(snap.netChange)
        ? snap.netChange
        : null,
    dailyChangePct:
      typeof snap?.percentageChange === 'number' && Number.isFinite(snap.percentageChange)
        ? snap.percentageChange
        : null,
    dayHigh:
      typeof snap?.high === 'number' && Number.isFinite(snap.high) ? snap.high : null,
    dayLow: typeof snap?.low === 'number' && Number.isFinite(snap.low) ? snap.low : null,
    updatedAt: snap?.updateTimeUTC || new Date().toISOString(),
    notice: isClosed ? `Market status: ${snap?.marketStatus}` : null,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

function getCapitalBaseUrl(): string {
  return process.env.CAPITAL_ENV?.trim().toLowerCase() === 'live'
    ? 'https://api-capital.backend-capital.com'
    : 'https://demo-api-capital.backend-capital.com';
}

async function getCapitalSession(): Promise<CapitalSession> {
  const now = Date.now();
  if (capitalSession && now < capitalSession.expiresAt) {
    return capitalSession;
  }

  const apiKey = process.env.CAPITAL_API_KEY?.trim();
  const identifier = process.env.CAPITAL_IDENTIFIER?.trim();
  const password = process.env.CAPITAL_PASSWORD?.trim();
  if (!apiKey || !identifier || !password) {
    throw new Error('Capital.com Demo credentials are not configured.');
  }

  const res = await fetchWithTimeout(`${getCapitalBaseUrl()}/api/v1/session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CAP-API-KEY': apiKey,
    },
    body: JSON.stringify({
      identifier,
      password,
      encryptedPassword: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Capital.com auth failed (HTTP ${res.status}).`);
  }

  const cst = res.headers.get('CST') || res.headers.get('cst');
  const securityToken =
    res.headers.get('X-SECURITY-TOKEN') || res.headers.get('x-security-token');
  if (!cst || !securityToken) {
    throw new Error('Capital.com session tokens missing from response.');
  }

  capitalSession = {
    cst,
    securityToken,
    expiresAt: now + 9 * 60 * 1000, // 9 minutes (Capital tokens last 10m)
  };
  return capitalSession;
}

async function fetchCapitalCandles(
  symbol: CoreSymbol,
  timeframe: ChartTimeframe
): Promise<{
  candles: Candle[];
  providerSymbol: string;
  status: DataFreshnessStatus;
  notice: string | null;
}> {
  const session = await getCapitalSession();
  const epic = CAPITAL_EPICS[symbol];
  const resolution = CAPITAL_RESOLUTIONS[timeframe];
  const url = `${getCapitalBaseUrl()}/api/v1/prices/${encodeURIComponent(
    epic
  )}?resolution=${encodeURIComponent(resolution)}&max=250`;

  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers: {
      CST: session.cst,
      'X-SECURITY-TOKEN': session.securityToken,
    },
  });

  if (res.status === 401) {
    capitalSession = null;
    throw new Error('Capital.com session expired.');
  }
  if (res.status === 429) {
    throw new Error('RATE_LIMITED');
  }
  if (!res.ok) {
    throw new Error(`Capital.com prices error (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as { prices?: CapitalBarRaw[] };
  const candles = normalizeCapitalCandles(Array.isArray(json.prices) ? json.prices : []);
  if (candles.length === 0) {
    throw new Error(`Capital.com returned no candles for ${epic}.`);
  }

  return {
    candles,
    providerSymbol: epic,
    status: 'live',
    notice: null,
  };
}

async function fetchTwelveDataCandles(
  symbol: CoreSymbol,
  timeframe: ChartTimeframe
): Promise<{
  candles: Candle[];
  providerSymbol: string;
  status: DataFreshnessStatus;
  notice: string | null;
}> {
  const apiKey = process.env.TWELVEDATA_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('TWELVEDATA_API_KEY is not configured.');
  }

  const interval = TWELVEDATA_INTERVALS[timeframe];
  const primarySym = TWELVEDATA_SYMBOLS[symbol];

  const requestSeries = async (tdSymbol: string) => {
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(
      tdSymbol
    )}&interval=${encodeURIComponent(
      interval
    )}&outputsize=250&timezone=UTC&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, { method: 'GET' });
    if (res.status === 429) {
      throw new Error('RATE_LIMITED');
    }
    const json = (await res.json()) as {
      status?: string;
      code?: number;
      message?: string;
      values?: TwelveDataBarRaw[];
    };
    if (json.code === 429) {
      throw new Error('RATE_LIMITED');
    }
    if (json.status === 'error' || !Array.isArray(json.values)) {
      return { ok: false as const, message: json.message || `Twelve Data error (${res.status})` };
    }
    return {
      ok: true as const,
      candles: normalizeTwelveDataCandles(json.values),
    };
  };

  const primary = await requestSeries(primarySym);
  if (primary.ok && primary.candles.length > 0) {
    return {
      candles: primary.candles,
      providerSymbol: primarySym,
      status: 'live',
      notice: null,
    };
  }

  // Graceful QQQ ETF proxy fallback on Twelve Data Free Basic tier for US100
  if (symbol === 'US100') {
    const proxy = await requestSeries('QQQ');
    if (proxy.ok && proxy.candles.length > 0) {
      return {
        candles: proxy.candles,
        providerSymbol: 'QQQ',
        status: 'proxy',
        notice:
          'Showing QQQ ETF proxy on Twelve Data Free tier. Add Capital.com Demo ($0/mo) or Twelve Data Grow for native US100 index candles.',
      };
    }
  }

  throw new Error(primary.ok ? 'No candles returned.' : primary.message);
}

export function buildUnavailableQuote(
  symbol: CoreSymbol,
  notice: string
): WatchlistQuote {
  const meta = SYMBOL_META[symbol];
  return {
    symbol,
    name: meta.name,
    provider: 'none',
    providerSymbol: null,
    status: 'unavailable',
    price: null,
    bid: null,
    ask: null,
    spread: null,
    spreadUnit: null,
    dailyChange: null,
    dailyChangePct: null,
    dayHigh: null,
    dayLow: null,
    updatedAt: null,
    notice,
  };
}

export async function getMarketCandles(
  symbol: CoreSymbol,
  timeframe: ChartTimeframe
): Promise<CandlesResponse> {
  const cacheKey = `${symbol}:${timeframe}`;
  const cached = candleCache.get(cacheKey);
  if (cached) {
    return {
      ...cached.value,
      cached: true,
      cacheExpiresAt: new Date(cached.expiresAt).toISOString(),
    };
  }

  const { capitalDemo, twelveData } = getProviderConfigStatus();
  const nowIso = new Date().toISOString();

  if (!capitalDemo && !twelveData) {
    return {
      symbol,
      timeframe,
      provider: 'none',
      providerSymbol: null,
      status: 'unavailable',
      cached: false,
      fetchedAt: nowIso,
      cacheExpiresAt: null,
      candles: [],
      notice:
        'Live market data keys are not configured on the server. Add CAPITAL_API_KEY (+ CAPITAL_IDENTIFIER & CAPITAL_PASSWORD) or TWELVEDATA_API_KEY to stream real candles. Synthetic prices are never generated.',
    };
  }

  const errors: string[] = [];
  let rateLimited = false;

  if (capitalDemo) {
    try {
      const res = await fetchCapitalCandles(symbol, timeframe);
      const ttl = getTimeframeTtlMs(timeframe);
      const payload: CandlesResponse = {
        symbol,
        timeframe,
        provider: 'capital_demo',
        providerSymbol: res.providerSymbol,
        status: res.status,
        cached: false,
        fetchedAt: nowIso,
        cacheExpiresAt: new Date(Date.now() + ttl).toISOString(),
        candles: res.candles,
        notice: res.notice,
      };
      candleCache.set(cacheKey, payload, ttl);
      return payload;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Capital.com error';
      if (msg === 'RATE_LIMITED') rateLimited = true;
      errors.push(`Capital.com Demo: ${msg}`);
    }
  }

  if (twelveData) {
    try {
      const res = await fetchTwelveDataCandles(symbol, timeframe);
      const ttl = getTimeframeTtlMs(timeframe);
      const payload: CandlesResponse = {
        symbol,
        timeframe,
        provider: 'twelvedata',
        providerSymbol: res.providerSymbol,
        status: res.status,
        cached: false,
        fetchedAt: nowIso,
        cacheExpiresAt: new Date(Date.now() + ttl).toISOString(),
        candles: res.candles,
        notice: res.notice,
      };
      candleCache.set(cacheKey, payload, ttl);
      return payload;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Twelve Data error';
      if (msg === 'RATE_LIMITED') rateLimited = true;
      errors.push(`Twelve Data: ${msg}`);
    }
  }

  // Honest stale cache fallback if upstream failed or rate-limited
  const stale = candleCache.getStale(cacheKey);
  if (stale && stale.value.candles.length > 0) {
    return {
      ...stale.value,
      status: rateLimited ? 'rate_limited' : 'delayed',
      cached: true,
      notice: rateLimited
        ? `Provider rate limit reached — showing cached candles from ${stale.value.fetchedAt}.`
        : `Upstream temporarily unavailable — showing cached candles from ${stale.value.fetchedAt}.`,
    };
  }

  return {
    symbol,
    timeframe,
    provider: 'none',
    providerSymbol: null,
    status: rateLimited ? 'rate_limited' : 'unavailable',
    cached: false,
    fetchedAt: nowIso,
    cacheExpiresAt: null,
    candles: [],
    notice: rateLimited
      ? 'Market data provider rate limit reached. Wait a few seconds before refreshing.'
      : `Real market data unavailable right now (${errors.join(' | ')}).`,
  };
}

async function fetchCapitalWatchlist(): Promise<WatchlistQuote[]> {
  const session = await getCapitalSession();
  const epics = CORE_SYMBOLS.map((s) => CAPITAL_EPICS[s]).join(',');
  const url = `${getCapitalBaseUrl()}/api/v1/markets?epics=${encodeURIComponent(epics)}`;

  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers: {
      CST: session.cst,
      'X-SECURITY-TOKEN': session.securityToken,
    },
  });

  if (res.status === 401) {
    capitalSession = null;
    throw new Error('Capital.com session expired.');
  }
  if (res.status === 429) throw new Error('RATE_LIMITED');
  if (!res.ok) throw new Error(`Capital.com markets HTTP ${res.status}`);

  const json = (await res.json()) as { marketDetails?: CapitalMarketRaw[] };
  const details = Array.isArray(json.marketDetails) ? json.marketDetails : [];
  const byEpic = new Map<string, CapitalMarketRaw>();
  for (const item of details) {
    const ep = item.instrument?.epic;
    if (ep) byEpic.set(ep.toUpperCase(), item);
  }

  return CORE_SYMBOLS.map((sym) =>
    normalizeCapitalQuote(sym, byEpic.get(CAPITAL_EPICS[sym]))
  );
}

interface TwelveDataQuoteRaw {
  symbol?: string;
  close?: string;
  change?: string;
  percent_change?: string;
  high?: string;
  low?: string;
  datetime?: string;
  status?: string;
  code?: number;
  message?: string;
}

async function fetchTwelveDataWatchlist(): Promise<WatchlistQuote[]> {
  const apiKey = process.env.TWELVEDATA_API_KEY?.trim();
  if (!apiKey) throw new Error('TWELVEDATA_API_KEY not configured.');

  // Single batched quote request for all 4 symbols (QQQ proxy included for US100 free tier)
  const batchSymbols = ['XAU/USD', 'EUR/USD', 'GBP/USD', 'QQQ'];
  const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(
    batchSymbols.join(',')
  )}&apikey=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(url, { method: 'GET' });
  if (res.status === 429) throw new Error('RATE_LIMITED');
  const json = (await res.json()) as Record<string, TwelveDataQuoteRaw>;

  const lookupMap: Record<CoreSymbol, { tdSym: string; isProxy: boolean }> = {
    XAUUSD: { tdSym: 'XAU/USD', isProxy: false },
    US100: { tdSym: 'QQQ', isProxy: true },
    EURUSD: { tdSym: 'EUR/USD', isProxy: false },
    GBPUSD: { tdSym: 'GBP/USD', isProxy: false },
  };

  return CORE_SYMBOLS.map((sym) => {
    const meta = SYMBOL_META[sym];
    const { tdSym, isProxy } = lookupMap[sym];
    const q = json[tdSym];
    const price = q?.close !== undefined ? Number(q.close) : NaN;
    if (!q || q.status === 'error' || !Number.isFinite(price)) {
      return buildUnavailableQuote(
        sym,
        q?.message || `Twelve Data quote unavailable for ${tdSym}.`
      );
    }
    const change = q.change !== undefined ? Number(q.change) : NaN;
    const pct = q.percent_change !== undefined ? Number(q.percent_change) : NaN;
    const high = q.high !== undefined ? Number(q.high) : NaN;
    const low = q.low !== undefined ? Number(q.low) : NaN;

    return {
      symbol: sym,
      name: meta.name,
      provider: 'twelvedata',
      providerSymbol: tdSym,
      status: isProxy ? 'proxy' : 'live',
      price,
      bid: null,
      ask: null,
      spread: null,
      spreadUnit: null,
      dailyChange: Number.isFinite(change) ? change : null,
      dailyChangePct: Number.isFinite(pct) ? pct : null,
      dayHigh: Number.isFinite(high) ? high : null,
      dayLow: Number.isFinite(low) ? low : null,
      updatedAt: q.datetime || new Date().toISOString(),
      notice: isProxy
        ? 'QQQ ETF proxy (Twelve Data Free tier). Spread unavailable.'
        : 'Bid/ask spread unavailable on Twelve Data REST.',
    };
  });
}

export async function getWatchlistQuotes(): Promise<WatchlistResponse> {
  const cacheKey = 'watchlist:core';
  const cached = watchlistCache.get(cacheKey);
  if (cached) {
    return { ...cached.value, cached: true };
  }

  const providersConfigured = getProviderConfigStatus();
  const fetchedAt = new Date().toISOString();

  if (!providersConfigured.capitalDemo && !providersConfigured.twelveData) {
    return {
      quotes: CORE_SYMBOLS.map((sym) =>
        buildUnavailableQuote(
          sym,
          'Configure Capital.com Demo or Twelve Data server env vars for live quotes.'
        )
      ),
      fetchedAt,
      cached: false,
      providersConfigured,
    };
  }

  let quotes: WatchlistQuote[] | null = null;

  if (providersConfigured.capitalDemo) {
    try {
      quotes = await fetchCapitalWatchlist();
    } catch {
      // Fallback to Twelve Data if configured
    }
  }

  if (!quotes && providersConfigured.twelveData) {
    try {
      quotes = await fetchTwelveDataWatchlist();
    } catch {
      // Fall through to stale or unavailable
    }
  }

  if (quotes) {
    const response: WatchlistResponse = {
      quotes,
      fetchedAt,
      cached: false,
      providersConfigured,
    };
    watchlistCache.set(cacheKey, response, WATCHLIST_TTL_MS);
    return response;
  }

  const stale = watchlistCache.getStale(cacheKey);
  if (stale) {
    return {
      ...stale.value,
      cached: true,
      quotes: stale.value.quotes.map((q) => ({
        ...q,
        status: q.price !== null ? 'delayed' : 'unavailable',
        notice: 'Showing delayed cached quote — provider temporarily unreachable.',
      })),
    };
  }

  return {
    quotes: CORE_SYMBOLS.map((sym) =>
      buildUnavailableQuote(sym, 'Live quote feed temporarily unavailable.')
    ),
    fetchedAt,
    cached: false,
    providersConfigured,
  };
}
