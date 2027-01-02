import type { ChartTimeframe, CoreSymbol } from '@/types/terminal';

export const CORE_SYMBOLS: readonly CoreSymbol[] = [
  'XAUUSD',
  'US100',
  'EURUSD',
  'GBPUSD',
] as const;

export const CHART_TIMEFRAMES: readonly ChartTimeframe[] = [
  '1m',
  '5m',
  '15m',
  '1H',
  '4H',
  '1D',
] as const;

export const SYMBOL_META: Record<
  CoreSymbol,
  { name: string; decimals: number; spreadUnit: 'pips' | 'pts'; pipFactor: number }
> = {
  XAUUSD: { name: 'Gold Spot', decimals: 2, spreadUnit: 'pips', pipFactor: 10 },
  US100: { name: 'Nasdaq 100', decimals: 2, spreadUnit: 'pts', pipFactor: 1 },
  EURUSD: { name: 'Euro / USD', decimals: 5, spreadUnit: 'pips', pipFactor: 10000 },
  GBPUSD: { name: 'Pound / USD', decimals: 5, spreadUnit: 'pips', pipFactor: 10000 },
};

export interface Candle {
  /** UNIX timestamp in seconds (UTC) */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type MarketProviderId = 'capital_demo' | 'twelvedata' | 'none';

export type DataFreshnessStatus =
  | 'live'
  | 'delayed'
  | 'proxy'
  | 'rate_limited'
  | 'unavailable';

export interface CandlesResponse {
  symbol: CoreSymbol;
  timeframe: ChartTimeframe;
  provider: MarketProviderId;
  providerSymbol: string | null;
  status: DataFreshnessStatus;
  cached: boolean;
  fetchedAt: string;
  cacheExpiresAt: string | null;
  candles: Candle[];
  notice: string | null;
}

export interface WatchlistQuote {
  symbol: CoreSymbol;
  name: string;
  provider: MarketProviderId;
  providerSymbol: string | null;
  status: DataFreshnessStatus;
  price: number | null;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  spreadUnit: 'pips' | 'pts' | null;
  dailyChange: number | null;
  dailyChangePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  updatedAt: string | null;
  notice: string | null;
}

export interface WatchlistResponse {
  quotes: WatchlistQuote[];
  fetchedAt: string;
  cached: boolean;
  providersConfigured: {
    capitalDemo: boolean;
    twelveData: boolean;
  };
}
